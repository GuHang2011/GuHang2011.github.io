# 顾航 · 工程项目与学习记录

[个人主页](https://guhang2011.github.io/) · [项目与演示](https://guhang2011.github.io/projects.html) · [学习笔记](https://guhang2011.github.io/notebook/) · [简历](https://guhang2011.github.io/research/cv.html)

这里整理我的前端与应用开发项目、教学案例和研究记录。先从首页的作物巡检、辅导员协作和配置化表单看起；项目目录收录 17 个项目入口，笔记集有 61 篇中英双语文章。

This repository contains my engineering portfolio, project demonstrations and bilingual study notes. The homepage starts with crop inspection, campus collaboration and configurable forms. The directory includes 17 projects; the notebook contains 61 articles.

## 知道现在几点，气温能报得更准吗？ · Time of day and temperature

[比较四组输入](https://guhang2011.github.io/demos/temperature-lab/ablation/) · [阅读笔记](https://guhang2011.github.io/notebook/temperature-ablation.html) · [训练代码和复算](demos/temperature-lab/ablation/)

在南京附近的同一网格上，分别用四组输入重新训练随机森林。只给起报气温时，加上起报时刻，平均绝对误差降低 0.895 °C。已有 24 个气温值时，降幅为 0.091 °C。这里比较的是 2024 年 2 月 1–24 日、随机种子 42 的 576 个六小时预报。

At one grid point near Nanjing, adding the issue hour reduced MAE by 0.895 °C with only the current temperature and by 0.091 °C with a full day of readings. The experiment reuses a 24-day winter period. [Open-Meteo](https://open-meteo.com/) · [ERA5](https://doi.org/10.24381/cds.adbb2d47) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## 南京降水提醒实验 · How many extra alerts were useful?

[调整阈值](https://guhang2011.github.io/demos/rain-window/) · [两次午后降水](https://guhang2011.github.io/notebook/rain-window.html) · [复算代码和数据](demos/rain-window/)

用南京附近一个网格 2022–2023 年的降水记录估计概率，再回看 2024 年的 1,464 个时段。提醒阈值从 30% 降至 10% 后，少漏报 48 次，增加了 149 次虚警。可导出逐时段结果，查看哪几次提醒改变了判断。

Compare two April afternoons, then check all 1,464 six-hour windows in 2024. Lowering the threshold from 30% to 10% caught 48 more events and added 149 false alarms at this grid point. [Open-Meteo](https://open-meteo.com/) · [ERA5](https://doi.org/10.24381/cds.adbb2d47) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## 江苏 13 城气温回算 · One model, thirteen grid points

[查看逐小时偏差](https://guhang2011.github.io/demos/temperature-lab/jiangsu/) · [模型迁移笔记](https://guhang2011.github.io/notebook/jiangsu-transfer.html) · [代码与复算](demos/temperature-lab/jiangsu/)

将南京训练的随机森林固定下来，在另外 12 处网格用当地气温回算。看全部 24 天，模型在 12 处的平均绝对误差均低于持续法。只看 2 月 15 日，只有 3 处仍然占优。

A Nanjing-trained forest was applied without refitting at 12 more locations. It beat persistence on MAE at all 12 over the 24-day window, but only three on 15 February. [Weather data by Open-Meteo](https://open-meteo.com/) · [ERA5](https://doi.org/10.24381/cds.adbb2d47) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## 提前六小时报气温 · Comparing five methods

[逐日对比](https://guhang2011.github.io/demos/temperature-lab/models/) · [训练代码与复算](demos/temperature-lab/models/) · [LSTM 实验笔记](https://guhang2011.github.io/notebook/temperature-models.html)

2024 年 2 月 1–24 日，随机森林在南京附近 576 次回算中平均绝对误差最低（1.692 °C），但按天计算仍有 11 天输给持续法。点开 [2 月 15 日上午十点](https://guhang2011.github.io/demos/temperature-lab/models/?model=forest&day=15&hour=10)，可以看到它高估了 16.78 °C。

Compare two baselines, linear regression, random forest and a small LSTM on the same hourly targets. The page replays saved predictions from one ERA5 grid location. [Data and scope](demos/temperature-lab/models/README.md).

## 气温预报基线实验 · Temperature forecast baselines

[打开实验](https://guhang2011.github.io/demos/temperature-lab/) · [读计算过程](https://guhang2011.github.io/notebook/temperature-baselines.html) · [数据、来源与复算脚本](demos/temperature-lab/)

拿南京附近 192 小时的 ERA5 再分析气温做回算。2 月 23 日，提前 6 小时预报，沿用起报气温的 MAE 为 0.917 °C，昨日同期为 1.008 °C。改看 RMSE，后者更低。选择日期和时长，导出逐小时误差，看看哪些时刻改变了排名。

Compare persistence and the same hour yesterday on six fixed days near Nanjing. Explore four lead times, export a CSV and reproduce the scores in Python. Weather data by [Open-Meteo](https://open-meteo.com/) · [ERA5](https://doi.org/10.24381/cds.adbb2d47) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## 两本书，一组降雨记录

- [《模型思维》读书笔记](https://guhang2011.github.io/notebook/bayes-rain-alerts.html) · 把实况达标的比例从 10% 调到 1%，看看收到提醒后的达标概率。
- [《气象大数据与人工智能》读书笔记](https://guhang2011.github.io/notebook/rain-forecast-verification.html) · 比较常规、严格和从不提醒三种规则，试算漏报和空报的代价。

两道练习共用 1,000 个自拟站点时段，书目信息与选读章节见文末。

## 可以看什么

| 内容 | 入口 |
| --- | --- |
| 工程案例、截图、源码与在线演示 | [项目目录](projects.html) |
| Agent 草稿审批与工具回执 | [在线审批台](https://guhang2011.github.io/demos/agent-workbench/) · [实现手记](notebook/agent-draft-receipt.html) |
| React 流式回答：停止与重试 | [交互实验](demos/ai-stream/) |
| 字段配置、预览与导入 | [表单编辑器](demos/low-code-form/) |
| 前端、数据处理、模型和 Agent 学习 | [笔记目录](notebook/) |
| 论文说明与拟研究计划 | [研究记录](research.html) |

演示页会注明预设数据、模拟服务和需要本地部署的部分。KANO 等上游代码、Live2D 角色及引用材料保留来源。笔记含 AI 辅助起草与翻译，代码示例和实际运行的检查分别标注。

Neurocomputing 与 Climate Risk Management 两篇稿件均为第一作者投稿，尚未录用；研究页中的计划与已完成工作分开记录。

## 本地预览

站点是静态 HTML、CSS 和 JavaScript，无需安装依赖即可预览：

```sh
python -m http.server 8000
```

打开 `http://localhost:8000`。React 演示的源码、构建方式和依赖见各自目录中的 README。

## 修改内容

- 首页编辑 `index.html`，当前主要样式在 `portfolio.css` 与 `engineering-journal.css`。项目目录为 `projects.html`。
- 中英文使用成对的 `data-zh` 和 `data-en` 属性；默认跟随浏览器语言，并记住手动选择。无 JavaScript 时显示英文内容。
- 笔记源文件在 `notebook/content/*.json`，修改后运行 `python notebook/build.py`，提交生成的 HTML。
- `notebook/notebook.js` 处理搜索与每批 12 篇的展开；URL 保留主题、关键词和已展开数量。无 JavaScript 时可阅读全部文章。
- 首页的截图放大、阅读进度、深色模式与减少动态效果仍可使用。修改后检查中英文、手机宽度、键盘操作和链接。
- 投稿状态、作者信息和实验结果按实际材料更新。

## 本轮整理

2026-11-20：在线演示分类支持刷新、分享与返回恢复，修复卡片内部标题链接；笔记页底部增大字号与链接点击区域。[问题与验证记录](reviews/demo-navigation-20261120.md)。

2026-11-19：修复视频标题与概要链接定位、悬浮播放器收起期间的加载失败提示，以及电信业务演示的 Enter 操作。[问题与验证记录](reviews/media-keyboard-20261119.md)。

2026-11-18：继续检查低代码编辑、流式回答与文章目录交互，修复键盘焦点、草稿保留和当前段落提示。[问题与验证记录](reviews/interaction-review-20261118.md)。

2026-11-16：修复项目筛选与旧锚点冲突、手机菜单键盘焦点；演示目录补齐已有入口并同步实拍图。[问题与验证记录](reviews/navigation-directory-20261116.md)。

2026-11-15：同步禾镜 v1.9.5 连续复核与六张新界面图、沭阳之家 v2.0.0 部署准备、MeteoFormer 下载与失败恢复说明；截图图集增加搜索和分类，新增发布检查复盘与资源检查示例。截图保留实际拍摄日期。

2026-11-13：重新拍摄项目界面，同步首页、项目目录、案例页及个人页的缩略图与大图；修复虚拟主播预览区下移。[最新截图图集](project-screenshots.html) · [截图来源与维护](assets/project-previews/20261113/README.md)。

2026-11-12：同步禾镜、沭阳之家、资料归档与丝路演示的近期信息；将 MeteoFormer 补入项目目录，新增手机工作台阅读笔记。


2026-11-09：重排首页图文，改写项目简介，减少文章中的重复引导语，修复中文样式选择器和项目目录错位，并增加笔记分批展开。

[问题与验证记录](reviews/site-reading-20261109.md) · [历史更新记录](SITE_HISTORY.md)
