from __future__ import annotations

import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from local_file_manager.core import (
    FileManagerError,
    PartialQuarantineError,
    consolidate_group,
    hash_duplicate_candidates,
    quarantine_paths,
    scan_directory,
    undo_batch,
)


class ScanDirectoryTests(unittest.TestCase):
    def test_finds_only_exact_duplicates_and_skips_common_dirs(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / "a.txt").write_bytes(b"same")
            (root / "nested").mkdir()
            (root / "nested" / "copy.txt").write_bytes(b"same")
            (root / "different.txt").write_bytes(b"else")
            (root / "node_modules").mkdir()
            (root / "node_modules" / "ignored.txt").write_bytes(b"same")

            result = scan_directory(root)

            self.assertEqual(result.total_files, 3)
            self.assertEqual(result.total_bytes, 12)
            self.assertEqual(len(result.duplicates), 1)
            self.assertEqual({item.sha256 for item in result.duplicates[0]}, {result.duplicates[0][0].sha256})
            self.assertEqual({item.path.name for item in result.duplicates[0]}, {"a.txt", "copy.txt"})
            self.assertEqual(len(result.skipped_dirs), 1)
            self.assertEqual(result.duplicate_bytes_saved, 4)

    def test_custom_exclusions_are_case_insensitive_and_can_be_added_to_defaults(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / "System Volume Information").mkdir()
            (root / "System Volume Information" / "hidden.bin").write_bytes(b"hidden")
            (root / "visible.bin").write_bytes(b"shown")

            result = scan_directory(root, exclude_dirs={"system volume information"})

            self.assertEqual([record.path.name for record in result.files], ["visible.bin"])
            self.assertEqual(len(result.skipped_dirs), 1)

    def test_custom_exclude_path_skips_only_the_exact_subtree(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            reports = root / "tool" / "reports"
            reports.mkdir(parents=True)
            (reports / "scan.csv").write_text("report", encoding="utf-8")
            (root / "user-reports").mkdir()
            (root / "user-reports" / "keep.txt").write_text("keep", encoding="utf-8")

            result = scan_directory(root, exclude_paths=[reports])

            self.assertEqual([record.path.name for record in result.files], ["keep.txt"])
            self.assertEqual(len(result.skipped_dirs), 1)

    def test_quarantine_stays_excluded_when_cache_scan_is_enabled(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            quarantine = root / ".file-manager-quarantine"
            quarantine.mkdir()
            (quarantine / "old-copy.bin").write_bytes(b"same")
            (root / "visible.bin").write_bytes(b"same")

            result = scan_directory(root, include_common_excluded=True)

            self.assertEqual([record.path.name for record in result.files], ["visible.bin"])
            self.assertEqual(len(result.skipped_dirs), 1)

    def test_progress_callback_receives_file_count_and_path(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / "one.txt").write_text("one", encoding="utf-8")
            seen: list[tuple[int, str]] = []

            scan_directory(root, progress_callback=lambda count, path: seen.append((count, path)))

            self.assertEqual(len(seen), 1)
            self.assertEqual(seen[0][0], 1)
            self.assertEqual(Path(seen[0][1]).name, "one.txt")

    def test_global_candidates_find_one_copy_per_root(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            parent = Path(temporary)
            first = parent / "volume-a"
            second = parent / "volume-b"
            first.mkdir()
            second.mkdir()
            (first / "copy-a.bin").write_bytes(b"same bytes")
            (second / "copy-b.bin").write_bytes(b"same bytes")
            (second / "unique.bin").write_bytes(b"a different size")

            records = scan_directory(first).files + scan_directory(second).files
            updated, duplicates, errors = hash_duplicate_candidates(records)

            self.assertEqual(errors, [])
            self.assertEqual(len(duplicates), 1)
            self.assertEqual({record.path.name for record in duplicates[0]}, {"copy-a.bin", "copy-b.bin"})
            self.assertEqual(sum(bool(record.sha256) for record in updated), 2)


class ConsolidationTests(unittest.TestCase):
    def test_consolidate_and_undo_restores_files_from_manifest(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary) / "workspace"
            root.mkdir()
            keep = root / "keep.txt"
            redundant = root / "sub" / "redundant.txt"
            keep.write_bytes(b"identical payload")
            redundant.parent.mkdir()
            redundant.write_bytes(b"identical payload")

            manifest_path = consolidate_group(root, [keep, redundant], keep)

            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            quarantined = root / manifest["entries"][0]["quarantined"]
            self.assertTrue(keep.exists())
            self.assertFalse(redundant.exists())
            self.assertEqual(quarantined.read_bytes(), b"identical payload")
            self.assertEqual(manifest["status"], "quarantined")

            self.assertEqual(undo_batch(root, manifest_path), 1)
            self.assertEqual(redundant.read_bytes(), b"identical payload")
            self.assertTrue(keep.exists())
            self.assertEqual(json.loads(manifest_path.read_text(encoding="utf-8"))["status"], "undone")

    def test_cross_root_keeper_is_allowed_but_only_local_copy_moves(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            parent = Path(temporary)
            scanned = parent / "volume-b"
            scanned.mkdir()
            local_copy = scanned / "folder" / "copy.bin"
            local_copy.parent.mkdir()
            local_copy.write_bytes(b"shared content")
            keeper = parent / "volume-a-keeper.bin"
            keeper.write_bytes(b"shared content")

            manifest_path = quarantine_paths(scanned, [local_copy], keeper)

            self.assertTrue(keeper.exists())
            self.assertFalse(local_copy.exists())
            self.assertEqual(undo_batch(scanned, manifest_path), 1)
            self.assertTrue(local_copy.exists())

    def test_rejects_mismatched_content_without_moving_anything(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            first = root / "first.bin"
            second = root / "second.bin"
            first.write_bytes(b"first")
            second.write_bytes(b"other")

            with self.assertRaises(FileManagerError):
                quarantine_paths(root, [second], first)

            self.assertTrue(first.exists())
            self.assertTrue(second.exists())

    def test_undo_refuses_all_restores_if_any_target_would_be_overwritten(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            keeper = root / "keeper.txt"
            copy_a = root / "a" / "copy.txt"
            copy_b = root / "b" / "copy.txt"
            keeper.write_bytes(b"same")
            copy_a.parent.mkdir()
            copy_a.write_bytes(b"same")
            copy_b.parent.mkdir()
            copy_b.write_bytes(b"same")
            manifest_path = consolidate_group(root, [keeper, copy_a, copy_b], keeper)
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            quarantined_paths = [root / item["quarantined"] for item in manifest["entries"]]

            copy_a.parent.mkdir(exist_ok=True)
            copy_a.write_bytes(b"do not overwrite")
            with self.assertRaises(FileManagerError):
                undo_batch(root, manifest_path)

            self.assertEqual(copy_a.read_bytes(), b"do not overwrite")
            self.assertTrue(all(path.exists() for path in quarantined_paths))
            self.assertTrue(copy_b.parent.exists())
            self.assertFalse(copy_b.exists())

    def test_rejects_paths_outside_root(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            parent = Path(temporary)
            root = parent / "root"
            root.mkdir()
            outside = parent / "outside.txt"
            inside = root / "inside.txt"
            outside.write_bytes(b"same")
            inside.write_bytes(b"same")

            with self.assertRaises(FileManagerError):
                quarantine_paths(root, [outside], inside)

            self.assertTrue(outside.exists())
            self.assertTrue(inside.exists())

    def test_partial_quarantine_keeps_manifest_for_recovery(self) -> None:
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            keeper = root / "keeper.bin"
            copy_a = root / "a" / "copy.bin"
            copy_b = root / "b" / "copy.bin"
            keeper.write_bytes(b"same")
            copy_a.parent.mkdir()
            copy_a.write_bytes(b"same")
            copy_b.parent.mkdir()
            copy_b.write_bytes(b"same")

            real_replace = os.replace

            def fail_on_second_copy(source, destination):
                if Path(source) == copy_b:
                    raise OSError("simulated move failure")
                return real_replace(source, destination)

            with patch("local_file_manager.core.os.replace", side_effect=fail_on_second_copy):
                with self.assertRaises(PartialQuarantineError) as raised:
                    quarantine_paths(root, [copy_a, copy_b], keeper)

            manifest_path = raised.exception.manifest_path
            self.assertTrue(manifest_path.is_file())
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            self.assertEqual(manifest["status"], "partial")
            self.assertEqual(sum(bool(entry["moved"]) for entry in manifest["entries"]), 1)

            self.assertEqual(undo_batch(root, manifest_path), 1)
            self.assertTrue(copy_a.exists())
            self.assertTrue(copy_b.exists())
            self.assertTrue(keeper.exists())


if __name__ == "__main__":
    unittest.main()
