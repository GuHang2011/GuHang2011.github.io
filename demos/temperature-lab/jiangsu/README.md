# 江苏 13 城气温回算 · Jiangsu temperature replay

[逐小时回看 / Replay](https://guhang2011.github.io/demos/temperature-lab/jiangsu/) · [双语笔记 / Notes](https://guhang2011.github.io/notebook/jiangsu-transfer.html) · [南京原实验 / Original run](../models/)

2 月 15 日上午十点，扬州附近的随机森林预报为 19.30 °C，再分析参考气温只有 4.10 °C。这天全省 13 处网格在这个小时都报暖了。[查看当天](https://guhang2011.github.io/demos/temperature-lab/jiangsu/?city=yangzhou&day=15&hour=10)，再切换到[全部时段](https://guhang2011.github.io/demos/temperature-lab/jiangsu/?city=yangzhou&day=0&hour=346)，可以比较单日和整个窗口里的差异。

At 10 am on 15 February the forest predicted 19.30 °C near Yangzhou against a 4.10 °C reference. It ran warm at all 13 points that hour. Select a city or a time cell to check the local series.

## 结果 · Results

南京用于核对上一次实验。下表只计算其余 12 处网格，每处等权，指标为平均绝对误差（MAE，°C）。持续法把起报时的气温直接用作六小时后的预测。

| 2024 年时段 / Period | 样本 / Grid-hours | 随机森林 / Forest | 持续法 / Persistence | 模型误差更低的网格 / Forest wins |
| --- | ---: | ---: | ---: | ---: |
| 2 月 1–24 日 / 1–24 Feb | 6,912 | 1.650 | 2.640 | 12 / 12 |
| 2 月 15 日 / 15 Feb | 288 | 4.343 | 3.369 | 3 / 12 |

The 12 locations outside Nanjing receive equal weight. The baseline repeats the temperature at issue time. The 15 February case was chosen after inspecting errors. The windows overlap, and grid points share weather systems. Neither the hours nor the locations should be treated as independent trials. This comparison does not estimate the advantage of refitting a model locally.

## 复算 · Reproduce

保留相邻的 [models](../models/) 文件夹，从当前目录运行。只检查公开数据和结果时使用 Python 3.9+ 标准库即可。第二个命令核对 576 个南京参考值及原实验结果，并按城市计算两种方法的 MAE。

Keep the sibling `models/` directory. These offline checks use only the Python standard library.

```sh
python download.py
python verify.py
```

如需从头训练，在独立 Python 3.12 环境使用本次记录的版本。脚本只使用 CPU，不依赖 PyTorch。第二次运行请另选输出文件名。

To refit the forest, use a fresh Python 3.12 environment. A second run requires a new filename. Different library versions may change the results.

```sh
python -m pip install numpy==2.5.4 scikit-learn==1.9.1
python transfer.py --out rerun.json
python verify.py rerun.json
```

如需重新下载数据，可运行 `python download.py --out fresh.json`，再运行 `python download.py --check fresh.json`。接口可能更新，训练脚本始终读取本目录已发布的 `grids.json`。页面使用 [ECharts](../models/vendor/rebuild.mjs) 展示已保存的预测，浏览时无需天气接口。

## 实验设计 · Protocol

- [transfer.py](transfer.py) 从 [series.json](../models/series.json) 取南京 2023 年数据，沿用原实验的 8,725 个训练目标和标准化参数计算方式。输入为目标时刻 t 之前第 29 到第 6 小时的 24 个气温，以及起报小时的正弦和余弦。预测目标为 T[t] − T[t−6]。森林有 100 棵树，叶节点最少 5 个样本，种子 42。
- 模型只拟合一次。换城市时使用该处过去 24 小时的气温，保留南京的标准化参数和树结构。没有输入城市名、位置、未来气温或其他城市同期气温。
- [grids.json](grids.json) 保存每处 2024 年 1 月 30 日至 2 月 24 日的 624 个整点，前 48 个时刻只供回看。[forecasts.json](forecasts.json) 从 2 月 1 日 00:00 开始，按北京时间连续排列。第 i 条预测对应参考值 temperatures[i+48]，持续法为 temperatures[i+42]。
- 热力图在单日视图显示每小时预报减参考值，全时段视图显示每天的平均有符号偏差。颜色在 ±8 °C 饱和，正负误差可能抵消。右侧 MAE 逐小时取绝对值后平均。CSV 导出全部 13 处所选时段的逐小时值。

The same 100-tree forest, seed 42, fits 8,725 targets from Nanjing in 2023. It predicts the six-hour change from the last 24 local temperatures and a cyclical issue-hour encoding. Training statistics and trees remain fixed across locations. The heatmap shows signed errors for an hour or the mean signed error for a day, with a ±8 °C colour limit. MAE averages absolute hourly errors. The CSV contains all 13 locations in the selected window.

## 数据与限制 · Data and limits

Weather data by [Open-Meteo](https://open-meteo.com/) · [ERA5 hourly single levels, C3S / ECMWF](https://doi.org/10.24381/cds.adbb2d47) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) · [API documentation](https://open-meteo.com/en/docs/historical-weather-api).

每座城市选取市区附近一个代表点。请求坐标、返回的网格中心、降尺度海拔和原始查询链接见 [grids.json](grids.json)。数据按时间整理，预测和误差由脚本另算。每个点只代表附近的 2 米再分析气温，无法代表全市。本次回算假设资料即时可得，实际资料有延迟。短期冬季样本的结论不宜推及其他季节或业务预报。

Each city label denotes one nearby 2 m temperature series, with request coordinates, returned grid centre, elevation adjustment and source URL recorded in the data file. We reformatted the series and computed forecasts and errors. This short winter replay assumes no reporting delay and cannot establish citywide conditions or real-time forecast skill.
