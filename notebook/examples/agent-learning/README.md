# Agent 入门练习 · 从检索笔记到保存草稿

打开[在线演示](https://guhang2011.github.io/demos/agent-workbench/)，先拒绝保存，再重新运行并同意保存。两轮都显示 `done`，但只有第二轮有一份草稿。[这篇手记](https://guhang2011.github.io/notebook/agent-draft-receipt.html)讲了怎样从工具回执里看出差别。

网页与命令行共用同一套会话代码。固定脚本从三条合成笔记里检索资料，提议写入一份阅读草稿。这个过程不调用大模型或外部接口，无需 API Key。`save_draft` 只写入当前会话的内存，刷新网页或退出进程就会清空。

[Agent 入门教程](https://guhang2011.github.io/notebook/agent-development-guide.html) · [实现笔记](https://guhang2011.github.io/notebook/agent-runtime-notes.html)

## 运行

使用 Node.js 22 或以上版本，实际验证版本为 **25.2.1**。将本目录的六个 `.mjs` 文件放在同一目录，不必安装依赖。只运行命令行示例时，下载 `agent.mjs`、`session.mjs` 和 `run.mjs` 即可。

```sh
node run.mjs --preview
node run.mjs --interactive
node run.mjs --deny
node --test agent.test.mjs browser.test.mjs
```

每次运行都会新建会话。默认模式 `--preview` 在写入前退出。试用 `--interactive` 时，读完提案后输入 `yes` 确认，也可按 Ctrl+C 取消。`--deny` 直接演示拒绝。

| 模式 | 应看到的状态 | 草稿数量 |
| --- | --- | --- |
| preview | `awaiting_approval`，显示待确认提案 | 0 |
| interactive，输入 yes | `done`，工具返回 `storage: memory-only` | 1 |
| interactive，输入其他内容 / deny | `done`，工具返回 `USER_DENIED` | 0 |

## 在浏览器里核对回执

在支持 `AbortSignal.any` 的现代浏览器里用 HTTPS 或 localhost 加载本站。下面的代码可直接粘贴到在线演示页的开发者控制台，它会新开一个独立的演示会话。把 `true` 改为 `false` 即可比较拒绝的结果。

```js
const { AgentSession, scriptedModel } = await import('/notebook/examples/agent-learning/browser.mjs');
const session = new AgentSession({ model: scriptedModel });
const { pending } = await session.run();
session.decide(pending.id, true);
const state = await session.run();
const receipt = state.events.find(e =>
  e.type === 'tool_result' && e.callId === pending.callId
);
console.log(state.status, receipt?.result, state.drafts);
```

`pending.id` 用于确认本次提案，`pending.callId` 用于在本轮会话中找到保存操作的回执。第一条成功回执来自检索，不能用它判断草稿是否保存。保存成功时，回执的 `result.data.id` 能在 `drafts` 中找到。

## 文件与职责

| 文件 | 责任 |
| --- | --- |
| `session.mjs` | 共享工具声明、参数检查、会话状态、轮次限制、超时、取消、确认和固定脚本 |
| `agent.mjs` | Node.js 入口，沿用内容摘要作为草稿编号 |
| `browser.mjs` | 浏览器入口，按会话内的保存顺序分配草稿编号 |
| `run.mjs` | 在终端预览具体内容，接收用户确认，输出结果 |
| `agent.test.mjs` | 18 项原有测试，覆盖正常流程与失败情况 |
| `browser.test.mjs` | 5 项在 Node.js 中运行的浏览器适配器测试，覆盖保存、拒绝、过期、取消重跑与重复写入 |

两个入口都导出 `AgentSession`、`scriptedModel` 和 `tools`。脚本只能提出保存请求。宿主代码让用户确认后，调用同步方法 `decide` 得到工具结果，再次执行 `await session.run()` 让脚本读到回执。

## 关键约定

- 每轮最多一个工具调用，默认最多六轮，恢复确认不会重置轮次数。
- 每次模型调用有三秒本地超时。这是教学参数，需要按真实服务的延迟重新设计。
- `save_draft` 只能引用本会话已检索过的资料编号。来源是否相关、答案是否准确，还需单独评估。
- 手写参数检查只覆盖这两个工具。
- 预览返回深拷贝，宿主按保存的参数快照执行。确认的默认有效期为一分钟，同一确认只能消费一次。
- Node.js 按参数的内容摘要去重，浏览器直接比较参数序列化后的 JSON。两者只在当前会话内去重，示例中参数的字段顺序固定。
- `AbortSignal` 与等待竞争用于拒收迟到结果，不能强制终止忽略信号的远端服务或撤销已经发生的写入。
- 模型异常统一转换为有限的几种错误代码。真实系统还需在服务端存放经过脱敏的详细诊断。

## 接真实服务之前

本例使用自定义消息格式。将 `scriptedModel` 换成服务端适配器时，需按照供应商接口映射消息、工具声明和调用编号，并处理结构化输出、拒答、截断、限流、取消和多工具返回。

服务端需要验证登录身份、会话归属和操作权限，防范跨站请求伪造与重复提交。仅凭随机确认编号无法授权。网络工具也要设置超时、访问范围和返回长度限制。接数据库后，再做事务、唯一操作编号、故障恢复与日志脱敏。

本例只验证宿主逻辑。没有测量真实模型成功率、费用、检索效果或提示注入防御能力。[原版验证记录](https://guhang2011.github.io/reviews/agent-learning-20261108.md)列出了 18 项初始测试的范围。

## 建议的下一次练习

1. 给搜索增加一个明确选定的公开笔记目录，保留文件和段落来源。
2. 为没有结果、资料重复和权限不足补测试。
3. 接一个真实模型适配器，用固定任务集记录失败轨迹。
4. 尝试在同一会话里连续保存两份不同的草稿，按调用编号分别核对回执。

## English

In the [browser demo](https://guhang2011.github.io/demos/agent-workbench/), deny the first write, restart, then approve the second. Both runs end with `done`. Only the second one has a saved draft. Check the `tool_result` for the pending write's `callId` and compare its draft ID with `drafts`. The first successful result belongs to the search.

The CLI and browser share a scripted session with three synthetic notes. It uses no external service, LLM or API key. Drafts disappear on reload or process exit. Download all six `.mjs` files together and run the commands above with Node.js 22+ (tested on 25.2.1). For the browser example use HTTPS or localhost. Interactive CLI approval requires `yes`.

The 18 original tests cover validation, confirmation snapshots, expiry, replay rejection, deduplication, turn budgets, concurrent runs, timeouts and late output. Five additional tests run the browser adapter in Node.js and check the write receipts, cancellation across sessions and duplicate draft IDs. A production adapter needs authenticated, session-bound approval, persistent operation IDs, recovery and separate task evaluation.
