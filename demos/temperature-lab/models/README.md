# 六小时气温预报 · Comparing five methods

[交互实验 / Explorer](https://guhang2011.github.io/demos/temperature-lab/models/) · [学习笔记 / Notes](https://guhang2011.github.io/notebook/temperature-models.html) · [原基线实验 / Baselines](../)

2 月 15 日早上 4 点，南京附近气温为 12.3 °C。六小时后气温降到 4.6 °C，随机森林却报了 21.38 °C。可以[查看这一小时](https://guhang2011.github.io/demos/temperature-lab/models/?day=15&model=forest&hour=10)，再切到全部 24 天，比较它在这两个范围内的排名。

At 04:00 on 15 February the reference was 12.3 °C. Six hours later it had dropped to 4.6 °C. Random forest predicted 21.38 °C. Its average absolute error over the entire window was the lowest of the five methods, yet persistence beat it on 11 days.

## 结果 · Results

同一组 576 个目标时刻，每天 24 个整点。按日胜出指当天的平均绝对误差严格小于持续法。MAE 和 RMSE 的单位都是 °C。

| 方法 / Method | MAE | RMSE | Days below persistence MAE |
| --- | ---: | ---: | ---: |
| 随机森林 / Random forest | 1.692 | 2.554 | 13 |
| LSTM | 1.745 | 2.687 | 13 |
| 线性回归 / Linear regression | 1.806 | 2.723 | 14 |
| 持续法 / Persistence | 2.798 | 4.214 | — |
| 昨日同期 / Previous day | 3.193 | 4.607 | 9 |

## 复算和训练 · Reproduction

在本目录执行。仅复算已保存的预测用 Python 3.9+ 标准库即可，校验包括原始序列文件摘要、时间轴、两条基线、最佳验证轮次、逐日比较与总体误差。

Run here with Python 3.9+ to check the input file, timestamps, baselines, validation curve, daily comparison and overall errors. No training dependencies needed.

```sh
python verify.py
```

重新训练时在独立 Python 3.12 环境安装依赖。脚本使用 CPU 单线程，指定新文件名以保留上次结果。第二个参数文件用于比较每种模型与公开记录的最大预测差异。

For a fresh run, use a separate Python 3.12 environment with compatible wheels for [the recorded versions](requirements.txt). The full run uses one CPU thread. Choose an unused output filename. The last command compares forecasts against the saved values.

```sh
python -m pip install -r requirements.txt
python train.py --out recomputed.json
python verify.py recomputed.json
```

本次环境为 Python 3.12.10、NumPy 2.5.4、scikit-learn 1.9.1、PyTorch 2.14.1+cu130，训练使用 CPU。随机种子 42。同一环境重复两次，保存到小数点后六位的预报逐项一致。换机器或依赖版本后，数值可能略有差异。

The browser replays [saved predictions](predictions.json), including the 30 validation MAEs and package versions. Two runs with seed 42 produced identical saved forecasts here. Library builds and hardware can affect results. [ECharts bundle and rebuild instructions](vendor/rebuild.mjs) · [License](vendor/LICENSE.txt) · [Notices](vendor/NOTICE.txt).

## 时间边界 · Chronological split

| 用途 / Use | 目标时刻 / Targets (UTC+8, inclusive) | n |
| --- | --- | ---: |
| Train | 2023-01-02 05:00 – 2023-12-31 17:00 | 8,725 |
| Validation | 2024-01-01 00:00 – 2024-01-31 17:00 | 738 |
| Test | 2024-02-01 00:00 – 2024-02-24 23:00 | 576 |

- 对目标时刻 t，输入为 t−29 到 t−6 的 24 个逐小时气温，温差目标为 T[t] − T[t−6]。标准化只使用训练窗口覆盖的历史气温。持续法取 T[t−6]，昨日同期取 T[t−24]。
- 训练期和验证期末尾分别留出六小时，保证最后一个用于拟合或选择模型的标签早于下一段的首次起报。滚动起报时允许使用已经到达起报时刻的气温，整个测试期保持参数固定。
- 线性回归与随机森林使用 24 个气温值及起报小时的正弦、余弦。森林含 100 棵树，叶节点至少 5 个样本。单层 LSTM 隐藏维度 24，每步输入气温和时刻的正弦、余弦。Adam 学习率 0.004，批大小 128，最小化温差均方误差。30 轮中验证 MAE 最低的是第 22 轮。
- 比较仅覆盖一个位置的一段冬季天气。相邻预报共用许多输入，不能当作 576 个独立样本。一次固定种子的结果不足以确定普遍最优模型。

Each rolling forecast for hour t uses hourly temperatures from t−29 through t−6 and a daily clock cycle. The trained methods estimate the change from t−6 to t. Scaling uses training history only. A six-hour gap in targets precedes each new split. LSTM epoch 22 had the lowest January validation MAE. Parameters are frozen for testing and the inputs advance hourly. The two rules copy the temperature at t−6 or t−24. These overlapping, single-location winter windows and one seed cannot establish general superiority.

## 数据 · Data

Weather data by [Open-Meteo](https://open-meteo.com/) · [ERA5 hourly single levels, C3S / ECMWF](https://doi.org/10.24381/cds.adbb2d47) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · [API request](https://archive-api.open-meteo.com/v1/archive?latitude=32.06&longitude=118.80&start_date=2023-01-01&end_date=2024-02-24&hourly=temperature_2m&timezone=Asia%2FShanghai&models=era5&temperature_unit=celsius).

[series.json](series.json) 保存 2023 年 1 月 1 日到 2024 年 2 月 24 日共 10,080 个逐小时 2 米气温值。请求坐标 32.06°N、118.80°E，返回网格中心 32.00°N、118.75°E，默认降尺度海拔 13 m。时间按北京时间排列。实验自行整理时间序列、训练模型并计算误差。

The selected 10,080 hourly 2 m reanalysis temperatures serve as both inputs and reference. The request near Nanjing returned grid centre 32.00°N, 118.75°E with default elevation adjustment to 13 m. This retrospective exercise assumes zero reporting delay. It cannot measure operational forecast skill or stand in for station observations.
