# Learning & project reflections · 学习笔记与项目心得

笔记集共 **61 篇中英双语笔记**。下方保留各批次的历史篇数。

## 2026-12-21 · 两本书里的降雨提醒

[《模型思维》与条件概率](bayes-rain-alerts.html)和[《气象大数据与人工智能》与预报检验](rain-forecast-verification.html)用同一组自拟数据解释命中率、虚警率和假阳性率。可切换达标频率、提醒规则和漏报代价，附 Python 练习。

## 2026-12-21 · Agent 的保存结果

新增[Agent 显示 done，草稿存了吗？](agent-draft-receipt.html)。在[网页演示](../demos/agent-workbench/)里试着拒绝保存，再同意一次。附 Node.js 脚本，可逐项核对允许、拒绝和到期三种结果。

## 2026-12-20 · 项目链接和吸顶导航

新增[跳到了项目，为什么看不到切换按钮？](sticky-project-links.html)。从[低代码表单的首页入口](../#project-low-code)出发，用几行脚本量出标签栏和导航栏的位置，再沿着两次滚动找原因。附键盘切换和浏览器后退的复查步骤。共 **53 篇中英双语笔记**。

## 2026-12-19 · 低代码表单的重复 ID

新增[一个叫 count 的字段，为什么让表单报错？](field-id-collision.html)。在[表单工作台](../demos/low-code-form/#example-count)应用示例草稿，再试空值和数字 0。文中附最小配置、旧版源码和两行浏览器检查代码。笔记集共 **52 篇中英双语笔记**，下方篇数按当时记录保留。

## 2026-12-16 · 气温预报中的起报时刻

[预报六小时后的气温，知道现在几点有多大用？](temperature-ablation.html) 起报气温同为 8.6 °C，六小时后一次降到 3.5 °C，一次升到 19.3 °C。用四组输入分别训练随机森林，再对照 2 月 15 日[上午十点](../demos/temperature-lab/ablation/?model=noClock&day=15&hour=10)和[晚上十点](../demos/temperature-lab/ablation/?model=noClock&day=15&hour=22)的误差。文末附 Python 复算代码。

## 2026-12-16 · 降水提醒的阈值

[多发 197 次提醒，能少漏报几次降水？](rain-window.html) 对照[4 月 23 日](../demos/rain-window/?threshold=10&date=2024-04-23&hour=12)和[4 月 26 日](../demos/rain-window/?threshold=10&date=2024-04-26&hour=12)两个中午。过去六小时逐时降水完全一样，随后六小时只有一次达到 1 毫米。用 Python 从南京附近的 ERA5 资料里找出 48 次补上的命中和 149 次新增虚警。

## 2026-12-16 · 同一个模型用到江苏 13 处网格

[南京训练的气温模型，换座城市还准吗？](jiangsu-transfer.html) 在[江苏 13 城气温回算](../demos/temperature-lab/jiangsu/?city=xuzhou&day=15&hour=10)里查看 2 月 15 日徐州的预报。对照一小时、一天和 24 天的误差，分清在哪儿报得最准、在哪儿比持续法改善最多。附 Python 复算代码。

## 2026-12-16 · 提前六小时报气温

[提前六小时报气温，LSTM 能赢过持续法吗？](temperature-models.html) 在[模型对比实验](../demos/temperature-lab/models/?day=19&model=lstm&hour=16)里看 2 月 19 日的降温，再对照 24 天的结果。文中算出训练和验证应当在哪里截止，附逐小时预报值和 Python 复算示例。

## 2026-12-16 · 气温预报的两种评分

[同一天的气温预报，为什么 MAE 和 RMSE 选出了不同的赢家？](temperature-baselines.html) 打开[气温预报基线实验](../demos/temperature-lab/?h=6&day=5&hour=15)，用南京附近的 ERA5 再分析气温核对每个整点。附 Python 复算代码与数据来源。

## 2026-12-16 · 重复文件核验

新增[筛选后，哪些文件会被隔离？](duplicate-review-scope.html)。在[六份样例文件](../demos/local-file-manager/#workspace)里改选一份 PDF，核对预览中的两条路径，再试一次撤销。当前共 **51 篇中英双语笔记**。

## 2026-11-15 · 发布后的检查

新增[本地能看，不代表发布后能看](portfolio-release-checks.html)，从截图不同步、资源漏传和线上检查讲起，附公开资源检查示例。笔记集目前共 **50 篇**；以下保留各批次的历史篇数。

## 2026-11-12 · 手机工作台的阅读与操作

新增[手机工作台：第一条记录为什么这么靠下](mobile-workspace-reading.html)，结合禾镜、学院归档与 MeteoFormer 的公开源码，讨论筛选折叠、阅读字号和图表刻度。保留固定提交链接，区分来源记录与建议复查。当前共 **49 篇中英双语笔记**。

## 2026-11-10 · 列表选择与导出范围

新增[列表里勾选了两条，导出时到底是哪两条](list-selection-scope.html)，结合 FieldLens v1.9.2 和学院资料归档的最新源码，记录筛选、分页、跨页勾选与导出范围的处理。文中附固定提交链接，并区分源码观察与建议检查。当前共 **48 篇中英双语笔记**；下方篇数为各批次当时的记录。

## 2026-11-09 · 阅读整理

目录每次展示 12 篇，搜索覆盖全部 47 篇；主题、关键词与展开数量保存在网址中。精简重复标签，将整理依据放在文末资料区，中英标题同步更新。文章含 AI 辅助起草与翻译，技术示例、来源和已执行的检查保留。[本轮记录](../reviews/site-reading-20261109.md)。

## 2026-11-08 · Agent 开发入门

新增[前端开发者的 Agent 入门教程](agent-development-guide.html)与[实现学习笔记](agent-runtime-notes.html)，附[离线示例、运行说明和测试](examples/agent-learning/README.md)。从主语言、异步与接口开始，解释工具调用、可信确认、状态、RAG／MCP 与评估。

示例使用固定脚本模拟决策、三条合成资料和进程内草稿，未接入真实模型。[验证记录](../reviews/agent-learning-20261108.md)。目前共 **47 篇中英双语笔记**；以下各批次篇数保留为当时记录。


## 2026-11-08 · 主页返工与流式回答实验

新增[主页返工记录](portfolio-rework.html)与[流式界面实现笔记](streaming-ui-decisions.html)，附对照图、[可操作演示](../demos/ai-stream/)和[检查记录](../reviews/portfolio-practice-20261108.md)。目前共 **45 篇中英双语笔记**，下方篇数保留为历史记录。

## 2026-11-08 · 前端与 AI 的个人感触

更新[AI 写代码越来越快，前端还怎么往下走](ai-frontend-reflection.html)。从整理个人主页和项目演示说起，记录对 AI 编程的压力、学习打算与项目复盘想法。沿用原文章链接，目前共 **43 篇中英双语笔记**；以下旧篇数为当时记录。

## 2026-11-04 · 目录盘点工程复盘

新增[文件整理心得：先定义统计范围，再看容量数字](inventory-scope-review.html)，结合当天工具修复、合成样例与验证范围；目前共 **40 篇中英双语笔记**。[配套交互案例](../cases/file-inventory/)。以下按批次保留，旧篇数为当时记录。


## 2026-11-03 · 近期项目源码复盘

目前共 **39 篇中英双语笔记**。新增内容连接可检查的源码、设计取舍和建议验证项。

- [事项汇总之后，权限还要逐项检查](work-center-boundaries.html)
- [已读不等于办完：通知与业务状态怎样分开](notification-read-state.html)
- [备份恢复：先看差异，再决定覆盖哪些记录](backup-restore-review.html)

首页新增页内关键词检索、全部主题、分批展开及可分享的筛选地址。无 JavaScript 时仍可阅读全部文章，搜索表单进入完整笔记集。


## 2 November 2026 · 低代码专题 / Low-code series

当前笔记集共 **36 篇**。[在线目录](https://guhang2011.github.io/notebook/) · [低代码专题筛选](https://guhang2011.github.io/notebook/?q=low%20code) · [表单 Demo](../demos/low-code-form/)

- [低代码表单：配置、用户输入和界面状态为什么要分开](low-code-state-layers.html) / Low-code forms: separate configuration, values and interface state
- [低代码字段联动：隐藏、必填和权限不能混为一谈](low-code-rules.html) / Conditional forms: visibility is not permission
- [低代码上线心得：配置也需要版本、迁移与回滚](low-code-release.html) / Publishing low-code configuration: versions, migrations and rollback

第一篇结合现有源码和操作检查；字段联动、配置迁移与发布回滚为扩展设计，未表述为已实现功能。现有表单 10 项核心测试于 2026-11-02 重跑通过。

此前三篇复盘：[AI 辅助代码审阅](ai-code-race-review.html) · [工作流恢复](workflow-recovery-review.html) · [安全导入配置](schema-import-review.html)。

以下按整理批次保留，历史篇数只表示各批次当时的数量。


[Read online / 在线阅读](https://guhang2011.github.io/notebook/)

Thirty bilingual notes connect code observations, small examples, implementation tradeoffs and questions for further study. Collection updated on **2026-10-31**, with AI-assisted drafting and translation. Each article retains its compilation date. They are learning summaries, not a historical lab diary or evidence of new research results.

| Topic | Note | Related work |
| --- | --- | --- |
| Models | [证据感知多模态决策 / Evidence-aware multimodal decisions](https://guhang2011.github.io/notebook/multimodal-gates.html) | Reliability Gate Lab and doctoral brief |
| Models | [总标注预算 / Label-budget ledger](https://guhang2011.github.io/notebook/label-budget-ledger.html) | Budget protocol and validation audit |
| Engineering | [模型版本回退 / Model-version rollback](https://guhang2011.github.io/notebook/model-version-rollback.html) | React workflow and release gate |
| Models | [早停、样本对齐与集成 / Model selection](https://guhang2011.github.io/notebook/model-selection.html) | KAPT and model-evaluation demo |
| Models | [提示学习的张量契约 / Prompt contracts](https://guhang2011.github.io/notebook/prompt-contracts.html) | KANO-derived KAPT components |
| Frontend | [可访问的交互 / Accessible interactions](https://guhang2011.github.io/notebook/accessible-interactions.html) | Bilingual portfolio |
| Data | [数据质量与可追溯性 / Data quality](https://guhang2011.github.io/notebook/data-quality.html) | Synthetic CSV audit |
| Engineering | [订单一致性 / Order consistency](https://guhang2011.github.io/notebook/order-idempotency.html) | Silk Road teaching workflow |
| Engineering | [权限边界 / Permission boundaries](https://guhang2011.github.io/notebook/permission-boundaries.html) | Archive and counselor cases |
| Models | [数字人技术路线 / Digital human pipelines](https://guhang2011.github.io/notebook/digital-human.html) | Portrait motion transfer and audio-driven lip sync |
| Models | [文生图原理与操作 / Text-to-image](https://guhang2011.github.io/notebook/text-to-image.html) | Latent diffusion and SDXL inference |
| Engineering | [生成式项目复现 / Generative workflow](https://guhang2011.github.io/notebook/generative-workflow.html) | Model, prompt, runtime and review manifest |
| Models | [RAG 学习：把检索质量与回答质量分开检查 / RAG evaluation: separate retrieval from answer quality](rag-evaluation.html) | Runnable teaching example |
| Frontend | [前端异步请求：防抖之外，还要处理响应竞态 / Async interfaces: stale responses beyond debouncing](async-interfaces.html) | Runnable teaching example |
| Data | [SQL 窗口分析：累计值、上一期与并列排名 / SQL windows: running totals, prior values and ties](sql-windows.html) | Runnable teaching example |

Each article states its evidence basis and links to source files. Teaching examples and proposed checks are distinguished from existing implementation and historical reports. Attribution to upstream projects remains intact.

## Read and maintain

- Read in English or Chinese; language preference is shared with the portfolio.
- Search titles, summaries and tags in either language, then filter by topic. The query can be shared in the URL, e.g. `?topic=models&q=validation`.
- Article directories, source links and code remain readable without JavaScript. Browser enhancement adds copying, active directory entries and filtering.
- Use the article's print button and choose “Save as PDF” in your browser.
- Content lives in `content/*.json`; the renderer escapes text and produces committed static HTML. No build is required to serve the site.

After editing source content, regenerate from the repository root:

```sh
python notebook/build.py
```

The renderer uses only Python's standard library. Keep both languages aligned, rerun any changed executable example, and review links and the mobile reading layout before publishing.

## Small examples

Run `python notebook/examples/rag_metrics.py` and `python notebook/examples/sql_windows.py` from the repository root. The async controller is an importable ES module: [latest-request.mjs](examples/latest-request.mjs). All three use synthetic inputs; no model weights or private data are included.

Checks executed on **2026-10-20**: three Python checks cover duplicate retrieval IDs, unanswered-query handling, daily aggregation, ties and missing dates; four Node checks cover late responses, stale failures, cleared input, disposal and empty results. Re-run them with:

```sh
python -m unittest discover -s notebook/examples -p "test_*.py"
node --test notebook/examples/latest-request.test.mjs
```

These checks validate the small examples only. They do not evaluate a deployed search service, a language model or large-scale SQL performance.

## 27 October 2026 additions / 本轮新增

学习笔记共 **19** 篇。以下四篇围绕时空建模和工程交付，使用合成教学例子，不补写论文实验结果。

- [TFT 学习：预测发出时，哪些信息真的已知？ / Learning TFT: what was actually known when a forecast was issued?](tft-information-boundary.html)
- [GNN 学习：消息传递之前，先定义风险图 / Learning GNNs: defining a risk graph before passing messages](gnn-risk-graphs.html)
- [时空数据验证：不能只按样本行随机切分 / Panel-data validation: keep the whole forecast horizon on one side of a split](spatiotemporal-validation.html)
- [项目心得：一个研究 Demo，交付时还应该带上什么？ / Project reflection: what should accompany a research demo?](research-demo-handoff.html)

[Python 示例、运行方法与 10 项测试](examples/climate-protocol-README.md) · [历史前端项目案例](../cases/early-frontend/README.md)


## 29 October 2026 · Frontend learning log

[本次学习日志 / Dated learning log](journal.html) · [来源与复跑记录 / Sources and checks](frontend-review-20261029.md)

- [大前端心得：Web 与移动端，哪些代码值得共用？ / Sharing frontend logic across Web and mobile](cross-platform-boundaries.html)
- [请求回来了，但当前页面还是原来的页面吗？ / Who owns an asynchronous response?](request-scope-lifecycle.html)
- [天气功能复盘：定位失败后，如何尊重用户的选择？ / Location fallback and the user’s latest choice](weather-fallback.html)
- [附件上传心得：进度条走完，文件就能用了吗？ / When is an uploaded attachment ready to use?](upload-readiness.html)
- [低代码表单心得：先规定配置，再生成界面 / A low-code form starts with a configuration contract](low-code-contracts.html)
- [演示上线复盘：脚本还没加载完，按钮就能点了 / Keep a demo safe before its scripts are ready](progressive-demo-loading.html)

本轮新增 6 篇，笔记总数为 25。日志日期表示代码阅读与整理日期，不重构此前逐日经历。

To render selected articles and refresh the full index: `python notebook/build.py --only cross-platform-boundaries request-scope-lifecycle weather-fallback upload-readiness low-code-contracts progressive-demo-loading`.


## 29 October 2026 · AI 与前端学习感悟

[AI 写代码越来越快，前端还怎么往下走](ai-frontend-reflection.html) / [AI writes code faster. Where do I go from here as a frontend developer?](ai-frontend-reflection.html)

补充个人观点与下一步学习打算，讨论 AI 辅助开发中的基础知识、任务拆分、代码阅读与结果验证。关联前面的请求竞态、低代码与上传笔记。当前共 26 篇。


## 31 October 2026 · Engineering notes

[本次学习记录 / Latest learning log](engineering-log-20261031.html) · [沭阳之家工程案例 / Engineering case](../cases/shuyang/)

- [目录改名之后：启动脚本、历史链接与 Linux 权限 / After a directory rename: scripts, history and Linux permissions](directory-rename-release.html)
- [移动端接口：HTTP 成功之后，还要判断什么 / Mobile API contracts: what to check after HTTP succeeds](mobile-response-contracts.html)
- [照片上传队列：失败重试与账号切换怎么处理 / Photo upload queues: retries and account changes](photo-queue-ownership.html)
- [发布包校验：通过测试的代码，是否就是交付的文件 / Release integrity: do the delivered files match what was checked?](release-artifact-integrity.html)

新增 4 篇，合计 30 篇。基于公开 v1.2.2 源码与已有发布记录整理，历史业务测试结果不计为本轮复跑结果。
