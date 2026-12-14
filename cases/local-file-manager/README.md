# 本地文件管理器

使用 Python 标准库和 Tkinter 编写的 Windows 桌面工具。它按内容查找重复文件，由用户指定保留项，其他副本经确认后移入同盘隔离区。

[交互演示](https://guhang2011.github.io/demos/local-file-manager/)使用虚构样例，适合先试试选择保留项、预览和撤销。[工程案例](https://guhang2011.github.io/cases/local-file-manager/)介绍批次恢复和路径冲突的处理方式。

## 启动和测试

在 Windows 上安装带 Tkinter 的 Python 3.10 或更高版本。在本 README 所在的 `cases/local-file-manager` 目录打开 PowerShell。

```powershell
py -3 local_file_manager/app.py
```

单独运行下列命令可复现 14 项单元测试。测试使用临时目录和样例文件。

```powershell
py -3 -m unittest discover -s local_file_manager/tests -v
```

## 用三份小文件试一次

1. 建一个空的测试文件夹。新建 `a.txt`，写入 `same`，再将它原样复制为 `b.txt` 和 `c.txt`。
2. 把 `c.txt` 的内容改为 `else`，保持编码与换行方式不变。三个文件大小相同，但只有前两份的 SHA-256 摘要一致。
3. 扫描测试文件夹，在“重复核验”中保留 `a.txt`。预览时应只列出 `b.txt`。确认后，检查 `c.txt` 是否还在原处。
4. 撤销这次操作，确认 `b.txt` 已回到原位置。

隔离区位于原磁盘根目录下的 `.file-manager-quarantine`。副本仍占用磁盘空间。每批移动都有一份 JSON 清单记录原路径、隔离路径和操作进度。撤销前，程序先检查该批次的全部恢复目标。如果任一原路径已被占用，整批暂停恢复。核对冲突文件并腾出原路径后再重试。

## 生成全盘报告

需要盘点全部固定磁盘时，可单独运行报告脚本。

```powershell
py -3 local_file_manager/scan_all_fixed_drives.py
```

脚本使用临时 SQLite 索引汇总跨目录的同大小候选文件，计算哈希后在 `local_file_manager/reports/` 下写入 CSV 和 JSON。它不会移动或删除被扫描的文件。报告、临时索引和隔离清单可能含有真实路径、文件名和哈希值，请留在本机。

本次验证范围为 Python 语法检查和单元测试，桌面界面及真实全盘扫描尚未验收。
