# 南京附近的六小时降水提醒 · Six-hour precipitation alerts near Nanjing

[打开实验 / Replay](https://guhang2011.github.io/demos/rain-window/) · [双语笔记 / Notes](https://guhang2011.github.io/notebook/rain-window.html) · [原始查询 / API query](https://archive-api.open-meteo.com/v1/archive?latitude=32.06&longitude=118.80&start_date=2021-12-31&end_date=2025-01-01&hourly=precipitation&models=era5&timezone=Asia%2FShanghai)

把提醒阈值从 30% 降到 10%，2024 年多发了 197 次提醒。其中 48 次补上了先前的漏报，另有 149 次虚警。原因可以在 [data.json](data.json) 里逐个时段核对。

Lowering the threshold from 30% to 10% added 197 alerts in the 2024 replay. Those windows accounted for 149 false alarms and 48 hits. All had 0.1–0.9 mm in the preceding six hours.

## 数据与分组 · Data and groups

每个整点的值是刚结束一小时的总降水量，含降雪等的水当量。北京时间每天 00、06、12、18 时各作一次判断。例如 06 时起报，输入取 01–06 时六个值，检验取 07–12 时六个值。后者合计达到 **1.0 mm** 记作一次事件。全天连续降水可以对应多个事件。

按起报时间划分，2022–2023 年共 2,920 次用于估计概率。2024 年共 1,464 次用于检验。上一年末最后一个检验窗口结束于次年元旦 00 时。所有阈值都使用同一张历史频率表，直接比较分数与阈值，判断条件为大于或等于。

Each hourly value covers the preceding hour. At local issue time *t* (00, 06, 12 or 18 in UTC+8), sum hours *t−5* through *t* and look up the raw 2022–23 event frequency in that group. An event means at least 1.0 mm of total precipitation, including snow water equivalent, summed over *t+1* through *t+6*. Issue dates determine the split. The last fitting target ends at the first 2024 issue time. Alerts use the unrounded fraction ≥ threshold.

| 前六小时 / Past 6 h (mm) | 2022–23 达标 / Total | 估计概率 / Estimate | 2024 达标 / Total |
|---|---:|---:|---:|
| 0 | 68 / 2,158 | 3.15% | 37 / 1,043 |
| 0.1–0.9 | 95 / 367 | 25.89% | 48 / 197 |
| 1.0–2.9 | 83 / 179 | 46.37% | 49 / 101 |
| 3.0–9.9 | 107 / 164 | 65.24% | 61 / 90 |
| ≥ 10.0 | 42 / 52 | 80.77% | 29 / 33 |

## 2024 年回算 · 2024 replay

| 提醒阈值 / Threshold | 命中 / Hit | 虚警 / False alarm | 漏报 / Miss | 正确否定 / Correct negative |
|---|---:|---:|---:|---:|
| 10% | 187 | 234 | 37 | 1,006 |
| 30% | 139 | 85 | 85 | 1,155 |
| 50% | 90 | 33 | 134 | 1,207 |
| 80% | 29 | 4 | 195 | 1,236 |

给每个时段的概率打分，用 Brier 分数，即概率和事件指示值（0 或 1）之差的平方的平均值，越小越好。分组概率为 **0.08246**，每次都报历史总频率（395 / 2,920）为 **0.12991**。阈值只改变是否提醒，保留原概率时这项评分不变。

The Brier score averages squared probability errors. The five empirical probabilities scored **0.08246**, against **0.12991** for a constant 395 / 2,920. Predicting the previous six-hour event as 0 or 1 scored **0.11612**. This persistence rule issued the same alerts as the 30% threshold here.

## 复算 · Reproduce

Python 3.9+，只用标准库。前三条命令离线运行。可选的最后两条命令重新获取并检查快照。若接口修订数据，脚本会报告差异，保留原文件。

Python 3.9+ standard library. Run in this directory. The first three commands work offline. The optional fresh download requires an unused filename and reports any difference from the archived snapshot.

```sh
python -B download.py
python -B verify.py
python -B verify.py --threshold 10 20 25 26 30 50 80
python -B download.py --out fresh.json
python -B verify.py --data fresh.json
```

## 来源与限制 · Scope and attribution

[Open-Meteo](https://open-meteo.com/) · [Historical Weather API](https://open-meteo.com/en/docs/historical-weather-api) · [ERA5, C3S / ECMWF](https://doi.org/10.24381/cds.adbb2d47) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

请求南京附近 32.06°N、118.80°E，接口返回网格中心 32.00°N、118.75°E。2021-12-31 至 2025-01-01 共 26,352 个整点。下载时核对逐小时时间戳和单位，将毫米乘十存为整数。数组从 `start` 起每小时一个值。这里只考察一个网格和一个检验年。相邻窗口可能属于同一天气过程，回算还假定资料即时可得，实际预报需考虑发布延迟。

One ERA5 reanalysis grid near Nanjing, one test year. We checked 26,352 timestamps and converted hourly millimetres to integer tenths from 31 Dec 2021 through 1 Jan 2025. Successive windows can share a weather system. The replay assumes immediate availability of reanalysis data and cannot establish real-time forecast skill.
