from __future__ import annotations

import csv
from pathlib import Path
import sqlite3
import tempfile
import unittest

from local_file_manager.scan_all_fixed_drives import (
    CACHE_DIRS,
    SYSTEM_DIRS,
    hash_candidates,
    index_drive,
    safe_text,
    write_reports,
)


class StreamingReportTests(unittest.TestCase):
    def test_safe_text_escapes_unpaired_surrogates(self) -> None:
        self.assertEqual(safe_text("broken\udcffname"), r"broken\udcffname")

    def test_streaming_scan_reports_cross_directory_duplicates(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary) / "volume"
            root.mkdir()
            reports = root / "local_file_manager" / "reports"
            reports.mkdir(parents=True)
            (reports / "ignore.csv").write_text("ignore", encoding="utf-8")
            (root / "cache").mkdir()
            (root / "cache" / "ignored.bin").write_bytes(b"same data")
            (root / "a.bin").write_bytes(b"same data")
            nested = root / "nested"
            nested.mkdir()
            (nested / "b.bin").write_bytes(b"same data")
            (nested / "unique.txt").write_bytes(b"different size")

            report_dir = Path(temporary) / "report-output"
            report_dir.mkdir()
            connection = sqlite3.connect(":memory:")
            connection.execute("CREATE TABLE files(path TEXT PRIMARY KEY, size INTEGER, mtime REAL, mtime_ns TEXT, drive TEXT)")
            connection.execute("CREATE TABLE hashes(path TEXT PRIMARY KEY, size INTEGER, sha256 TEXT, mtime REAL)")
            connection.execute("CREATE TABLE issues(kind TEXT, drive TEXT, path TEXT, detail TEXT)")
            index_drive(connection, str(root), {name.casefold() for name in SYSTEM_DIRS | CACHE_DIRS}, reports)

            self.assertEqual(hash_candidates(connection), 2)
            duplicates_path, _issues_path, summary = write_reports(connection, report_dir)

            self.assertEqual(summary["total_files"], 3)
            self.assertEqual(summary["duplicate_groups"], 1)
            self.assertEqual(summary["duplicate_files"], 2)
            self.assertEqual(summary["reclaimable_bytes"], len(b"same data"))
            with duplicates_path.open(encoding="utf-8-sig", newline="") as stream:
                rows = list(csv.DictReader(stream))
            self.assertEqual(len(rows), 2)
            self.assertEqual({Path(row["完整路径"]).name for row in rows}, {"a.bin", "b.bin"})
            self.assertEqual(sum(row["保留建议"] == "建议保留" for row in rows), 1)
            connection.close()


if __name__ == "__main__":
    unittest.main()
