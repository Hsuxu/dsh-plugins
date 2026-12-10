# dsh-freehand：FreeHand 极简模式插件

## Background / Context

FreeHand（[microsoft/FreeHand](https://github.com/microsoft/FreeHand)，论文
[arXiv:2612.02442](https://arxiv.org/abs/2612.02442)）主张 harness 尽量少替模型做决定：
约 200 词运行说明、单个 `bash` 工具、模型自管上下文、每轮读数表。本仓库需要一个适配 DSH
的等价物：可通过 `/` 命令按会话开关，并提供后台配置。

DSH 0.2.2-rc.5 的关键约束（已核实源码）：

- 已开始回合的会话不能切换 agent preset（`agentPresets.select` 抛
  `agent-preset/locked`），所以不能实现为 preset 切换。
- `complete: true` 的提示词段与自带 complete 段的 preset（`minimal`）冲突会抛错；
  因此用 `system-prompt/assemble` waterfall 替换 section，冲突时静默降级。
- `AGENTS.md` 是 `source.kind === 'agent-instructions'` 的 user 消息，需要
  `agent/pre-step` 过滤，且只影响此后进入的步骤。
- `tools.restrict({ allow })` 只能命名实际继承的工具；PTC 的 `run_code` 不可限制。
- 没有计价服务，成本必须由用户配置的单价表计算；自动压缩是部署级配置，无法按会话关闭。

## Goals / Approach

新增 `packages/freehand`（包名 `dsh-freehand`）：

- `lib/index.js`：Config（volatile 字段）、`freehand` 投影、`/freehand [on|off|status]`、
  agent 作用域的提示词瀑布 / 工具限制 / pre-step（丢弃 AGENTS.md + 每轮读数行）、
  `agent/created` 恢复装配。
- `lib/session-fold.js`：`freehand/mode` 事件与 token/耗时折叠，wire 视图供客户端读取。
- `lib/prompt.js`：内置提示词（改写自 FreeHand prompt.md，去掉 DSH 做不到的
  transcript 自编辑段）；`lib/meter.js`：`[harness]` 行格式化与成本计算；
  `lib/options.js`：配置归一化。
- `lib/client.js`：`conversation.input.dock` 读数条 + `plugins.row.config` 配置页，
  使用 `ui.SettingsFormModel`（仓库内 cli-bridge 已验证的写法）。
- locale/docs/README/icon/preview，根 README 两处插件表。

## Verification

- `pnpm --filter dsh-freehand test`：50 个单测通过。除纯模块外，`test/host.test.mjs` 用
  手工 Cordis 上下文（`test/loader.mjs` 把 schemastery / dsh-llm 映射为 stub）驱动真实
  `lib/index.js`，覆盖：投影与命令注册、`/freehand on|off|status`、提示词瀑布替换、
  `tools.restrict`、AGENTS.md 丢弃、每轮读数行（同一轮不重复）、回合进行中排队提交、
  `agent/created` 恢复、PTC 式无 `bash` 路由降级、配置覆盖。
- `pnpm check` 与包内 `node --check` 全绿。
- 集成：已安装到运行中的 `desktop` profile（`link:`），Host Config 投影可见，
  客户端槽 `conversation.input.dock` 出现 `freehand-meter`、
  `plugins.row.config` 出现 `dsh-freehand#freehand`（说明 Host 行的 settings namespace
  正被服务，`apply` 已运行）。
- 待人工确认：在 Web 界面新建会话、首轮前执行 `/freehand on`，检查该会话日志中
  `system/message` 为内置提示词、`request/header` 的工具仅 `bash`、出现 `[harness]` 行；
  再执行 `/freehand off` 与重启恢复。上述行为已由 host 单测按相同 API 契约覆盖。

## TODO

- [x] 建分支 `feat/dsh-freehand`、`pnpm new freehand`。
- [x] 纯模块与单测（options/prompt/meter/session-fold）。
- [x] Host 半边（Config、投影、模式装配、命令、恢复）+ 手工 Cordis 上下文集成测试。
- [x] Browser 半边（读数条、配置页、字典）与客户端单测。
- [x] locale、README×2、DETAIL×2、icon、preview、根 README 表格。
- [x] 安装到 desktop profile 并通过 Inspect 确认 Host 行与两个客户端槽均已激活。
- [ ] 人工在 Web 会话里跑一轮，核对日志中的提示词、工具列表与 `[harness]` 行。
