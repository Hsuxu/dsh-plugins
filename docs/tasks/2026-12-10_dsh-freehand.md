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
- `lib/client.js`：`conversation.input.dock` 读数条 + `settings.section`（含
  `settings.section.icon`）配置页，使用 `ui.SettingsFormModel`（仓库内 cli-bridge 已验证的写法）。
- locale/docs/README/icon/preview，根 README 两处插件表。

## 第二轮变更（设置页 + 参数收敛）

- 配置入口从 `plugins.row.config` 移到 Settings 的独立分区：注册
  `settings.section`（id/order 50）与 `settings.section.icon`（同 id），二者放在同一个
  `ctx.configForms.whileServed(['freehand'])` 守卫里，Host 不再服务该命名空间时一起撤下。
- 移除 `allowedTools`：Host `Config` 删除该键，`lib/index.js` 用常量 `TOOL = 'bash'`，
  `normalizeOptions` 同步删除对应字段；工具集合不再可配置（首次发布，无旧配置残留）。
- 设置页固定 8 项：提示词、三个开关、三个价格与货币；页面自带标题与说明。
- 提示词字段的 schema 默认值改为内置提示词本身（`z.string().default(FREEHAND_PROMPT)`），
  这样设置页的编辑框打开就是模式实际发送的文本，而不是空框加占位符；清空仍回退到内置。
- 文档同步：README/README.zh 的参数表加「是否需要设置」列并删去 `allowedTools`，
  DETAIL/DETAIL.zh 增加「配置」小节。

## 第三轮变更（对齐 FreeHand 官方 config 的 4 项）

对照官方 `docs/config.md`，只搬属于本模式、且 DSH 能做的 4 项（模型/重试/压缩/主题/钩子等
都属于 DSH 自身设置，不重复造）：

- `meterStyle`：`compact`（单行）/ `wide`（多一条上下文占比进度条），对应官方 `context_bar`。
- `contextWindowOverride`：路由未声明窗口时的读数窗口，对应官方 `context_window`。
- `maxCostUsd` / `maxTurns`：软预算护栏，对应官方 `max_cost_usd` / `max_turns`。超限时读数条
  转警示色、`[harness]` 行追加 `! over budget` / `! turn limit reached`，不硬中断（DSH 里
  reject 步骤会让用户消息无声消失）。
- 合计 12 个配置字段；README/DETAIL 两份文档与测试同步。
- 费用相关字段（三个单价、货币、成本上限）收进默认折叠的「模型费用」分组（原生 `<details>`），
  分组标题右侧显示当前价格或「未设置」；分组不持有表单状态，不会与展开/收起冲突。
- 数值字段改为普通受控 `<input>`（单价、成本上限、轮数上限、上下文窗口），展开后可直接输入，
  每次按键经 `form.actions().edit(name, text)` 进入共享表单模型；不再依赖
  `ui.SettingsValueField` 的只读/徽章表现。

## Verification

- `pnpm --filter dsh-freehand test`：50 个单测通过。除纯模块外，`test/host.test.mjs` 用
  手工 Cordis 上下文（`test/loader.mjs` 把 schemastery / dsh-llm 映射为 stub）驱动真实
  `lib/index.js`，覆盖：投影与命令注册、`/freehand on|off|status`、提示词瀑布替换、
  `tools.restrict` 恒为 `bash`、AGENTS.md 丢弃、每轮读数行（同一轮不重复）、回合进行中
  排队提交、`agent/created` 恢复、PTC 式无 `bash` 路由降级、配置覆盖。
- `pnpm check` 与包内 `node --check` 全绿。
- 集成（两次均在运行中的 `desktop` profile 上复查）：
  - Host Config 投影先出现 9 个字段，移除 `allowedTools` 后只剩 8 个字段（HMR 已重载）。
  - 客户端槽：`conversation.input.dock` 有 `freehand-meter`；
    `settings.section` 与 `settings.section.icon` 都有 `freehand`（order 50，active）；
    `plugins.row.config` 不再有 `dsh-freehand#freehand`。
  - 第三轮：重载该行后 Host Config 投影含 12 个字段（新增 `meterStyle` / `maxCostUsd` /
    `maxTurns` / `contextWindowOverride`），`settings.section` 仍为 active。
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
- [x] 设置页分区与图标、移除 `allowedTools`（含测试与文档），Inspect 复查通过。
- [ ] 人工在 Web 会话里跑一轮，核对日志中的提示词、工具列表与 `[harness]` 行。
