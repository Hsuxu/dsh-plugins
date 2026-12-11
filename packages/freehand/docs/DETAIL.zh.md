# FreeHand 模式

![输入框上方的 FreeHand 读数条](preview.svg)

FreeHand 模式是插件自有的按会话状态，而不是 agent preset：DSH 不允许切换已经开始过的
会话的 preset，因此 `/freehand` 在那个 agent 的作用域上下文上装配模式，并把它写入会话日志。

## 开启后发生什么

| 层面 | 之前 | FreeHand 模式 |
| --- | --- | --- |
| 系统提示词 | 部署注册的所有段（身份、人格、工具说明、技能、plan 策略…） | 只保留一段 `freehand:prompt`，内置或配置。运行时上下文（工作目录、平台、日期）保留。 |
| 工具 | preset 与部署暴露的全部工具 | 只剩 `bash`。没有 `bash` 的路由（PTC 的 `run_code`）保持自己的工具集合。 |
| `AGENTS.md` | 一条持久的 `agent-instructions` 用户消息 | 从进入模型的步骤中丢弃。 |
| 读数 | 无 | 每轮一条 `[harness]` 用户消息，以及输入框上方的读数条。 |

读数条与模型行读取同一组数字：token 来自投影折叠，占用率来自
`ctx.tokenMeter.contextPressure()`，成本来自配置的价格表。

## 状态

`freehand/mode` 是仅写日志的会话事件，由 `freehand` 投影折叠
（`lib/session-fold.js`）。因此恢复与 fork 都会还原模式，浏览器用
`useProjection('freehand')` 读取。回合进行中做出的切换会等下一个被接受的步骤再写入，
与 plan 模式对自有状态的约定一致。

## 提示词

内置提示词改写自 FreeHand 的 `src/freehand/prompt.md`，保留「其余都交给模型」、单一
`bash` 工具与每轮读数。FreeHand 还允许模型编辑 `transcript.json`；DSH 没有改写持久历史的
公开 API，因此该段替换为事实：DSH 可能自行压缩较早的历史，必须留存的内容应写进文件。
提示词不会要求插件无法提供的能力。

## 配置

所有设置都在**设置 → FreeHand**：一个独立分区，通过 `settings.section` 与
`settings.section.icon` 贡献导航项与页面。两个注册都在
`ctx.configForms.whileServed(['freehand'])` 等 Host 提供该命名空间后才会出现在界面上，
命名空间消失时一起撤下。页面通过共享的 `SettingsFormModel` 编辑该行的 `Config`，
保存写回命名空间，volatile 字段下一轮生效。

工具集合刻意不提供配置：这个模式的定义就是只有一个 shell 工具。价格由用户填写，
因为 DSH 本身没有计价服务。

提示词字段的 schema 默认值就是内置提示词本身，因此编辑框打开时显示的就是模式实际发送的
文本，而不是空框加占位符；修改并保存即整段替换，清空则回退到内置提示词。

页面还提供读数条形态（`compact` 单行 / `wide` 多一条占比进度条）、供未声明容量的路由使用的
上下文窗口覆盖值，以及两个软预算 `maxCostUsd` 与 `maxTurns`。超过任一预算时读数条转为警示色，
并在给模型看的 `[harness]` 行末尾追加 `! over budget` 或 `! turn limit reached`。
预算只提示、不硬中断：在 DSH 里拒绝一个步骤会让用户的消息无声消失，所以改为提醒模型收尾。

价格三项、货币与成本上限收进默认折叠的「模型费用」分组，用原生 `<details>` 实现：
分组不参与表单状态，重渲染不会与用户的展开/收起打架，标题右侧显示当前价格或「未设置」。

## 权限

- `sessionProjections` — 注册 `freehand` 投影（必需）。
- `agents` — 读取回合边界，并在 `agent/created` 时重新装配模式。
- `systemPrompt`、`tools` — 作用域提示词瀑布与工具限制。
- `tokenMeter` — 可选读取上下文占用；折叠结果提供兜底。
- `commands` — 注册 `/freehand`。

不访问文件系统、进程或模型。

## 限制

- 自带 complete 提示词段的 preset（`minimal`）会覆盖瀑布结果；模式的其他效果仍生效。
- PTC 的传输工具 `run_code` 无法被限制，因此那里工具集合不会收窄。
- 已进入历史的 `AGENTS.md` 内容无法移除。
- 自动压缩保持部署设置，无法按会话关闭；提示词据实说明而不是假装可以。
- 成本使用用户填写的价格表；DSH 本身没有计价服务。
- 重载插件或其行不会为已存在的 live agent 重新装配。

## 卸载

移除 bundle（`dsh plugin --profile web remove dsh-freehand`）或关闭该行。会话中保留
`freehand/mode` 事件；插件不在时它们只是被忽略，新回合不再进入该模式。
