# dsh-freehand

[English](README.md) | **简体中文**

为单个 DeepSeek Harness 会话提供 FreeHand 风格的极简智能体模式。开启后，该会话只发送
一段约 170 词的系统提示词、只看到 `bash` 一个工具、不再注入 `AGENTS.md`，并在每轮对话里
追加一行 `[harness]` 读数（上下文、token、成本、耗时）。`/freehand` 负责开关，
「设置 → FreeHand」负责配置。

## 来源与致谢

本包是针对 DSH 的独立改编，不是微软 FreeHand 的移植。

- **原始 harness** — [microsoft/FreeHand](https://github.com/microsoft/FreeHand)：
  单个 `bash` 工具、约 200 词的运行说明、由模型自己编辑的 transcript、每轮读取的读数表；
  以 `freehand-ai` 发布在 PyPI，支持 macOS 与 Linux。
- **论文** — 《Freehand: The Bitter Lesson Comes to Agent Harnesses》
  （[arXiv:2612.02442](https://arxiv.org/abs/2612.02442)，Microsoft Research 与多所高校，
  2026 年 12 月）。核心论点：harness 在看到任务之前就固定的决定——提示词脚手架、工具集、
  压缩阈值——帮助弱模型、却拖住前沿模型。论文报告在 11 个设置上相对各模型的一方 harness
  平均 +5.1 分、成本低 45%，但在较低档模型上会退步。
- **本包复用** — 提示词的立场与措辞（改编自 `src/freehand/prompt.md`）、单一 `bash` 工具、
  每轮读数行。
- **DSH 无法复用** — DSH 没有改写持久历史的公开 API，模型不能编辑自己的 transcript；
  自动压缩是部署级配置；权限仍由 DSH 管理。提示词如实说明这些限制，不做做不到的承诺。
- **署名** — FreeHand 是微软的项目；本包与微软无隶属或背书关系。未复制 FreeHand 源码，
  仅改编了提示词措辞，并标注了上述差异。

## 功能

- `/freehand [on|off|status]` 开启、关闭或查看当前会话的模式；不带参数时切换。
- 仅对该会话替换系统提示词（通过 `system-prompt/assemble` 瀑布）。
- 用作用域工具限制把可见工具收窄到唯一的 `bash`；PTC 等没有 `bash` 的路由会跳过收窄而不是让回合失败。
- 从进入模型的步骤里丢弃 `AGENTS.md` 等 `agent-instructions` 消息。
- 每轮开始时追加一行 `[harness] turn N | context X / W tokens | total in … (cached …)
  out … | $… | … min elapsed`，相同数字同时显示在输入框上方的读数条。
- 模式写入会话日志，恢复与 fork 都会还原。
- 所有数字都能在「设置 → FreeHand」里修改。

行为细节与确切限制见 [docs/DETAIL.zh.md](docs/DETAIL.zh.md)。

## 安装

在本仓库检出目录中：

```sh
dsh plugin --profile web add link:./packages/freehand
```

然后在插件页开启 `dsh-freehand` 并刷新页面，配置页在「设置 → FreeHand」。

## 配置

| 键 | 默认值 | 需要设置？ | 含义 |
| --- | --- | --- | --- |
| `prompt` | 内置提示词 | 仅进阶 | 模式发送的系统提示词。编辑框默认填入内置文本；清空则回退到内置提示词。 |
| `showMeter` | `true` | 可选 | 在输入框上方显示上下文/token/成本/耗时读数条。 |
| `meterNote` | `true` | 可选 | 每轮向模型可见的对话追加一行 `[harness]` 读数。 |
| `meterStyle` | `'compact'` | 可选 | `compact` 为单行；`wide` 在下方多一条上下文占比进度条。 |
| `dropAgentInstructions` | `true` | 可选 | 不把 `AGENTS.md` 消息送进模型步骤。 |
| `priceInput` | `0` | 要显示成本就需要 | 每百万未缓存输入 token 的单价；三项全为 0 时隐藏成本。 |
| `priceCached` | `0` | 要显示成本就需要 | 每百万缓存输入 token 的单价。 |
| `priceOutput` | `0` | 要显示成本就需要 | 每百万输出 token 的单价。 |
| `currency` | `'USD'` | 配置价格时 | `USD` 或 `CNY`，读数分别显示 `$` 或 `¥`。 |
| `maxCostUsd` | `0` | 可选 | 累计成本超过该值后给出提示，0 表示不限；读数条转为警示色，`[harness]` 行出现 `! over budget`。 |
| `maxTurns` | `0` | 可选 | 会话达到该轮数后给出提示，0 表示不限；读数显示 `第 N/上限 轮`。 |
| `contextWindowOverride` | `0` | 路由未声明窗口时 | 读数计算占用率使用的窗口；0 表示用路由声明的值。 |

工具集合不可配置：模式始终只保留 `bash`。模式本身的开关是会话操作（`/freehand`），不是设置项。
预算只在读数条与 `[harness]` 行里**提示**、不硬中断：在 DSH 里中断会让用户的消息无声消失，
所以做法是提醒模型收尾。四个费用字段收在页面上默认折叠的「模型费用」分组里，
分组标题右侧显示当前价格（未设置时显示「未设置」）。

字段均为 volatile：保存后下一轮生效，无需重载该行。也可在 profile 的
`cordis.patch.yml` 中直接填写。

## 权限

Host 半边注册一个会话投影、一个 `/freehand` 命令、一个 agent 作用域提示词瀑布、一个
agent 作用域 pre-step 监听、一个作用域工具限制，并只读地使用可选的 `tokenMeter` 服务。
它不执行命令、不读文件、不自行调用模型。Browser 半边注册输入框读数条与「设置 → FreeHand」页面。

## 限制

- 自带完整提示词段（complete）的 preset（如 `minimal`）会保留自己的提示词，瀑布无法替换；
  模式其余部分仍然生效。
- PTC preset 的传输工具是 `run_code`，无法被工具限制收窄，因此那里不会只剩一个工具。
- `/freehand on` 之前已进入历史的 `AGENTS.md` 内容无法移除，丢弃只影响此后进入的步骤。
- 自动压缩是部署级配置（`dsh-compaction-basic`），无法按会话关闭；提示词据实说明，而不
  假装模型能编辑自己的上下文。
- 成本是用户填写的估算，不是账单。
- 子代理是独立会话，不受影响。
- 重载插件不会为已存在的 live agent 重新装配模式；在这些会话里再执行一次 `/freehand on`。
