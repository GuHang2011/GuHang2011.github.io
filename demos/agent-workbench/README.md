# Agent 草稿审批台

[打开演示](https://guhang2011.github.io/demos/agent-workbench/) · [开发手记](../../notebook/agent-draft-receipt.html) · [共享运行代码与测试](../../notebook/examples/agent-learning/README.md)

同一段脚本查找三条合成笔记，申请保存一份阅读草稿。试着拒绝，重新运行，再允许保存。两次最终状态都是 `done`，回执和草稿数却不同。

| 操作 | 状态 | 保存回执 | 草稿数 |
| --- | --- | --- | --- |
| 允许保存 | `done` | `ok: true`，编号为 `draft-1` | 1 |
| 拒绝保存 | `done` | `USER_DENIED` | 0 |
| 模拟过期 | `done` | `APPROVAL_EXPIRED` | 0 |
| 取消运行 | `cancelled` | 无 | 0 |

展开「查看原始回执」，核对 `call-2`。第一条成功回执 `call-1` 来自检索。保存时还要用返回的草稿编号匹配本会话的草稿。重新运行会切换会话并清空草稿，页面只保留最近三次操作的结果摘要。刷新后摘要也会清空。

在等待确认时直接点「重新运行」，上一轮会记为「重跑时取消」，没有保存回执。试着切换中英文，再查看最近三次运行结果，记录的轮次、状态和草稿数保持不变。

演示使用固定脚本和手动时钟，不请求大模型，不写入磁盘。阅读时无需倒计时，点「模拟过期」会让时钟到达截止点，再提交确认。

## 本地检查

在仓库根目录运行 `python -m http.server 8000 --bind 127.0.0.1`，用现代浏览器打开 [localhost 演示](http://localhost:8000/demos/agent-workbench/)。模块需要从 HTTPS 或本地服务加载。键盘可用 Tab 切换焦点，Enter 或空格触发按钮。

进入 `notebook/examples/agent-learning`，用 Node.js 22 或更新版本执行 `node --test agent.test.mjs browser.test.mjs`，检查两种入口的运行逻辑。

## English

[Try the demo](https://guhang2011.github.io/demos/agent-workbench/). Decline, restart and approve. Both runs end with `done`. Inspect the receipt for `call-2` and compare the draft counts. The first successful call only retrieved the notes.

The fixed script runs in memory with three synthetic notes. Simulating expiry advances the clock to the exact deadline. Cancelling leaves no save receipt. Restarting clears the draft, and refreshing also clears the comparison history. No model or external service processes the draft.

Restarting while a decision is pending marks that run as “Cancelled on restart.” The latest three outcomes keep their run numbers, status and draft counts when the language changes.
