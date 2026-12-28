# 气温预报基线实验 · Temperature forecast baselines

[进阶实验 · 比较五种预报方法 / Compare five methods](models/README.md)

[打开 2 月 23 日 15 时的例子 / Open the example](https://guhang2011.github.io/demos/temperature-lab/?h=6&day=5&hour=15) · [学习笔记 / Walkthrough](https://guhang2011.github.io/notebook/temperature-baselines.html) · [数据 / Data](data.json)

在南京附近，提前 6 小时估计 2024 年 2 月 23 日 15 时的气温。9 时气温为 −2.2 °C，昨天 15 时为 −1.7 °C，目标时刻的再分析参考值为 0.3 °C。沿用这两个历史值，误差分别为 −2.5 °C 和 −2.0 °C。把当天 24 个小时放在一起看，哪种方法更准？

For a six-hour forecast near Nanjing at 15:00 on 23 February 2024, the 09:00 temperature was −2.2 °C and yesterday at 15:00 it was −1.7 °C. Against the reanalysis reference of 0.3 °C, the two errors were −2.5 °C and −2.0 °C. How do the methods compare across all 24 hours that day?

| 2 月 23 日 · 23 Feb · 6 h | MAE (°C) | RMSE (°C) | Bias (°C) |
| --- | ---: | ---: | ---: |
| 起报时气温 · Persistence | **0.917** | 1.206 | −0.242 |
| 昨天同期 · Previous day | 1.008 | **1.112** | −0.392 |

平均绝对误差（MAE）给每度误差相同的权重。均方根误差（RMSE）先平方再求平均，最后开方，几次较大的误差就能改变排序。偏差（Bias）取预报值减参考值的平均，负值代表整体偏冷。

MAE averages absolute errors. RMSE takes the square root of the mean squared error, giving larger misses more weight. Here that changes the ranking. Bias averages forecast minus reference, so negative values indicate a cold bias.

## 复算 · Reproduce

从本目录运行，使用 Python 3.9+ 和 Node.js 20+ 的标准库。第一条命令输出 28 组结果，第二条保留未格式化的数值，第三条测试浏览器使用的计算模块。

Run in this directory with Python 3.9+ and Node.js 20+. No additional dependencies are needed. The commands print all 28 comparisons, emit the unformatted scores as JSON and test the browser's scoring module.

```sh
python reproduce.py
python reproduce.py --json
node --test metrics.test.mjs
```

- 目标时刻为 `t`，提前量 `h` 可取 1、6、12 或 24 小时。两种预报分别取 `T[t−h]` 和 `T[t−24]`。选 24 小时可检查两条曲线是否完全重合。
- 前 48 小时只作历史输入。`day=0` 评估 2 月 19 日至 24 日全部 144 小时，`day=1…6` 依次选择其中一天。两个方法和各提前量共用相同目标时刻。

For target hour `t` and lead `h` of 1, 6, 12 or 24 hours, compare `T[t−h]` with `T[t−24]`. At 24 hours the two forecasts coincide. The first 48 hours provide history. All leads and both methods share the same targets, either the full 144 hours of 19–24 February (`day=0`) or one day (`day=1…6`).

## 数据与限制 · Data and limits

Weather data by [Open-Meteo](https://open-meteo.com/) · [ERA5, C3S / ECMWF](https://doi.org/10.24381/cds.adbb2d47) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · [原始请求 / API query](https://archive-api.open-meteo.com/v1/archive?latitude=32.06&longitude=118.80&start_date=2024-02-17&end_date=2024-02-24&hourly=temperature_2m&timezone=Asia%2FShanghai&models=era5&temperature_unit=celsius)

截取 2024 年 2 月 17 日至 24 日的 192 个逐小时 2 米气温值（UTC+8），整理为本地数据并另算基线与误差。请求位置为 32.06°N、118.80°E，返回网格中心为 32.00°N、118.75°E，降尺度海拔为 13 米。回算把再分析气温同时用作输入和参考，假设历史值即时可用。实验未使用站点实测或当时发布的预报，无法据此判断实时业务表现。

The local file contains 192 hourly 2 m temperatures for 17–24 February 2024 (UTC+8), reformatted for this exercise. The requested point was 32.06°N, 118.80°E and the returned grid centre was 32.00°N, 118.75°E, with downscaling to 13 m. We computed the baselines and scores using reanalysis as both input and reference, assuming zero reporting delay. This retrospective exercise uses no station readings or archived operational forecasts and cannot establish real-time forecast skill.
