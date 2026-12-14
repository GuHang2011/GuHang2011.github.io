"""Safe local file scanning and duplicate quarantine operations.

This module intentionally never deletes file contents.  Duplicate consolidation
moves redundant copies into a quarantine folder and records enough information
to restore them later.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import stat
import uuid
from typing import Callable, Iterable


COMMON_EXCLUDED_DIRS = frozenset(
    {
        ".git",
        "cache",
        "caches",
        "code cache",
        "cache_data",
        "node_modules",
        ".venv",
        "venv",
        "__pycache__",
        ".cache",
        ".playwright-cli",
        ".file-manager-quarantine",
    }
)
QUARANTINE_DIR_NAME = ".file-manager-quarantine"
MANIFEST_NAME = "manifest.json"
_CHUNK_SIZE = 1024 * 1024


@dataclass(frozen=True)
class FileRecord:
    """A scanned regular file. ``sha256`` is empty for un-hashed files."""

    path: Path
    size: int
    mtime: float
    sha256: str = ""

    @property
    def extension(self) -> str:
        return self.path.suffix.lower() or "(无扩展名)"


@dataclass
class ScanResult:
    root: Path
    files: list[FileRecord] = field(default_factory=list)
    duplicates: list[list[FileRecord]] = field(default_factory=list)
    skipped_dirs: list[str] = field(default_factory=list)
    errors: list[str] = field(default_factory=list)
    total_bytes: int = 0
    directory_count: int = 0

    @property
    def total_files(self) -> int:
        return len(self.files)

    @property
    def duplicate_bytes_saved(self) -> int:
        return sum(max(0, len(group) - 1) * group[0].size for group in self.duplicates)

    @property
    def extension_counts(self) -> dict[str, int]:
        counts: dict[str, int] = {}
        for record in self.files:
            counts[record.extension] = counts.get(record.extension, 0) + 1
        return counts


ProgressCallback = Callable[[int, str], None]


class FileManagerError(RuntimeError):
    """An unsafe or incomplete file operation."""


class PartialQuarantineError(FileManagerError):
    """A quarantine move failed after its recovery manifest was created."""

    def __init__(self, message: str, manifest_path: Path) -> None:
        super().__init__(message)
        self.manifest_path = manifest_path


def _validated_root(root: os.PathLike[str] | str) -> Path:
    candidate = Path(root).expanduser()
    if not candidate.exists() or not candidate.is_dir():
        raise FileManagerError(f"目录不存在或不是文件夹：{candidate}")
    return candidate.resolve(strict=True)


def _is_link_like(path: Path) -> bool:
    """Treat symlinks and Windows junction/reparse points as links."""
    try:
        if path.is_symlink():
            return True
        is_junction = getattr(path, "is_junction", None)
        if callable(is_junction) and is_junction():
            return True
        attributes = getattr(path.lstat(), "st_file_attributes", 0)
        reparse_flag = getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0x400)
        return bool(attributes & reparse_flag)
    except OSError:
        return False


def _is_under(path: Path, root: Path) -> bool:
    try:
        path.relative_to(root)
        return True
    except ValueError:
        # Windows paths are case-insensitive; Path.relative_to behavior can
        # otherwise vary with the path implementation and Python version.
        if os.name == "nt":
            root_s = os.path.normcase(str(root).rstrip("\\/"))
            path_s = os.path.normcase(str(path))
            return path_s == root_s or path_s.startswith(root_s + os.sep)
        return False


def _safe_relative(path: Path, root: Path) -> str:
    resolved = path.resolve(strict=True)
    if not _is_under(resolved, root) or resolved == root:
        raise FileManagerError(f"路径不在扫描目录内：{path}")
    relative = resolved.relative_to(root)
    if relative.parts and relative.parts[0].casefold() == QUARANTINE_DIR_NAME.casefold():
        raise FileManagerError("隔离区中的文件不能再次参与合并")
    return relative.as_posix()


def _lexical_absolute(path: Path, root: Path | None = None) -> Path:
    candidate = path if path.is_absolute() else ((root or Path.cwd()) / path)
    return Path(os.path.abspath(candidate))


def _hash_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        while True:
            chunk = stream.read(_CHUNK_SIZE)
            if not chunk:
                break
            digest.update(chunk)
    return digest.hexdigest()


def scan_directory(
    root: os.PathLike[str] | str,
    include_common_excluded: bool = False,
    progress_callback: ProgressCallback | None = None,
    exclude_dirs: Iterable[str] | None = None,
    exclude_paths: Iterable[os.PathLike[str] | str] | None = None,
) -> ScanResult:
    """Recursively scan a folder and identify exact duplicate files.

    Symlinks are never traversed. Common dependency/cache folders are skipped
    unless ``include_common_excluded`` is true. Candidate contents are hashed
    only when at least two regular files share a size.

    ``progress_callback``, when supplied, receives ``(files_scanned,
    current_path)`` after each regular file is discovered.
    """

    scan_root = _validated_root(root)
    result = ScanResult(root=scan_root)
    size_buckets: dict[int, list[FileRecord]] = {}
    excluded = set() if include_common_excluded else set(COMMON_EXCLUDED_DIRS)
    excluded.add(QUARANTINE_DIR_NAME)
    if exclude_dirs:
        excluded.update(str(name) for name in exclude_dirs)
    excluded_casefold = {name.casefold() for name in excluded}
    excluded_paths = [Path(path).expanduser().resolve(strict=False) for path in (exclude_paths or [])]
    stack = [scan_root]

    while stack:
        directory = stack.pop()
        try:
            with os.scandir(directory) as iterator:
                entries = list(iterator)
        except OSError as exc:
            result.errors.append(f"{directory}: {exc}")
            continue

        result.directory_count += 1
        # Deterministic traversal helps make reports stable between runs.
        entries.sort(key=lambda item: item.name.casefold(), reverse=True)
        for entry in entries:
            try:
                entry_stat = entry.stat(follow_symlinks=False)
                reparse_flag = getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0x400)
                if entry.is_symlink() or bool(getattr(entry_stat, "st_file_attributes", 0) & reparse_flag):
                    continue
                if entry.is_dir(follow_symlinks=False):
                    if entry.name.casefold() in excluded_casefold:
                        result.skipped_dirs.append(str(Path(entry.path)))
                        continue
                    candidate_dir = Path(entry.path).resolve(strict=False)
                    if any(_is_under(candidate_dir, excluded_path) for excluded_path in excluded_paths):
                        result.skipped_dirs.append(str(candidate_dir))
                        continue
                    stack.append(Path(entry.path))
                    continue
                if not entry.is_file(follow_symlinks=False):
                    continue
                file_path = Path(entry.path)
                file_stat = entry_stat
                if not stat.S_ISREG(file_stat.st_mode):
                    continue
                record = FileRecord(path=file_path, size=file_stat.st_size, mtime=file_stat.st_mtime)
                result.files.append(record)
                result.total_bytes += record.size
                size_buckets.setdefault(record.size, []).append(record)
                if progress_callback is not None:
                    progress_callback(len(result.files), str(file_path))
            except OSError as exc:
                result.errors.append(f"{entry.path}: {exc}")

    duplicate_buckets: dict[tuple[int, str], list[FileRecord]] = {}
    hashed_records: dict[Path, FileRecord] = {}
    for same_size in size_buckets.values():
        if len(same_size) < 2:
            continue
        for record in same_size:
            try:
                before = record.path.stat(follow_symlinks=False)
                if before.st_size != record.size or before.st_mtime != record.mtime:
                    raise OSError("文件在扫描后发生变化")
                if not stat.S_ISREG(before.st_mode):
                    raise OSError("不是普通文件")
                digest = _hash_file(record.path)
                after = record.path.stat(follow_symlinks=False)
                if before.st_size != after.st_size or before.st_mtime_ns != after.st_mtime_ns:
                    raise OSError("文件在哈希期间发生变化")
                hashed = FileRecord(record.path, after.st_size, after.st_mtime, digest)
                hashed_records[record.path] = hashed
                duplicate_buckets.setdefault((record.size, digest), []).append(hashed)
            except OSError as exc:
                result.errors.append(f"{record.path}: 哈希失败：{exc}")

    result.files = [hashed_records.get(record.path, record) for record in result.files]
    result.duplicates = [
        sorted(group, key=lambda item: str(item.path).casefold())
        for group in duplicate_buckets.values()
        if len(group) > 1
    ]
    result.duplicates.sort(key=lambda group: str(group[0].path).casefold())
    result.files.sort(key=lambda item: str(item.path).casefold())
    result.skipped_dirs.sort(key=str.casefold)
    return result


def hash_duplicate_candidates(
    records: Iterable[FileRecord],
    progress_callback: ProgressCallback | None = None,
) -> tuple[list[FileRecord], list[list[FileRecord]], list[str]]:
    """Hash same-size candidates across one or more scan roots.

    ``scan_directory`` hashes files that share a size inside one root. This
    helper also catches copies that appear only once in each of several roots
    or volumes by hashing the remaining records whose size repeats globally.
    Unique-size files are left unhashed to avoid unnecessary disk reads.
    """
    original = list(records)
    size_buckets: dict[int, list[FileRecord]] = {}
    for record in original:
        size_buckets.setdefault(record.size, []).append(record)

    hashed_records: dict[Path, FileRecord] = {}
    duplicate_buckets: dict[tuple[int, str], list[FileRecord]] = {}
    errors: list[str] = []
    processed = 0
    for same_size in size_buckets.values():
        if len(same_size) < 2:
            continue
        for record in same_size:
            try:
                if record.sha256:
                    current = record.path.stat(follow_symlinks=False)
                    if current.st_size != record.size or current.st_mtime != record.mtime:
                        raise OSError("文件在扫描后发生变化")
                    if not stat.S_ISREG(current.st_mode):
                        raise OSError("不是普通文件")
                    hashed = record
                else:
                    before = record.path.stat(follow_symlinks=False)
                    if before.st_size != record.size or before.st_mtime != record.mtime:
                        raise OSError("文件在扫描后发生变化")
                    if not stat.S_ISREG(before.st_mode):
                        raise OSError("不是普通文件")
                    digest = _hash_file(record.path)
                    after = record.path.stat(follow_symlinks=False)
                    if before.st_size != after.st_size or before.st_mtime_ns != after.st_mtime_ns:
                        raise OSError("文件在哈希期间发生变化")
                    hashed = FileRecord(record.path, after.st_size, after.st_mtime, digest)
                hashed_records[record.path] = hashed
                duplicate_buckets.setdefault((hashed.size, hashed.sha256), []).append(hashed)
            except OSError as exc:
                errors.append(f"{record.path}: 哈希失败：{exc}")
            processed += 1
            if progress_callback is not None:
                progress_callback(processed, str(record.path))

    updated = [hashed_records.get(record.path, record) for record in original]
    duplicates = [
        sorted(group, key=lambda item: str(item.path).casefold())
        for group in duplicate_buckets.values()
        if len(group) > 1
    ]
    duplicates.sort(key=lambda group: str(group[0].path).casefold())
    return updated, duplicates, errors


def _write_manifest(manifest_path: Path, manifest: dict[str, object]) -> None:
    temporary = manifest_path.with_suffix(".json.tmp")
    with temporary.open("w", encoding="utf-8", newline="\n") as stream:
        json.dump(manifest, stream, ensure_ascii=False, indent=2)
        stream.write("\n")
        stream.flush()
        os.fsync(stream.fileno())
    os.replace(temporary, manifest_path)


def _assert_no_symlink_between(path: Path, root: Path) -> None:
    """Reject symlinked path components below root."""
    relative = path.relative_to(root)
    current = root
    for component in relative.parts:
        current = current / component
        if _is_link_like(current):
            raise FileManagerError(f"不允许通过符号链接操作文件：{current}")


def quarantine_paths(
    root: os.PathLike[str] | str,
    duplicate_paths: Iterable[os.PathLike[str] | str],
    keeper_path: os.PathLike[str] | str,
) -> Path:
    """Quarantine redundant copies under ``root`` against any keeper path.

    The keeper may be on another volume, but every redundant path must remain
    inside ``root``. This lets a caller merge duplicate groups found across
    multiple scanned volumes by invoking this once per volume. The keeper is
    never moved or modified.
    """
    scan_root = _validated_root(root)
    supplied_paths = [Path(path).expanduser() for path in duplicate_paths]
    if not supplied_paths:
        raise FileManagerError("至少需要一个待隔离的重复文件")

    resolved_paths: list[Path] = []
    for supplied in supplied_paths:
        original = _lexical_absolute(supplied, scan_root)
        if not _is_under(original, scan_root) or original == scan_root:
            raise FileManagerError(f"待隔离文件必须位于扫描目录内：{supplied}")
        _assert_no_symlink_between(original, scan_root)
        resolved = original.resolve(strict=True)
        _safe_relative(resolved, scan_root)
        _assert_no_symlink_between(resolved, scan_root)
        if not resolved.is_file():
            raise FileManagerError(f"不是普通文件：{resolved}")
        if resolved in resolved_paths:
            raise FileManagerError(f"重复路径：{resolved}")
        resolved_paths.append(resolved)

    supplied_keeper = Path(keeper_path).expanduser()
    keeper_candidate = _lexical_absolute(supplied_keeper)
    if _is_link_like(keeper_candidate):
        raise FileManagerError("保留文件不能是符号链接")
    if keeper_candidate.exists() and keeper_candidate.is_file():
        # A keeper outside the selected scan root is allowed, but reject a
        # symlinked parent chain as well as a symlink at the leaf.
        keeper_root = Path(keeper_candidate.anchor).resolve(strict=True)
        _assert_no_symlink_between(keeper_candidate, keeper_root)
    keeper = keeper_candidate.resolve(strict=True)
    if not keeper.is_file() or _is_link_like(keeper):
        raise FileManagerError("保留路径必须是普通文件")

    if keeper in resolved_paths:
        raise FileManagerError("保留文件不能同时列为待隔离文件")

    fingerprints: dict[Path, tuple[int, str]] = {}
    for path in [*resolved_paths, keeper]:
        if _is_link_like(path):
            raise FileManagerError(f"Refusing to hash a link: {path}")
        before = path.stat(follow_symlinks=False)
        if not stat.S_ISREG(before.st_mode):
            raise FileManagerError(f"不是普通文件：{path}")
        digest = _hash_file(path)
        after = path.stat(follow_symlinks=False)
        if before.st_size != after.st_size or before.st_mtime_ns != after.st_mtime_ns:
            raise FileManagerError(f"扫描后文件发生变化，请重新扫描：{path}")
        fingerprints[path] = (after.st_size, digest)

    keeper_fingerprint = fingerprints[keeper]
    if any(fingerprints[path] != keeper_fingerprint for path in resolved_paths):
        raise FileManagerError("所选文件内容不完全相同，已停止合并")

    quarantine_root = scan_root / QUARANTINE_DIR_NAME
    if _is_link_like(quarantine_root):
        raise FileManagerError(f"隔离目录不能是符号链接：{quarantine_root}")
    quarantine_root.mkdir(exist_ok=True)
    timestamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    batch_dir = quarantine_root / f"{timestamp}_{uuid.uuid4().hex[:10]}"
    batch_dir.mkdir()
    manifest_path = batch_dir / MANIFEST_NAME

    redundant = [path for path in resolved_paths if path != keeper]
    entries: list[dict[str, object]] = []
    for source in redundant:
        source_relative = Path(_safe_relative(source, scan_root))
        quarantine_relative = Path(source_relative.as_posix())
        entries.append(
            {
                "original": source_relative.as_posix(),
                "quarantined": (Path(QUARANTINE_DIR_NAME) / batch_dir.name / quarantine_relative).as_posix(),
                "size": fingerprints[source][0],
                "sha256": fingerprints[source][1],
                "moved": False,
            }
        )

    manifest: dict[str, object] = {
        "version": 1,
        "root": str(scan_root),
        "created_at": datetime.now(timezone.utc).isoformat(),
        "status": "in_progress",
        "keeper": str(keeper),
        "entries": entries,
    }
    _write_manifest(manifest_path, manifest)

    try:
        for entry in entries:
            source = scan_root / str(entry["original"])
            destination = scan_root / str(entry["quarantined"])
            destination.parent.mkdir(parents=True, exist_ok=True)
            if destination.exists() or _is_link_like(destination):
                raise FileManagerError(f"隔离区目标已存在：{destination}")
            os.replace(source, destination)
            entry["moved"] = True
            _write_manifest(manifest_path, manifest)
        manifest["status"] = "quarantined"
        _write_manifest(manifest_path, manifest)
    except Exception as exc:
        # Preserve an accurate recovery record even when a later move fails.
        manifest["status"] = "partial"
        _write_manifest(manifest_path, manifest)
        raise PartialQuarantineError(
            f"隔离操作部分完成，恢复清单已保存：{manifest_path}", manifest_path
        ) from exc
    return manifest_path


def consolidate_group(
    root: os.PathLike[str] | str,
    group_paths: Iterable[os.PathLike[str] | str],
    keeper_path: os.PathLike[str] | str,
) -> Path:
    """Convenience wrapper for a duplicate group found inside one root."""

    scan_root = _validated_root(root)
    supplied = [Path(path).expanduser() for path in group_paths]
    if len(supplied) < 2:
        raise FileManagerError("重复组至少需要两个文件")
    keeper = _lexical_absolute(Path(keeper_path).expanduser(), scan_root)
    keeper_resolved = keeper.resolve(strict=True)
    members = [_lexical_absolute(path, scan_root).resolve(strict=True) for path in supplied]
    if keeper_resolved not in members:
        raise FileManagerError("保留文件必须来自当前重复组")
    return quarantine_paths(scan_root, [path for path in members if path != keeper_resolved], keeper_resolved)


def undo_batch(root: os.PathLike[str] | str, manifest_path: os.PathLike[str] | str) -> int:
    """Restore quarantined copies listed in a manifest, refusing overwrites."""

    scan_root = _validated_root(root)
    supplied_manifest = Path(manifest_path).expanduser()
    candidate = supplied_manifest if supplied_manifest.is_absolute() else scan_root / supplied_manifest
    if _is_link_like(candidate):
        raise FileManagerError("清单不能是符号链接")
    manifest_file = candidate.resolve(strict=True)
    if not _is_under(manifest_file, scan_root):
        raise FileManagerError("清单不在扫描目录内")
    _assert_no_symlink_between(manifest_file, scan_root)
    try:
        manifest_relative = manifest_file.relative_to(scan_root)
    except ValueError as exc:
        raise FileManagerError("清单路径无效") from exc
    if (
        len(manifest_relative.parts) != 3
        or manifest_relative.parts[0].casefold() != QUARANTINE_DIR_NAME.casefold()
        or manifest_relative.name != MANIFEST_NAME
    ):
        raise FileManagerError("清单必须位于隔离区批次目录中")

    try:
        with manifest_file.open("r", encoding="utf-8") as stream:
            manifest = json.load(stream)
    except (OSError, json.JSONDecodeError) as exc:
        raise FileManagerError(f"无法读取合并清单：{exc}") from exc
    if not isinstance(manifest, dict) or manifest.get("version") != 1:
        raise FileManagerError("不支持的清单格式")
    if os.path.normcase(str(manifest.get("root", ""))) != os.path.normcase(str(scan_root)):
        raise FileManagerError("清单记录的根目录与当前目录不一致")
    if manifest.get("status") == "undone":
        return 0
    entries = manifest.get("entries")
    if not isinstance(entries, list):
        raise FileManagerError("清单缺少文件记录")

    pending: list[tuple[dict[str, object], Path, Path]] = []
    for entry in entries:
        if not isinstance(entry, dict) or not entry.get("moved"):
            continue
        original_rel = Path(str(entry.get("original", "")))
        quarantined_rel = Path(str(entry.get("quarantined", "")))
        if original_rel.is_absolute() or quarantined_rel.is_absolute() or ".." in original_rel.parts or ".." in quarantined_rel.parts:
            raise FileManagerError("清单包含越界路径")
        original = (scan_root / original_rel).resolve(strict=False)
        quarantined = (scan_root / quarantined_rel).resolve(strict=False)
        if not _is_under(original, scan_root) or not _is_under(quarantined, scan_root):
            raise FileManagerError("清单包含越界路径")
        _assert_no_symlink_between(original, scan_root)
        _assert_no_symlink_between(quarantined, scan_root)
        if original.exists() or _is_link_like(original):
            raise FileManagerError(f"恢复会覆盖现有文件，已停止：{original}")
        if _is_link_like(quarantined) or not quarantined.is_file():
            raise FileManagerError(f"隔离文件不存在或不是普通文件：{quarantined}")
        pending.append((entry, original, quarantined))

    # All targets are checked before restoring any file, so conflicts do not
    # result in a partial restore.
    for _, original, _ in pending:
        original.parent.mkdir(parents=True, exist_ok=True)
        _assert_no_symlink_between(original, scan_root)
        if original.exists() or _is_link_like(original):
            raise FileManagerError(f"恢复会覆盖现有文件，已停止：{original}")

    restored_entries: list[dict[str, object]] = []
    try:
        for entry, original, quarantined in pending:
            os.replace(quarantined, original)
            entry["moved"] = False
            restored_entries.append(entry)
            _write_manifest(manifest_file, manifest)
        manifest["status"] = "undone"
        _write_manifest(manifest_file, manifest)
    except Exception:
        # Keep the remaining moved flags accurate if restoration is interrupted.
        manifest["status"] = "partial_undo"
        _write_manifest(manifest_file, manifest)
        raise
    return len(restored_entries)

