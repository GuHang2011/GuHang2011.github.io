"""Create a read-only duplicate report for all mounted Windows fixed drives."""

from __future__ import annotations

import csv
import ctypes
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import stat
import time
import uuid


SYSTEM_DIRS = {
    "Windows",
    "Program Files",
    "Program Files (x86)",
    "ProgramData",
    "$Recycle.Bin",
    "System Volume Information",
    "Recovery",
    "PerfLogs",
    "MSOCache",
}
CACHE_DIRS = {
    ".cache",
    ".git",
    ".playwright-cli",
    ".file-manager-quarantine",
    "node_modules",
    ".venv",
    "venv",
    "__pycache__",
    "cache",
    "caches",
    "code cache",
    "cache_data",
}
CHUNK_SIZE = 1024 * 1024


def fixed_drives() -> list[str]:
    if os.name != "nt":
        return []
    roots = []
    mask = ctypes.windll.kernel32.GetLogicalDrives()
    get_drive_type = ctypes.windll.kernel32.GetDriveTypeW
    for index in range(26):
        if mask & (1 << index):
            root = f"{chr(65 + index)}:\\"
            if get_drive_type(ctypes.c_wchar_p(root)) == 3:
                roots.append(root)
    return roots


def path_is_within(path: Path, parent: Path) -> bool:
    path_text = os.path.normcase(os.path.abspath(str(path))).rstrip("\\/")
    parent_text = os.path.normcase(os.path.abspath(str(parent))).rstrip("\\/")
    return path_text == parent_text or path_text.startswith(parent_text + os.sep)


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(CHUNK_SIZE), b""):
            digest.update(block)
    return digest.hexdigest()


def format_timestamp(epoch: float) -> str:
    try:
        return datetime.fromtimestamp(epoch).astimezone().isoformat(timespec="seconds")
    except (OSError, OverflowError, ValueError):
        return ""


def keeper_key(path_text: str, mtime: float) -> tuple[int, int, float, str]:
    path = Path(path_text)
    return (len(path.parts), len(path_text), -mtime, path_text.casefold())


def add_issue(connection: sqlite3.Connection, kind: str, drive: str, path: str, detail: str) -> None:
    connection.execute(
        "INSERT INTO issues(kind, drive, path, detail) VALUES (?, ?, ?, ?)",
        (safe_text(kind), safe_text(drive), safe_text(path), safe_text(detail)),
    )


def safe_text(value: str) -> str:
    """Replace lone surrogate code points so SQLite and UTF-8 reports can store them."""
    return str(value).encode("utf-8", errors="backslashreplace").decode("utf-8")


def index_drive(
    connection: sqlite3.Connection,
    drive: str,
    excluded_names: set[str],
    reports_root: Path,
) -> dict[str, object]:
    started = time.monotonic()
    stack = [Path(drive)]
    file_count = 0
    total_bytes = 0
    pending: list[tuple[str, int, float, int, str]] = []
    last_progress = {"count": 0, "time": time.monotonic()}
    print(f"[{drive}] 开始建立只读索引", flush=True)

    while stack:
        directory = stack.pop()
        try:
            iterator = os.scandir(directory)
        except OSError as exc:
            add_issue(connection, "扫描错误", drive, str(directory), str(exc))
            continue

        try:
            with iterator:
                for entry in iterator:
                    try:
                        entry_stat = entry.stat(follow_symlinks=False)
                        reparse_flag = getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0x400)
                        if entry.is_symlink() or bool(getattr(entry_stat, "st_file_attributes", 0) & reparse_flag):
                            continue
                        candidate = Path(entry.path)
                        if entry.is_dir(follow_symlinks=False):
                            try:
                                str(candidate).encode("utf-8")
                            except UnicodeEncodeError:
                                add_issue(connection, "路径编码异常", drive, str(candidate), "路径含无效 Unicode 字符，已跳过该目录")
                                continue
                            if entry.name.casefold() in excluded_names or path_is_within(candidate, reports_root):
                                add_issue(connection, "跳过目录", drive, str(candidate), "系统、缓存或扫描报告目录")
                            else:
                                stack.append(candidate)
                            continue
                        if not entry.is_file(follow_symlinks=False) or not stat.S_ISREG(entry_stat.st_mode):
                            continue
                        try:
                            str(candidate).encode("utf-8")
                        except UnicodeEncodeError:
                            add_issue(connection, "路径编码异常", drive, str(candidate), "路径含无效 Unicode 字符，文件未纳入哈希核验")
                            continue
                        pending.append(
                            (
                                str(candidate),
                                entry_stat.st_size,
                                entry_stat.st_mtime,
                                str(entry_stat.st_mtime_ns),
                                drive,
                            )
                        )
                        file_count += 1
                        total_bytes += entry_stat.st_size
                        if len(pending) >= 2000:
                            connection.executemany(
                                "INSERT INTO files(path, size, mtime, mtime_ns, drive) VALUES (?, ?, ?, ?, ?)",
                                pending,
                            )
                            pending.clear()
                        now = time.monotonic()
                        if file_count - last_progress["count"] >= 10000 or now - last_progress["time"] >= 10:
                            connection.commit()
                            print(f"[{drive}] 已发现 {file_count:,} 个文件，当前路径 {candidate}", flush=True)
                            last_progress["count"] = file_count
                            last_progress["time"] = now
                    except OSError as exc:
                        add_issue(connection, "扫描错误", drive, entry.path, str(exc))
        except OSError as exc:
            add_issue(connection, "扫描错误", drive, str(directory), str(exc))

    if pending:
        connection.executemany(
            "INSERT INTO files(path, size, mtime, mtime_ns, drive) VALUES (?, ?, ?, ?, ?)",
            pending,
        )
    connection.commit()
    result = {
        "drive": drive,
        "files": file_count,
        "size_bytes": total_bytes,
        "elapsed_seconds": round(time.monotonic() - started, 2),
    }
    print(f"[{drive}] 索引完成 {file_count:,} 个文件，耗时 {result['elapsed_seconds']} 秒", flush=True)
    return result


def hash_candidates(connection: sqlite3.Connection) -> int:
    candidate_count = connection.execute(
        "SELECT COUNT(*) FROM files f JOIN (SELECT size FROM files GROUP BY size HAVING COUNT(*) > 1) s ON s.size = f.size"
    ).fetchone()[0]
    print(f"正在核验 {candidate_count:,} 个同大小候选文件", flush=True)
    rows = connection.execute(
        "SELECT f.path, f.size, f.mtime, f.mtime_ns FROM files f "
        "JOIN (SELECT size FROM files GROUP BY size HAVING COUNT(*) > 1) s ON s.size = f.size "
        "ORDER BY f.size, f.path COLLATE NOCASE"
    )
    pending: list[tuple[str, int, str, float]] = []
    processed = 0
    last_progress = {"count": 0, "time": time.monotonic()}
    for path_text, size, mtime, mtime_ns in rows:
        path = Path(path_text)
        try:
            before = path.stat(follow_symlinks=False)
            if not stat.S_ISREG(before.st_mode) or before.st_size != size or before.st_mtime_ns != int(mtime_ns):
                raise OSError("文件在索引后发生变化")
            digest = sha256_file(path)
            after = path.stat(follow_symlinks=False)
            if before.st_size != after.st_size or before.st_mtime_ns != after.st_mtime_ns:
                raise OSError("文件在哈希期间发生变化")
            pending.append((path_text, size, digest, after.st_mtime))
        except OSError as exc:
            add_issue(connection, "哈希错误", path.anchor, path_text, str(exc))
        processed += 1
        if len(pending) >= 2000:
            connection.executemany(
                "INSERT OR REPLACE INTO hashes(path, size, sha256, mtime) VALUES (?, ?, ?, ?)",
                pending,
            )
            pending.clear()
        now = time.monotonic()
        if processed - last_progress["count"] >= 10000 or now - last_progress["time"] >= 10:
            connection.commit()
            print(f"已核验 {processed:,} / {candidate_count:,} 个候选，当前路径 {path_text}", flush=True)
            last_progress["count"] = processed
            last_progress["time"] = now
    if pending:
        connection.executemany(
            "INSERT OR REPLACE INTO hashes(path, size, sha256, mtime) VALUES (?, ?, ?, ?)",
            pending,
        )
    connection.commit()
    return processed


def write_reports(connection: sqlite3.Connection, report_dir: Path) -> tuple[Path, Path, dict[str, object]]:
    duplicates_path = report_dir / "完全重复文件.csv"
    issues_path = report_dir / "扫描跳过和错误.csv"
    group_count = connection.execute(
        "SELECT COUNT(*) FROM (SELECT 1 FROM hashes GROUP BY size, sha256 HAVING COUNT(*) > 1)"
    ).fetchone()[0]
    duplicate_file_count = connection.execute(
        "SELECT COALESCE(SUM(copies), 0) FROM (SELECT COUNT(*) AS copies FROM hashes GROUP BY size, sha256 HAVING COUNT(*) > 1)"
    ).fetchone()[0]
    reclaimable_bytes = connection.execute(
        "SELECT COALESCE(SUM((copies - 1) * size), 0) FROM "
        "(SELECT size, COUNT(*) AS copies FROM hashes GROUP BY size, sha256 HAVING COUNT(*) > 1)"
    ).fetchone()[0]

    with duplicates_path.open("w", encoding="utf-8-sig", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(["重复组", "保留建议", "文件名", "大小（字节）", "修改时间", "SHA-256", "完整路径"])
        groups = connection.execute(
            "SELECT size, sha256, COUNT(*) AS copies FROM hashes GROUP BY size, sha256 "
            "HAVING COUNT(*) > 1 ORDER BY (COUNT(*) - 1) * size DESC, size DESC"
        )
        for group_index, (size, digest, _copies) in enumerate(groups, start=1):
            members = connection.execute(
                "SELECT path, mtime FROM hashes WHERE size = ? AND sha256 = ? ORDER BY path COLLATE NOCASE",
                (size, digest),
            )
            best_path = ""
            best_mtime = 0.0
            best_key = None
            for path_text, mtime in members:
                key = keeper_key(path_text, mtime)
                if best_key is None or key < best_key:
                    best_key = key
                    best_path = path_text
                    best_mtime = mtime
            members = connection.execute(
                "SELECT path, mtime FROM hashes WHERE size = ? AND sha256 = ? ORDER BY path COLLATE NOCASE",
                (size, digest),
            )
            for path_text, mtime in members:
                path = Path(path_text)
                writer.writerow(
                    [
                        group_index,
                        "建议保留" if path_text == best_path else "",
                        path.name,
                        size,
                        format_timestamp(mtime),
                        digest,
                        path_text,
                    ]
                )

    with issues_path.open("w", encoding="utf-8-sig", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(["类型", "盘符", "路径", "详情"])
        for row in connection.execute("SELECT kind, drive, path, detail FROM issues ORDER BY kind, drive, path COLLATE NOCASE"):
            writer.writerow(row)

    totals = connection.execute("SELECT COUNT(*), COALESCE(SUM(size), 0) FROM files").fetchone()
    drive_rows = connection.execute(
        "SELECT drive, COUNT(*), COALESCE(SUM(size), 0) FROM files GROUP BY drive ORDER BY drive"
    ).fetchall()
    issue_counts = connection.execute("SELECT kind, COUNT(*) FROM issues GROUP BY kind").fetchall()
    issue_count_map = dict(issue_counts)
    summary = {
        "total_files": totals[0],
        "total_bytes": totals[1],
        "duplicate_groups": group_count,
        "duplicate_files": duplicate_file_count,
        "reclaimable_bytes": reclaimable_bytes,
        "skipped_directory_count": issue_count_map.get("跳过目录", 0),
        "scan_error_count": issue_count_map.get("扫描错误", 0),
        "hash_error_count": issue_count_map.get("哈希错误", 0),
        "path_encoding_error_count": issue_count_map.get("路径编码异常", 0),
        "drives": [
            {"drive": row[0], "files": row[1], "size_bytes": row[2]}
            for row in drive_rows
        ],
        "duplicate_report": str(duplicates_path),
        "issues_report": str(issues_path),
        "merge_or_delete_performed": False,
    }
    return duplicates_path, issues_path, summary


def main() -> int:
    roots = fixed_drives()
    if not roots:
        raise SystemExit("没有检测到 Windows 固定盘")

    started = datetime.now(timezone.utc)
    timer = time.monotonic()
    tool_root = Path(__file__).resolve().parent
    reports_root = tool_root / "reports"
    run_id = datetime.now().strftime("%Y%m%d-%H%M%S") + "-" + uuid.uuid4().hex[:6]
    report_dir = reports_root / f"full-drive-scan-{run_id}"
    report_dir.mkdir(parents=True, exist_ok=False)

    database_path = report_dir / ".scan-index.sqlite"
    connection = sqlite3.connect(database_path)
    connection.execute("PRAGMA journal_mode = OFF")
    connection.execute("PRAGMA synchronous = OFF")
    connection.execute("PRAGMA cache_size = -16384")
    connection.execute("CREATE TABLE files(path TEXT PRIMARY KEY, size INTEGER, mtime REAL, mtime_ns TEXT, drive TEXT)")
    connection.execute("CREATE TABLE hashes(path TEXT PRIMARY KEY, size INTEGER, sha256 TEXT, mtime REAL)")
    connection.execute("CREATE TABLE issues(kind TEXT, drive TEXT, path TEXT, detail TEXT)")
    connection.commit()

    excluded_names = {name.casefold() for name in SYSTEM_DIRS | CACHE_DIRS}
    per_drive = []
    success = False
    try:
        for root in roots:
            per_drive.append(index_drive(connection, root, excluded_names, reports_root))

        hash_candidates(connection)
        finished = datetime.now(timezone.utc)
        duplicates_path, issues_path, summary = write_reports(connection, report_dir)
        summary.update(
            {
                "started_at": started.isoformat(timespec="seconds"),
                "finished_at": finished.isoformat(timespec="seconds"),
                "elapsed_seconds": round(time.monotonic() - timer, 2),
                "drive_scan_details": per_drive,
                "system_directories_skipped": sorted(SYSTEM_DIRS),
                "cache_and_dependency_directories_skipped": sorted(CACHE_DIRS),
            }
        )
        summary_path = report_dir / "summary.json"
        summary_path.write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
        success = True
        print(json.dumps(summary, ensure_ascii=False, indent=2))
    finally:
        connection.close()
        if success:
            database_path.unlink(missing_ok=True)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
