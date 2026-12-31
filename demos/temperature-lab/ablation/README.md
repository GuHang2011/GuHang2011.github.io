# 起报时刻能帮多少忙？ · Does the issue hour help?

[交互实验 / Replay](https://guhang2011.github.io/demos/temperature-lab/ablation/) · [学习笔记 / Note](https://guhang2011.github.io/notebook/temperature-ablation.html) · [原始实验 / Original study](../models/)

同一个南京附近的网格，提前六小时报气温。若只知道现在几度，加入起报时刻让平均绝对误差（MAE）降低 **0.895 °C**。已有连续 24 个气温值时，降幅为 **0.091 °C**。这两组差值都按未四舍五入的 MAE 相减，主实验种子为 42。

Adding the issue hour reduced MAE by **0.895 °C** with only the current temperature and **0.091 °C** with a full day of temperatures. These contrasts compare four separately trained random forests at the same 576 target times.

| 输入 / Inputs | 列名 / Key | MAE (°C) | RMSE (°C) |
| --- | --- | ---: | ---: |
| 24 个气温值和起报时刻 / 24 temperatures + hour | `full` | 1.692 | 2.554 |
| 24 个气温值 / 24 temperatures | `noClock` | 1.782 | 2.704 |
| 起报气温和起报时刻 / Current temperature + hour | `short` | 2.596 | 3.662 |
| 仅起报气温 / Current temperature | `instant` | 3.491 | 4.392 |

## 可复核的例子 · Two hours on 15 February

24 个气温值都保留时，加入时刻后有 295 个小时的绝对误差下降，按整日 MAE 比较有 13 天改善。2 月 15 日上午 10 时，参考气温 4.60 °C，无时刻输入的预报为 17.74 °C，加入后却升至 21.38 °C。同一天 22 时，参考气温 4.00 °C，两种预报分别为 13.73 和 5.43 °C。

With 24 temperatures, adding the hour improved absolute error in 295 of 576 hours and daily MAE on 13 of 24 days. The 10:00 and 22:00 cases show opposite effects on the same day. Times refer to the forecast **target** in UTC+8.

## 实验设计 · Design

- 沿用 [series.json](../models/series.json) 和原实验的温差目标。对目标整点 t，起报时刻为 t−6。所有组都使用起报气温，长窗口再加入 t−29 至 t−7 的 23 个气温值。时刻用起报小时的正弦、余弦表示。每组单独拟合 100 棵树，叶节点至少 5 个样本。预报为起报气温加上模型预测的温差。
- 训练使用 2023 年 1 月 2 日 05 时至 12 月 31 日 17 时的 8,725 个目标。标准化只取训练输入覆盖的气温。1 月验证段在原实验用于选择 LSTM 轮次，本次森林没有调参。2024 年 2 月 1–24 日按小时滚动起报，模型参数固定。
- 主结果见 [results.json](results.json) 的 `rows`。种子 42 的完整模型与 [原随机森林](../models/predictions.json) 在小数点后六位逐条一致。另用种子 7 和 2024 重训，预报按相同顺序存入 `sensitivity`。三个种子下，加入时刻后，长窗口 MAE 降低 0.075–0.103 °C，短窗口降低 0.895–0.910 °C。区间表示种子间的范围。

Each model estimates the six-hour change from the issue temperature. The long input adds the previous 23 hourly values. The clock adds sine and cosine of the issue hour. Each forest has 100 trees with at least five samples per leaf. Input scaling uses training history only. The 8,725 targets in 2023 match the original fit. The forests use fixed settings throughout the February 2024 replay. The auxiliary seeds 7 and 2024 follow the same order as seed 42, with the same timestamps, references and persistence baseline.

## 复算 · Reproduce

保留相邻的 [models](../models/) 目录。首条命令只用 Python 3.9+ 标准库，可核对输入、时间轴、参考值、持续法、原模型及各组误差。重新训练使用独立的 Python 3.12 环境，选择未占用的输出路径。

Keep the sibling `models` directory. The first command checks the published files offline using only the standard library. The remaining commands reproduce the fit on CPU. Recorded versions are Python 3.12.10, NumPy 2.5.4 and scikit-learn 1.9.1.

```sh
python verify.py
python -m pip install numpy==2.5.4 scikit-learn==1.9.1
python train.py --out recomputed.json
python verify.py recomputed.json
```

本机两次运行的 6,912 个预报值均一致。其他环境可能有微小差异。完整组与原模型的逐条核验要求六位小数一致。

Two local runs matched on all 6,912 predictions. The check requires six-decimal agreement with the original full forest. Different builds can change the last digits.

## 来源与限制 · Scope

[Open-Meteo](https://open-meteo.com/) · [ERA5 hourly single levels, C3S / ECMWF](https://doi.org/10.24381/cds.adbb2d47) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · [来源与查询条件 / Original query](../models/README.md)

南京附近 32.00°N、118.75°E 网格的逐小时 2 米气温再分析资料经整理后用于训练与回算。假定起报气温即时可得。本次复用已经查看过的冬季样本，相邻窗口有大量重叠。上述差值只描述这个模型、这段资料上加入输入后误差如何变化，无法证明因果关系或推及其他季节。

The experiment reuses a previously inspected 24-day winter window at one grid point. It assumes no delay in receiving the hourly 2 m reanalysis temperatures. Adjacent windows overlap. The observed differences describe these refitted models and give no causal or real-time forecast guarantee.
