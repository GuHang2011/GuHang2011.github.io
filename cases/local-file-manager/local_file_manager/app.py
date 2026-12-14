"""Local file manager with exact-duplicate review and reversible quarantine."""

from __future__ import annotations

import ctypes
import csv
import hashlib
import json
import os
import queue
import shutil
import subprocess
import sys
import threading
import time
from collections import defaultdict
from datetime import datetime
from pathlib import Path
from tkinter import filedialog, messagebox, ttk
import tkinter as tk

try:  # support both `python app.py` and package execution
    from .core import FileRecord, PartialQuarantineError, hash_duplicate_candidates, scan_directory, quarantine_paths, undo_batch
except ImportError:  # pragma: no cover - direct script execution
    from core import FileRecord, PartialQuarantineError, hash_duplicate_candidates, scan_directory, quarantine_paths, undo_batch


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
MAX_VISIBLE_ROWS = 1500


def fixed_drives() -> list[str]:
    """Return mounted Windows fixed-drive roots, without requiring pywin32."""
    if os.name != "nt":
        return []
    roots: list[str] = []
    try:
        mask = ctypes.windll.kernel32.GetLogicalDrives()
        get_drive_type = ctypes.windll.kernel32.GetDriveTypeW
        for index in range(26):
            if mask & (1 << index):
                root = f"{chr(65 + index)}:\\"
                if get_drive_type(ctypes.c_wchar_p(root)) == 3:  # DRIVE_FIXED
                    roots.append(root)
    except (AttributeError, OSError):
        return []
    return roots


def format_size(size: int) -> str:
    value = float(size)
    for unit in ("B", "KB", "MB", "GB", "TB"):
        if value < 1024 or unit == "TB":
            return f"{value:.0f} {unit}" if unit == "B" else f"{value:.2f} {unit}"
        value /= 1024
    return f"{value:.2f} TB"


def record_attr(record, key: str, default=None):
    if isinstance(record, dict):
        return record.get(key, default)
    return getattr(record, key, default)


class FileManager(tk.Tk):
    def __init__(self) -> None:
        super().__init__()
        self.title("本地文件管理器")
        self.geometry("1220x790")
        self.minsize(980, 640)
        self.configure(bg="#f3f6fb")

        self.path_var = tk.StringVar(value=os.getcwd())
        self.include_common_var = tk.BooleanVar(value=False)
        self.status_var = tk.StringVar(value="选择目录后开始扫描；文件只按内容哈希识别完全重复项。")
        self.search_var = tk.StringVar()
        self.type_filter_var = tk.StringVar(value="全部类型")
        self.records: list = []
        self.duplicates: list[list] = []
        self.skipped_dirs: list[str] = []
        self.scan_errors: list[str] = []
        self.full_scan_report = False
        self.full_scan_summary: dict | None = None
        self.scan_process: subprocess.Popen | None = None
        self.latest_manifests: list[tuple[str, str]] = []
        self.latest_removed_records: list = []
        self.last_scan_roots: list[str] = []
        self.last_scan_full_drive = False
        self.selected_group: list = []
        self.keeper_path: str | None = None
        self.events: queue.Queue = queue.Queue()
        self.scanning = False
        local_data = Path(os.environ.get("LOCALAPPDATA", str(Path.home()))) / "LocalFileManager"
        self.history_path = local_data / "last_operation.json"
        self._load_last_operation()

        self._build_style()
        self._build_ui()
        self.protocol("WM_DELETE_WINDOW", self._on_close)
        self.after(150, self._drain_events)

    def _build_style(self) -> None:
        style = ttk.Style(self)
        try:
            style.theme_use("clam")
        except tk.TclError:
            pass
        style.configure("TFrame", background="#f3f6fb")
        style.configure("Card.TFrame", background="#ffffff", relief="flat")
        style.configure("TLabel", background="#f3f6fb", foreground="#17253d", font=("Microsoft YaHei UI", 10))
        style.configure("Title.TLabel", font=("Microsoft YaHei UI", 21, "bold"), foreground="#10223d")
        style.configure("Sub.TLabel", foreground="#63728a")
        style.configure("CardTitle.TLabel", background="#ffffff", foreground="#67768d", font=("Microsoft YaHei UI", 9))
        style.configure("CardValue.TLabel", background="#ffffff", foreground="#152947", font=("Microsoft YaHei UI", 17, "bold"))
        style.configure("Accent.TButton", background="#2459d3", foreground="#ffffff", padding=(14, 8), font=("Microsoft YaHei UI", 10, "bold"))
        style.map("Accent.TButton", background=[("active", "#1c49b3"), ("disabled", "#a9b8d3")])
        style.configure("TButton", padding=(10, 7), font=("Microsoft YaHei UI", 9))
        style.configure("Treeview", rowheight=27, font=("Microsoft YaHei UI", 9), background="#ffffff", fieldbackground="#ffffff")
        style.configure("Treeview.Heading", font=("Microsoft YaHei UI", 9, "bold"), background="#edf2fa", foreground="#31415b")
        style.configure("TNotebook", background="#f3f6fb", borderwidth=0)
        style.configure("TNotebook.Tab", padding=(15, 9), font=("Microsoft YaHei UI", 9))

    def _build_ui(self) -> None:
        outer = ttk.Frame(self, padding=(22, 18, 22, 14))
        outer.pack(fill="both", expand=True)

        header = ttk.Frame(outer)
        header.pack(fill="x")
        ttk.Label(header, text="本地文件管理器", style="Title.TLabel").pack(anchor="w")
        ttk.Label(
            header,
            text="按类型浏览文件；只有 SHA-256 内容完全一致的文件才会列为重复。合并会隔离副本，并保留撤销记录。",
            style="Sub.TLabel",
        ).pack(anchor="w", pady=(4, 14))

        controls = ttk.Frame(outer, style="Card.TFrame", padding=12)
        controls.pack(fill="x", pady=(0, 12))
        controls.columnconfigure(0, weight=1)
        path_entry = ttk.Entry(controls, textvariable=self.path_var)
        path_entry.grid(row=0, column=0, sticky="ew", padx=(0, 8))
        self.choose_button = ttk.Button(controls, text="选择目录…", command=self._choose_directory)
        self.choose_button.grid(row=0, column=1, padx=(0, 8))
        self.scan_button = ttk.Button(controls, text="扫描当前目录", style="Accent.TButton", command=self._scan_current)
        self.scan_button.grid(row=0, column=2, padx=(0, 8))
        self.all_drives_button = ttk.Button(controls, text="扫描全部固定盘", command=self._scan_all_drives)
        self.all_drives_button.grid(row=0, column=3)
        ttk.Checkbutton(
            controls,
            text="包含缓存和依赖目录（可能显著增加耗时）",
            variable=self.include_common_var,
        ).grid(row=1, column=0, columnspan=4, sticky="w", pady=(8, 0))

        metrics = ttk.Frame(outer)
        metrics.pack(fill="x", pady=(0, 12))
        self.metric_files = self._metric_card(metrics, "已扫描文件", "—")
        self.metric_size = self._metric_card(metrics, "文件总量", "—")
        self.metric_groups = self._metric_card(metrics, "完全重复组", "—")
        self.metric_reclaim = self._metric_card(metrics, "可隔离副本", "—")

        self.notebook = ttk.Notebook(outer)
        self.notebook.pack(fill="both", expand=True)
        self.files_tab = ttk.Frame(self.notebook, padding=12)
        self.duplicates_tab = ttk.Frame(self.notebook, padding=12)
        self.types_tab = ttk.Frame(self.notebook, padding=12)
        self.log_tab = ttk.Frame(self.notebook, padding=12)
        self.notebook.add(self.files_tab, text="文件浏览")
        self.notebook.add(self.duplicates_tab, text="重复核验")
        self.notebook.add(self.types_tab, text="类型统计")
        self.notebook.add(self.log_tab, text="操作记录")
        self._build_files_tab()
        self._build_duplicates_tab()
        self._build_types_tab()
        self._build_log_tab()

        footer = ttk.Frame(outer)
        footer.pack(fill="x", pady=(9, 0))
        self.progress = ttk.Progressbar(footer, mode="indeterminate", length=170)
        self.progress.pack(side="right", padx=(10, 0))
        ttk.Label(footer, textvariable=self.status_var, style="Sub.TLabel").pack(side="left", fill="x", expand=True)

    def _metric_card(self, parent, title: str, value: str) -> ttk.Label:
        card = ttk.Frame(parent, style="Card.TFrame", padding=(14, 11))
        card.pack(side="left", fill="x", expand=True, padx=(0, 10))
        ttk.Label(card, text=title, style="CardTitle.TLabel").pack(anchor="w")
        value_label = ttk.Label(card, text=value, style="CardValue.TLabel")
        value_label.pack(anchor="w", pady=(4, 0))
        return value_label

    def _build_files_tab(self) -> None:
        bar = ttk.Frame(self.files_tab)
        bar.pack(fill="x", pady=(0, 8))
        ttk.Label(bar, text="搜索文件名或路径").pack(side="left")
        search = ttk.Entry(bar, textvariable=self.search_var, width=38)
        search.pack(side="left", padx=(8, 14))
        search.bind("<KeyRelease>", lambda _event: self._render_files())
        ttk.Label(bar, text="类型").pack(side="left")
        self.type_combo = ttk.Combobox(bar, textvariable=self.type_filter_var, state="readonly", width=18, values=["全部类型"])
        self.type_combo.pack(side="left", padx=8)
        self.type_combo.bind("<<ComboboxSelected>>", lambda _event: self._render_files())
        self.files_count_label = ttk.Label(bar, text="等待扫描", style="Sub.TLabel")
        self.files_count_label.pack(side="right")
        self.files_tree = self._tree(self.files_tab, ("name", "type", "size", "modified", "path"), ("文件名", "类型", "大小", "修改时间", "完整路径"), (220, 120, 110, 155, 560))
        self.files_tree.bind("<Double-1>", self._open_selected_file)

    def _build_duplicates_tab(self) -> None:
        toolbar = ttk.Frame(self.duplicates_tab)
        toolbar.pack(fill="x", pady=(0, 8))
        self.duplicates_count_label = ttk.Label(toolbar, text="请先扫描目录", style="Sub.TLabel")
        self.duplicates_count_label.pack(side="left")
        self.export_button = ttk.Button(toolbar, text="导出 CSV…", command=self._export_duplicates, state="disabled")
        self.export_button.pack(side="right", padx=(8, 0))
        self.undo_button = ttk.Button(toolbar, text="撤销最近一次合并", command=self._undo_last, state="disabled")
        self.undo_button.pack(side="right")
        panes = ttk.Panedwindow(self.duplicates_tab, orient="vertical")
        panes.pack(fill="both", expand=True)
        upper = ttk.Frame(panes)
        lower = ttk.Frame(panes)
        panes.add(upper, weight=2)
        panes.add(lower, weight=3)
        self.duplicates_tree = self._tree(upper, ("number", "filename", "copies", "size", "reclaim", "hash"), ("组", "代表文件", "份数", "单份大小", "可隔离", "SHA-256（前 16 位）"), (52, 260, 70, 110, 110, 190))
        self.duplicates_tree.bind("<<TreeviewSelect>>", self._select_duplicate_group)
        hint = ttk.Frame(lower)
        hint.pack(fill="x", pady=(0, 6))
        ttk.Label(hint, text="选择下方一行作为保留文件；执行后，其余完全相同的副本会移入各自磁盘的隔离区。", style="Sub.TLabel").pack(side="left")
        self.merge_button = ttk.Button(hint, text="保留所选文件，隔离其余副本", style="Accent.TButton", command=self._merge_selected, state="disabled")
        self.merge_button.pack(side="right")
        self.members_tree = self._tree(lower, ("filename", "size", "modified", "path"), ("文件名", "大小", "修改时间", "完整路径（选中即保留）"), (240, 110, 155, 620))
        self.members_tree.bind("<<TreeviewSelect>>", self._select_keeper)

    def _build_types_tab(self) -> None:
        self.types_hint = ttk.Label(self.types_tab, text="按扩展名汇总，可帮助识别文档、图片、压缩包和项目产物。", style="Sub.TLabel")
        self.types_hint.pack(anchor="w", pady=(0, 8))
        self.types_tree = self._tree(self.types_tab, ("extension", "count", "size", "share"), ("扩展名", "文件数", "总大小", "文件数占比"), (180, 150, 180, 180))

    def _build_log_tab(self) -> None:
        ttk.Label(self.log_tab, text="隔离操作会在原磁盘内保留文件和 JSON 恢复清单；此处显示本次运行的操作记录。", style="Sub.TLabel").pack(anchor="w", pady=(0, 8))
        self.log_text = tk.Text(self.log_tab, wrap="word", height=20, background="#ffffff", foreground="#263650", relief="flat", padx=10, pady=8, font=("Microsoft YaHei UI", 9))
        self.log_text.pack(fill="both", expand=True)
        self.log_text.configure(state="disabled")

    def _tree(self, parent, columns, headings, widths):
        container = ttk.Frame(parent)
        container.pack(fill="both", expand=True)
        tree = ttk.Treeview(container, columns=columns, show="headings", selectmode="browse")
        for column, heading, width in zip(columns, headings, widths):
            tree.heading(column, text=heading)
            tree.column(column, width=width, minwidth=50, anchor="w", stretch=(column in {"path", "hash", "filename"}))
        y_scroll = ttk.Scrollbar(container, orient="vertical", command=tree.yview)
        x_scroll = ttk.Scrollbar(container, orient="horizontal", command=tree.xview)
        tree.configure(yscrollcommand=y_scroll.set, xscrollcommand=x_scroll.set)
        tree.grid(row=0, column=0, sticky="nsew")
        y_scroll.grid(row=0, column=1, sticky="ns")
        x_scroll.grid(row=1, column=0, sticky="ew")
        container.rowconfigure(0, weight=1)
        container.columnconfigure(0, weight=1)
        return tree

    def _choose_directory(self) -> None:
        selected = filedialog.askdirectory(initialdir=self.path_var.get() or os.getcwd(), title="选择要管理的目录")
        if selected:
            self.path_var.set(selected)

    def _set_busy(self, busy: bool) -> None:
        self.scanning = busy
        state = "disabled" if busy else "normal"
        self.scan_button.configure(state=state)
        self.all_drives_button.configure(state=state)
        self.choose_button.configure(state=state)
        if busy:
            self.progress.start(10)
        else:
            self.progress.stop()

    def _scan_current(self) -> None:
        root = Path(self.path_var.get()).expanduser()
        if not root.exists() or not root.is_dir():
            messagebox.showerror("无法扫描", "请选择一个存在的目录。")
            return
        self._start_scan([str(root.resolve())], full_drive=False)

    def _scan_all_drives(self) -> None:
        roots = fixed_drives()
        if not roots:
            messagebox.showerror("无法扫描", "没有检测到 Windows 固定盘。你仍可选择单个目录进行扫描。")
            return
        label = "、".join(root.rstrip("\\") for root in roots)
        if not messagebox.askyesno(
            "确认扫描全部固定盘",
            f"将扫描 {label} 下可读取的文件内容并计算 SHA-256。相同大小的候选文件会跨盘核验。\n\n系统目录和常见缓存目录会跳过，磁盘较大时可能耗时较长。是否开始？",
        ):
            return
        self._set_busy(True)
        self.full_scan_report = True
        self.full_scan_summary = None
        self.status_var.set(f"正在为 {len(roots)} 个固定盘生成只读报告…")
        self._log(f"开始扫描全部固定盘：{', '.join(roots)}")
        threading.Thread(target=self._run_full_drive_report, daemon=True).start()

    def _run_full_drive_report(self) -> None:
        script = Path(__file__).resolve().with_name("scan_all_fixed_drives.py")
        output_lines: list[str] = []
        try:
            process = subprocess.Popen(
                self._full_scan_command(script),
                cwd=str(script.parent),
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True,
                encoding="utf-8",
                errors="replace",
                bufsize=1,
            )
            self.scan_process = process
            assert process.stdout is not None
            for line in process.stdout:
                clean_line = line.rstrip()
                output_lines.append(clean_line)
                if len(output_lines) > 300:
                    del output_lines[:100]
                if clean_line:
                    self.events.put(("report_progress", clean_line))
            return_code = process.wait()
            self.scan_process = None
            if return_code != 0:
                raise RuntimeError("\n".join(output_lines[-20:]) or f"扫描脚本退出码为 {return_code}")

            summary = None
            for start in range(len(output_lines) - 1, -1, -1):
                if output_lines[start].strip() == "{":
                    try:
                        summary = json.loads("\n".join(output_lines[start:]))
                        break
                    except json.JSONDecodeError:
                        continue
            if summary is None:
                raise RuntimeError("扫描脚本未输出有效报告摘要")

            groups: dict[int, list[FileRecord]] = defaultdict(list)
            report_path = Path(summary["duplicate_report"])
            with report_path.open("r", encoding="utf-8-sig", newline="") as stream:
                for row in csv.DictReader(stream):
                    try:
                        modified = datetime.fromisoformat(row["修改时间"]).timestamp() if row["修改时间"] else 0.0
                        record = FileRecord(
                            path=Path(row["完整路径"]),
                            size=int(row["大小（字节）"]),
                            mtime=modified,
                            sha256=row["SHA-256"],
                        )
                        groups[int(row["重复组"])].append(record)
                    except (KeyError, ValueError):
                        continue
            duplicates = list(groups.values())
            issues_path = Path(summary["issues_report"])
            skipped: list[str] = []
            errors: list[str] = []
            with issues_path.open("r", encoding="utf-8-sig", newline="") as stream:
                for row in csv.DictReader(stream):
                    formatted = f"{row.get('盘符', '')} {row.get('路径', '')} {row.get('详情', '')}".strip()
                    if row.get("类型") == "跳过目录" and len(skipped) < 100:
                        skipped.append(formatted)
                    elif row.get("类型") != "跳过目录" and len(errors) < 100:
                        errors.append(formatted)
            flat_records = [record for group in duplicates for record in group]
            self.events.put(("full_report_done", flat_records, duplicates, summary, skipped, errors))
        except Exception as exc:
            self.scan_process = None
            self.events.put(("full_report_error", str(exc)))

    @staticmethod
    def _full_scan_command(script: Path) -> list[str]:
        launcher = shutil.which("py")
        if launcher:
            return [launcher, "-3", "-X", "utf8", str(script)]
        interpreter = Path(sys.executable)
        if interpreter.name.lower() == "pythonw.exe":
            console_interpreter = interpreter.with_name("python.exe")
            if console_interpreter.exists():
                interpreter = console_interpreter
        return [str(interpreter), "-X", "utf8", str(script)]

    def _on_close(self) -> None:
        process = self.scan_process
        if process is not None and process.poll() is None:
            if not messagebox.askyesno("扫描仍在运行", "退出会停止当前全盘扫描。要退出吗？"):
                return
            process.terminate()
        self.destroy()

    def _start_scan(self, roots: list[str], full_drive: bool) -> None:
        self._set_busy(True)
        self.full_scan_report = False
        self.full_scan_summary = None
        self.last_scan_roots = list(roots)
        self.last_scan_full_drive = full_drive
        self.status_var.set(f"正在扫描 {len(roots)} 个目录，请稍候…")
        self._log(f"开始扫描：{', '.join(roots)}")
        worker = threading.Thread(target=self._scan_worker, args=(roots, full_drive, self.include_common_var.get()), daemon=True)
        worker.start()

    def _scan_worker(self, roots: list[str], full_drive: bool, include_common: bool) -> None:
        all_records: list = []
        skipped: list[str] = []
        errors: list[str] = []
        total_done = 0
        for root in roots:
            self.events.put(("progress", total_done, root))

            last_reported = {"count": 0, "time": 0.0}

            def progress_callback(count: int, current_path: str, base=total_done, current_root=root):
                now = time.monotonic()
                if count - last_reported["count"] >= 500 or now - last_reported["time"] >= 0.5:
                    self.events.put(("progress", base + count, current_path or current_root))
                    last_reported["count"] = count
                    last_reported["time"] = now

            try:
                kwargs = {"include_common_excluded": include_common, "progress_callback": progress_callback}
                if full_drive:
                    kwargs["exclude_dirs"] = SYSTEM_DIRS
                    kwargs["exclude_paths"] = [Path(__file__).resolve().parent / "reports"]
                try:
                    result = scan_directory(root, **kwargs)
                except TypeError as exc:
                    # Compatibility for core implementations that have not added optional full-drive excludes.
                    if "exclude_dirs" not in kwargs or "exclude_dirs" not in str(exc):
                        raise
                    kwargs.pop("exclude_dirs", None)
                    result = scan_directory(root, **kwargs)
                found = list(getattr(result, "files", []))
                all_records.extend(found)
                total_done += len(found)
                skipped.extend(str(path) for path in getattr(result, "skipped_dirs", []))
                errors.extend(str(error) for error in getattr(result, "errors", []))
            except Exception as exc:  # a blocked drive should not stop the remaining volumes
                errors.append(f"{root}: {exc}")
        hash_progress = {"count": 0, "time": 0.0}

        def candidate_progress(count: int, path: str):
            now = time.monotonic()
            if count - hash_progress["count"] >= 500 or now - hash_progress["time"] >= 0.5:
                self.events.put(("hash_progress", count, path))
                hash_progress["count"] = count
                hash_progress["time"] = now

        all_records, duplicates, cross_root_errors = hash_duplicate_candidates(all_records, candidate_progress)
        errors.extend(cross_root_errors)
        duplicates.sort(key=lambda group: ((len(group) - 1) * int(record_attr(group[0], "size", 0))), reverse=True)
        self.events.put(("done", all_records, duplicates, skipped, errors, full_drive))

    def _drain_events(self) -> None:
        try:
            while True:
                event = self.events.get_nowait()
                if event[0] == "progress":
                    count, path = event[1], event[2]
                    self.status_var.set(f"已处理 {count:,} 个文件，当前路径 {path}")
                elif event[0] == "hash_progress":
                    count, path = event[1], event[2]
                    self.status_var.set(f"正在核验跨盘重复候选，已处理 {count:,} 个，当前路径 {path}")
                elif event[0] == "report_progress":
                    self.status_var.set(event[1])
                elif event[0] == "full_report_done":
                    _, self.records, self.duplicates, self.full_scan_summary, self.skipped_dirs, self.scan_errors = event
                    self.full_scan_report = True
                    self._set_busy(False)
                    self._render_all()
                    summary = self.full_scan_summary
                    issue_count = (
                        int(summary.get("skipped_directory_count", 0))
                        + int(summary.get("scan_error_count", 0))
                        + int(summary.get("hash_error_count", 0))
                        + int(summary.get("path_encoding_error_count", 0))
                    )
                    self.status_var.set(
                        f"全盘核验完成，检查 {summary.get('total_files', 0):,} 个文件，发现 {len(self.duplicates):,} 组完全重复项。"
                    )
                    self._log(
                        f"全盘核验完成：{len(summary.get('drives', []))} 个卷，{summary.get('total_files', 0):,} 个文件，{len(self.duplicates):,} 组重复项。"
                    )
                    self._log(f"重复清单：{summary.get('duplicate_report', '')}")
                    self._log(f"跳过和错误清单：{summary.get('issues_report', '')}")
                    if issue_count:
                        self._log(f"另有 {issue_count:,} 个路径跳过或读取异常，完整记录见报告。")
                elif event[0] == "full_report_error":
                    self._set_busy(False)
                    self._log(f"全盘扫描失败：{event[1]}")
                    self.status_var.set("全盘扫描失败，详情已写入操作记录。")
                    messagebox.showerror("全盘扫描失败", event[1])
                elif event[0] == "done":
                    _, self.records, self.duplicates, self.skipped_dirs, self.scan_errors, full_drive = event
                    self.full_scan_report = False
                    self.full_scan_summary = None
                    self._set_busy(False)
                    self._render_all()
                    issue_count = len(self.skipped_dirs) + len(self.scan_errors)
                    scope = "全部固定盘" if full_drive else "所选目录"
                    self.status_var.set(f"{scope}扫描完成：{len(self.records):,} 个文件，发现 {len(self.duplicates):,} 组完全重复项；{issue_count:,} 个路径跳过或异常。")
                    self._log(f"扫描结束：{scope}，{len(self.records):,} 个文件，{len(self.duplicates):,} 组完全重复项，{issue_count:,} 个跳过/异常路径。")
                    if issue_count:
                        self._log("部分目录无权读取或被排除。系统和缓存目录跳过属于预期。")
                        for skipped_path in self.skipped_dirs[:15]:
                            self._log(f"跳过目录：{skipped_path}")
                        for error in self.scan_errors[:15]:
                            self._log(f"扫描异常：{error}")
                        if issue_count > 15:
                            self._log(f"另有 {issue_count - 15} 条跳过或异常记录未在窗口中展开。")
                elif event[0] == "merge_done":
                    _, manifests, moved_paths, errors, keeper, duplicate_records = event
                    moved_path_keys = {str(Path(path).resolve()) for path in moved_paths}
                    moved = [record for record in duplicate_records if str(Path(str(record_attr(record, "path", ""))).resolve()) in moved_path_keys]
                    if manifests:
                        self.latest_manifests = manifests
                        self.latest_removed_records = moved
                        self._save_last_operation()
                    self.records = [record for record in self.records if str(Path(str(record_attr(record, "path", ""))).resolve()) not in moved_path_keys]
                    self._rebuild_duplicates_from_records()
                    self._render_all()
                    self.undo_button.configure(state="normal" if self.latest_manifests else "disabled")
                    if moved:
                        self._log(f"已保留 {keeper}，将 {len(moved)} 个完全相同副本移入隔离区；可撤销。")
                    if errors:
                        self._log("部分副本未能隔离：" + "；".join(errors))
                    self.status_var.set(f"已隔离 {len(moved):,} 个副本；{len(errors):,} 个磁盘操作失败。")
                    self.merge_button.configure(state="normal" if self.selected_group else "disabled")
                    if errors:
                        messagebox.showwarning("部分隔离未完成", "部分副本未能隔离，详情见“操作记录”。已完成的操作可以撤销。")
                elif event[0] == "undo_done":
                    _, restored, errors, remaining = event
                    restored_records = []
                    for record in self.latest_removed_records:
                        path = str(record_attr(record, "path", ""))
                        try:
                            candidate = Path(path)
                            if candidate.is_file() and candidate.stat().st_size == int(record_attr(record, "size", -1)):
                                digest = self._hash_file(candidate)
                                if digest == str(record_attr(record, "sha256", "")):
                                    restored_records.append(record)
                        except OSError:
                            pass
                    existing = {str(Path(str(record_attr(record, "path", ""))).resolve()) for record in self.records}
                    self.records.extend(record for record in restored_records if str(Path(str(record_attr(record, "path", ""))).resolve()) not in existing)
                    self.latest_manifests = remaining
                    self.latest_removed_records = [record for record in self.latest_removed_records if str(record_attr(record, "path", "")) not in {str(record_attr(item, "path", "")) for item in restored_records}]
                    self._save_last_operation()
                    self.undo_button.configure(state="normal" if self.latest_manifests else "disabled")
                    self._rebuild_duplicates_from_records()
                    self._render_all()
                    self._log(f"撤销完成：恢复 {restored:,} 个副本；按哈希核验后重新加入 {len(restored_records):,} 个文件。")
                    if errors:
                        self._log("部分恢复失败：" + "；".join(errors))
                    self.status_var.set(f"已恢复 {restored:,} 个副本；{len(errors):,} 个恢复操作失败。")
                    if errors:
                        messagebox.showwarning("部分恢复未完成", "部分文件未能恢复，详情见“操作记录”。原路径冲突的文件已跳过。")
        except queue.Empty:
            pass
        self.after(150, self._drain_events)

    @staticmethod
    def _hash_file(path: Path) -> str:
        digest = hashlib.sha256()
        with path.open("rb") as stream:
            for block in iter(lambda: stream.read(1024 * 1024), b""):
                digest.update(block)
        return digest.hexdigest()

    def _rebuild_duplicates_from_records(self) -> None:
        groups: dict[tuple[int, str], list] = defaultdict(list)
        for record in self.records:
            digest = str(record_attr(record, "sha256", ""))
            if digest:
                groups[(int(record_attr(record, "size", 0)), digest)].append(record)
        self.duplicates = [group for group in groups.values() if len(group) > 1]
        self.duplicates.sort(key=lambda group: (len(group) - 1) * int(record_attr(group[0], "size", 0)), reverse=True)

    def _render_all(self) -> None:
        total_files = len(self.records)
        total_bytes = sum(int(record_attr(record, "size", 0)) for record in self.records)
        if self.full_scan_report and self.full_scan_summary:
            total_files = int(self.full_scan_summary.get("total_files", total_files))
            total_bytes = int(self.full_scan_summary.get("total_bytes", total_bytes))
        reclaimable = sum((len(group) - 1) * int(record_attr(group[0], "size", 0)) for group in self.duplicates)
        self.metric_files.configure(text=f"{total_files:,}")
        self.metric_size.configure(text=format_size(total_bytes))
        self.metric_groups.configure(text=f"{len(self.duplicates):,}")
        self.metric_reclaim.configure(text=format_size(reclaimable))
        self.export_button.configure(state="normal")
        extensions = sorted({self._extension(record) for record in self.records})
        self.type_combo.configure(values=["全部类型", *extensions])
        self.type_filter_var.set("全部类型")
        self.types_hint.configure(
            text="当前列表只载入重复组成员。选择单个目录扫描可查看该目录的完整类型统计。"
            if self.full_scan_report
            else "按扩展名汇总，可帮助识别文档、图片、压缩包和项目产物。"
        )
        self._render_files()
        self._render_duplicates()
        self._render_types()

    @staticmethod
    def _extension(record) -> str:
        name = Path(str(record_attr(record, "path", ""))).name
        suffix = Path(name).suffix.lower()
        return suffix if suffix else "（无扩展名）"

    def _render_files(self) -> None:
        self.files_tree.delete(*self.files_tree.get_children())
        query = self.search_var.get().strip().lower()
        wanted_type = self.type_filter_var.get()
        matching = []
        for record in self.records:
            path = str(record_attr(record, "path", ""))
            extension = self._extension(record)
            if wanted_type != "全部类型" and extension != wanted_type:
                continue
            if query and query not in path.lower():
                continue
            matching.append(record)
        for record in matching[:MAX_VISIBLE_ROWS]:
            path = str(record_attr(record, "path", ""))
            mtime = float(record_attr(record, "mtime", 0) or 0)
            try:
                modified = datetime.fromtimestamp(mtime).strftime("%Y-%m-%d %H:%M")
            except (OSError, OverflowError, ValueError):
                modified = "—"
            self.files_tree.insert("", "end", values=(Path(path).name, self._extension(record), format_size(int(record_attr(record, "size", 0))), modified, path))
        shown = min(len(matching), MAX_VISIBLE_ROWS)
        if self.full_scan_report:
            self.files_count_label.configure(text=f"全盘报告载入重复组成员 {len(self.records):,} 个，当前显示 {shown:,} 个")
        else:
            self.files_count_label.configure(text=f"匹配 {len(matching):,} 个；显示前 {shown:,} 个")

    def _render_duplicates(self) -> None:
        self.duplicates_tree.delete(*self.duplicates_tree.get_children())
        for index, group in enumerate(self.duplicates[:MAX_VISIBLE_ROWS], start=1):
            first = group[0]
            path = str(record_attr(first, "path", ""))
            size = int(record_attr(first, "size", 0))
            digest = str(record_attr(first, "sha256", ""))
            self.duplicates_tree.insert("", "end", iid=f"group-{index - 1}", values=(index, Path(path).name, len(group), format_size(size), format_size((len(group) - 1) * size), digest[:16]))
        count = len(self.duplicates)
        shown = min(count, MAX_VISIBLE_ROWS)
        self.duplicates_count_label.configure(text=f"{count:,} 组完全相同文件；显示前 {shown:,} 组（按可隔离空间排序）")
        if self.duplicates:
            first = self.duplicates_tree.get_children()
            if first:
                self.duplicates_tree.selection_set(first[0])
                self._select_duplicate_group()
        else:
            self.selected_group = []
            self.keeper_path = None
            self.merge_button.configure(state="disabled")
            self.members_tree.delete(*self.members_tree.get_children())

    def _select_duplicate_group(self, _event=None) -> None:
        selected = self.duplicates_tree.selection()
        self.members_tree.delete(*self.members_tree.get_children())
        self.selected_group = []
        self.keeper_path = None
        if not selected:
            self.merge_button.configure(state="disabled")
            return
        try:
            index = int(selected[0].split("-")[-1])
            self.selected_group = self.duplicates[index]
        except (ValueError, IndexError):
            self.merge_button.configure(state="disabled")
            return
        # Recommend the shallowest and shortest path as the keeper; the user can select another row.
        keeper = min(
            self.selected_group,
            key=lambda record: (len(Path(str(record_attr(record, "path", ""))).parts), len(str(record_attr(record, "path", ""))), -float(record_attr(record, "mtime", 0) or 0)),
        )
        for member_index, record in enumerate(self.selected_group):
            path = str(record_attr(record, "path", ""))
            mtime = float(record_attr(record, "mtime", 0) or 0)
            try:
                modified = datetime.fromtimestamp(mtime).strftime("%Y-%m-%d %H:%M")
            except (OSError, OverflowError, ValueError):
                modified = "—"
            self.members_tree.insert("", "end", iid=f"member-{member_index}", values=(Path(path).name, format_size(int(record_attr(record, "size", 0))), modified, path))
            if path == str(record_attr(keeper, "path", "")):
                self.members_tree.selection_set(f"member-{member_index}")
                self.members_tree.focus(f"member-{member_index}")
                self.keeper_path = path
        self.merge_button.configure(state="normal")

    def _select_keeper(self, _event=None) -> None:
        selected = self.members_tree.selection()
        if selected:
            self.keeper_path = str(self.members_tree.item(selected[0], "values")[-1])

    def _merge_selected(self) -> None:
        group = self.selected_group
        keeper = self.keeper_path
        if not group or not keeper:
            return
        keeper_record = next((record for record in group if str(record_attr(record, "path", "")) == keeper), None)
        if keeper_record is None:
            messagebox.showerror("无法合并", "保留文件不在当前重复组中，请重新选择。")
            return
        duplicate_records = [record for record in group if str(record_attr(record, "path", "")) != keeper]
        size = int(record_attr(group[0], "size", 0))
        description = "\n".join(str(record_attr(record, "path", "")) for record in duplicate_records[:8])
        if len(duplicate_records) > 8:
            description += f"\n…另有 {len(duplicate_records) - 8} 个副本"
        if not messagebox.askyesno(
            "确认隔离重复副本",
            f"保留：\n{keeper}\n\n将以下 {len(duplicate_records)} 个完全相同副本移入各自磁盘的隔离目录（可撤销，不会删除）：\n{description}\n\n可恢复空间：{format_size(len(duplicate_records) * size)}。继续吗？",
        ):
            return
        self.merge_button.configure(state="disabled")
        threading.Thread(target=self._merge_worker, args=(duplicate_records, keeper), daemon=True).start()

    def _merge_worker(self, duplicate_records: list, keeper: str) -> None:
        by_root: dict[str, list[str]] = defaultdict(list)
        for record in duplicate_records:
            path = Path(str(record_attr(record, "path", ""))).resolve()
            by_root[str(path.anchor)].append(str(path))
        manifests: list[tuple[str, str]] = []
        moved_paths: list[str] = []
        errors: list[str] = []
        for root, paths in by_root.items():
            try:
                manifest = quarantine_paths(root, paths, keeper)
                manifests.append((root, str(manifest)))
            except PartialQuarantineError as exc:
                if exc.manifest_path.is_file():
                    manifests.append((root, str(exc.manifest_path)))
                    try:
                        manifest_data = json.loads(exc.manifest_path.read_text(encoding="utf-8"))
                        moved_paths.extend(str(Path(root) / entry["original"]) for entry in manifest_data.get("entries", []) if entry.get("moved"))
                    except (OSError, json.JSONDecodeError, TypeError, KeyError):
                        pass
                errors.append(f"{root}: {exc}")
            except Exception as exc:
                errors.append(f"{root}: {exc}")
            else:
                try:
                    manifest_data = json.loads(Path(manifest).read_text(encoding="utf-8"))
                    moved_paths.extend(str(Path(root) / entry["original"]) for entry in manifest_data.get("entries", []) if entry.get("moved"))
                except (OSError, json.JSONDecodeError, TypeError, KeyError):
                    moved_paths.extend(paths)
        self.events.put(("merge_done", manifests, moved_paths, errors, keeper, duplicate_records))

    def _undo_last(self) -> None:
        if not self.latest_manifests:
            return
        if not messagebox.askyesno("撤销最近一次合并", "将把最近隔离的副本恢复到原路径；若原路径已有文件，将跳过以避免覆盖。继续吗？"):
            return
        self.undo_button.configure(state="disabled")
        threading.Thread(target=self._undo_worker, args=(list(self.latest_manifests),), daemon=True).start()

    def _undo_worker(self, manifests: list[tuple[str, str]]) -> None:
        restored = 0
        errors = []
        remaining = []
        for root, manifest in manifests:
            try:
                restored += int(undo_batch(root, manifest) or 0)
            except Exception as exc:
                errors.append(f"{manifest}: {exc}")
                remaining.append((root, manifest))
        self.events.put(("undo_done", restored, errors, remaining))

    def _export_duplicates(self) -> None:
        if not self.records:
            return
        target = filedialog.asksaveasfilename(
            title="导出完全重复文件清单",
            defaultextension=".csv",
            initialfile="完全重复文件清单.csv",
            filetypes=[("CSV 表格", "*.csv")],
        )
        if not target:
            return
        try:
            with open(target, "w", encoding="utf-8-sig", newline="") as stream:
                writer = csv.writer(stream)
                writer.writerow(["重复组", "保留建议", "文件名", "大小（字节）", "修改时间", "SHA-256", "完整路径"])
                for group_index, group in enumerate(self.duplicates, start=1):
                    recommended = min(
                        group,
                        key=lambda record: (len(Path(str(record_attr(record, "path", ""))).parts), len(str(record_attr(record, "path", ""))), -float(record_attr(record, "mtime", 0) or 0)),
                    )
                    for record in group:
                        path = str(record_attr(record, "path", ""))
                        mtime = float(record_attr(record, "mtime", 0) or 0)
                        try:
                            modified = datetime.fromtimestamp(mtime).strftime("%Y-%m-%d %H:%M:%S")
                        except (OSError, OverflowError, ValueError):
                            modified = ""
                        writer.writerow([
                            group_index,
                            "建议保留" if path == str(record_attr(recommended, "path", "")) else "",
                            Path(path).name,
                            int(record_attr(record, "size", 0)),
                            modified,
                            record_attr(record, "sha256", ""),
                            path,
                        ])
            self._log(f"已导出 {len(self.duplicates):,} 组完全重复文件到 {target}")
            messagebox.showinfo("导出完成", f"重复文件清单已保存到\n{target}")
        except OSError as exc:
            messagebox.showerror("导出失败", str(exc))

    def _load_last_operation(self) -> None:
        try:
            data = json.loads(self.history_path.read_text(encoding="utf-8"))
            self.latest_manifests = [(str(item["root"]), str(item["manifest"])) for item in data.get("manifests", [])]
            self.latest_removed_records = list(data.get("records", []))
            if self.latest_manifests:
                self.after(300, lambda: self.undo_button.configure(state="normal"))
        except (OSError, json.JSONDecodeError, TypeError, KeyError):
            self.latest_manifests = []
            self.latest_removed_records = []

    def _save_last_operation(self) -> None:
        try:
            self.history_path.parent.mkdir(parents=True, exist_ok=True)
            if not self.latest_manifests:
                self.history_path.unlink(missing_ok=True)
                return
            payload = {
                "manifests": [{"root": root, "manifest": manifest} for root, manifest in self.latest_manifests],
                "records": [
                    {
                        "path": str(record_attr(record, "path", "")),
                        "size": int(record_attr(record, "size", 0)),
                        "mtime": float(record_attr(record, "mtime", 0) or 0),
                        "sha256": str(record_attr(record, "sha256", "")),
                    }
                    for record in self.latest_removed_records
                ],
            }
            temporary = self.history_path.with_suffix(".tmp")
            temporary.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
            os.replace(temporary, self.history_path)
        except OSError as exc:
            self._log(f"无法保存撤销入口：{exc}")

    def _render_types(self) -> None:
        self.types_tree.delete(*self.types_tree.get_children())
        counts: dict[str, list[int]] = defaultdict(lambda: [0, 0])
        total = len(self.records)
        for record in self.records:
            extension = self._extension(record)
            counts[extension][0] += 1
            counts[extension][1] += int(record_attr(record, "size", 0))
        rows = sorted(counts.items(), key=lambda item: item[1][1], reverse=True)
        for extension, (count, size) in rows[:MAX_VISIBLE_ROWS]:
            share = f"{count / total:.1%}" if total else "0%"
            self.types_tree.insert("", "end", values=(extension, f"{count:,}", format_size(size), share))

    def _open_selected_file(self, _event=None) -> None:
        selected = self.files_tree.selection()
        if not selected:
            return
        path = str(self.files_tree.item(selected[0], "values")[-1])
        try:
            os.startfile(path)  # type: ignore[attr-defined]
        except (AttributeError, OSError) as exc:
            messagebox.showerror("无法打开文件", str(exc))

    def _log(self, message: str) -> None:
        timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        self.log_text.configure(state="normal")
        self.log_text.insert("end", f"[{timestamp}] {message}\n")
        self.log_text.see("end")
        self.log_text.configure(state="disabled")


if __name__ == "__main__":
    FileManager().mainloop()
