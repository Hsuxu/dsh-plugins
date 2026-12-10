/**
 * Browser half of `dsh-freehand`.
 *
 * Two registrations:
 * - `conversation.input.dock` renders the FreeHand meter strip above the
 *   composer while the mode is active: context occupancy, tokens, cost, and
 *   elapsed time, the same numbers the model reads in its `[harness]` line.
 * - `plugins.row.config` renders the row's configuration page, so the prompt,
 *   allowed tools, meter switches, and price table are editable under Plugins
 *   and apply to the next turn without reloading the row.
 *
 * This artifact is a classic script: it registers a lazy factory and runs every
 * side effect inside `apply`, with `ctx.effect` owning cleanup.
 */

window.__ModuleLoader__.load({
  id: 'dsh-freehand',
  factory: (require) => {
    const React = require('react')
    const ui = require('@deepseek-ai/dsh-client-ui-primitives')
    const h = React.createElement

    /** Client locale namespace. */
    const NS = 'dsh-freehand'
    /** Host projection key, from `lib/session-fold.js`. */
    const PROJECTION_KEY = 'freehand'
    /** Host Config row id, which is also the config-forms namespace. */
    const CONFIG_NAMESPACE = 'freehand'

    const DICT = {
      zh: {
        'meter.label': 'FreeHand',
        'meter.context': '上下文',
        'meter.turn': '第 {turn} 轮',
        'meter.turnOf': '第 {turn}/{max} 轮',
        'meter.warnBudget': '超出预算 {cost}',
        'meter.warnTurns': '已达轮数上限',
        'meter.in': '入',
        'meter.out': '出',
        'meter.cached': '缓存',
        'meter.elapsed': '{minutes} 分钟',
        'meter.title': 'FreeHand 模式的读数：上下文、token、成本与耗时',
        'pageTitle': 'FreeHand',
        'pageDesc': '以 FreeHand 极简模式运行会话：单个 bash 工具、极简提示词、每轮读数。开关方式是会话里的 /freehand。',
        'prompt': '系统提示词',
        'promptHint': '默认已填入内置的约 170 词提示词；直接修改并保存即整段替换，清空则回到内置。',
        'promptPlaceholder': '留空使用内置提示词',
        'showMeter': '显示读数条',
        'showMeterHint': '在输入框上方显示上下文、token、成本与耗时。',
        'meterNote': '模型可见读数行',
        'meterNoteHint': '每轮向对话追加一行 [harness] 读数。',
        'dropAgentInstructions': '丢弃 AGENTS.md',
        'dropAgentInstructionsHint': '不把 agent-instructions 消息送进模型。此开关只影响此后进入的步骤。',
        'meterStyle': '读数条样式',
        'meterStyleHint': '紧凑一行，或在下方额外显示一条上下文占比进度条。',
        'compact': '紧凑',
        'wide': '宽条',
        'costGroup': '模型费用',
        'costGroupHint': '按百万 token 的单价估算成本；三项全为 0 时读数条不显示费用。这里也可以设置会话成本上限。',
        'costUnset': '未设置（不显示费用）',
        'priceInput': '输入单价',
        'priceInputHint': '每百万未缓存输入 token 的价格；全为 0 时隐藏成本。',
        'priceCached': '缓存单价',
        'priceCachedHint': '每百万缓存输入 token 的价格。',
        'priceOutput': '输出单价',
        'priceOutputHint': '每百万输出 token 的价格。',
        'currency': '货币',
        'currencyHint': '成本读数使用的货币符号。',
        'maxCostUsd': '成本上限',
        'maxCostUsdHint': '累计成本超过该值后，读数条与 [harness] 行给出提示；0 表示不限。',
        'maxTurns': '轮数上限',
        'maxTurnsHint': '会话达到该轮数后，读数条与 [harness] 行给出提示；0 表示不限。',
        'contextWindowOverride': '上下文窗口',
        'contextWindowOverrideHint': '模型未声明窗口时读数使用的值；0 表示使用路由声明的窗口。',
        'priceCached': '缓存单价',
        'priceCachedHint': '每百万缓存输入 token 的价格。',
        'priceOutput': '输出单价',
        'priceOutputHint': '每百万输出 token 的价格。',
        'currency': '货币',
        'currencyHint': '成本读数使用的货币符号。',
        'save': '保存',
        'saving': '保存中…',
        'discard': '放弃',
        'unavailable': '当前不可用',
        'readOnly': '该配置由更高层提供，无法在此修改。',
        'saveFailed': '保存失败',
        'on': '开',
        'off': '关',
      },
      en: {
        'meter.label': 'FreeHand',
        'meter.context': 'context',
        'meter.turn': 'turn {turn}',
        'meter.turnOf': 'turn {turn}/{max}',
        'meter.warnBudget': 'over budget {cost}',
        'meter.warnTurns': 'turn limit reached',
        'meter.in': 'in',
        'meter.out': 'out',
        'meter.cached': 'cached',
        'meter.elapsed': '{minutes} min',
        'meter.title': 'FreeHand meter: context, tokens, cost, and elapsed time',
        'pageTitle': 'FreeHand',
        'pageDesc': 'Run a session in FreeHand minimal mode: one bash tool, a minimal prompt, and a per-turn meter. Toggle it per session with /freehand.',
        'prompt': 'System prompt',
        'promptHint': 'The built-in ~170-word prompt is filled in; edit and save to replace it whole, or clear it to fall back to the built-in.',
        'promptPlaceholder': 'Blank uses the built-in prompt',
        'showMeter': 'Show the meter',
        'showMeterHint': 'Show context, tokens, cost, and elapsed time above the composer.',
        'meterNote': 'Model-visible meter line',
        'meterNoteHint': 'Append one [harness] meter line to the conversation each turn.',
        'dropAgentInstructions': 'Drop AGENTS.md',
        'dropAgentInstructionsHint': 'Keep agent-instruction messages out of model steps. Applies only to steps entering from now on.',
        'meterStyle': 'Meter style',
        'meterStyleHint': 'One compact line, or a line plus a context-occupancy bar below it.',
        'compact': 'Compact',
        'wide': 'Wide',
        'costGroup': 'Model cost',
        'costGroupHint': 'Prices per million tokens; with all three at zero the meter hides cost. The Session cost budget also lives here.',
        'costUnset': 'Not set (cost hidden)',
        'priceInput': 'Input price',
        'priceInputHint': 'Price per million uncached input tokens; all zeros hide cost.',
        'priceCached': 'Cached price',
        'priceCachedHint': 'Price per million cached input tokens.',
        'priceOutput': 'Output price',
        'priceOutputHint': 'Price per million output tokens.',
        'maxCostUsd': 'Cost budget',
        'maxCostUsdHint': 'The meter and the [harness] line warn once cumulative cost passes this value; 0 disables.',
        'maxTurns': 'Turn budget',
        'maxTurnsHint': 'The meter and the [harness] line warn once the Session reaches this many turns; 0 disables.',
        'contextWindowOverride': 'Context window',
        'contextWindowOverrideHint': 'Window the meter uses when the routed model does not declare one; 0 uses the routed value.',
        'currency': 'Currency',
        'currencyHint': 'Currency symbol the cost reading uses.',
        'save': 'Save',
        'saving': 'Saving…',
        'discard': 'Discard',
        'unavailable': 'Unavailable',
        'readOnly': 'A higher layer supplies this value; it cannot be edited here.',
        'saveFailed': 'Save failed',
        'on': 'On',
        'off': 'Off',
      },
    }

    const STYLES = [
      '.freehand-page{display:flex;flex-direction:column;gap:12px;max-width:var(--dsh-settings-content-max-width,720px)}',
      '.freehand-page-title{margin:0;font-size:16px;font-weight:600;line-height:1.5;color:var(--dsw-alias-label-primary)}',
      '.freehand-page-desc{margin:0;font-size:12px;line-height:1.6;color:var(--dsw-alias-label-tertiary)}',
      '.freehand-dock{box-sizing:border-box;width:100%;max-width:calc(var(--dsh-composer-card-max-width) - 4 * var(--dsh-composer-dock-inset));margin:0 auto 6px;display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;padding:0 4px;font-size:11px;line-height:16px;color:var(--dsw-alias-label-tertiary)}',
      '.freehand-dock-head{display:flex;align-items:center;gap:8px;flex:1 1 auto;min-width:0}',
      '.freehand-bar{flex:0 0 100%;height:3px;border-radius:999px;background:var(--dsw-alias-interactive-bg-hover-solid);overflow:hidden}',
      '.freehand-bar-fill{height:100%;border-radius:inherit;background:var(--dsw-alias-state-success-primary);transition:width .2s}',
      '.freehand-dock[data-warn=true] .freehand-dock-meta{color:var(--dsw-alias-state-error-primary)}',
      '.freehand-dock[data-warn=true] .freehand-bar-fill{background:var(--dsw-alias-state-error-primary)}',
      '.freehand-dock-badge{flex:none;font-size:10px;font-weight:700;letter-spacing:.04em;padding:1px 5px;border-radius:4px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-interactive-bg-hover-solid)}',
      '.freehand-dock-meta{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-variant-numeric:tabular-nums}',
      '.freehand-dock-meta>span+span::before{content:" · ";color:var(--dsw-alias-label-quaternary,var(--dsw-alias-label-tertiary))}',
      '.freehand-field{display:flex;flex-direction:column;gap:6px;padding:12px 0;border-top:.5px solid var(--dsw-alias-border-l2)}',
      '.freehand-field:first-child{padding-top:0;border-top:none}',
      '.freehand-label{font-size:13px;font-weight:500;line-height:1.5;color:var(--dsw-alias-label-primary)}',
      '.freehand-hint{margin:0;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-tertiary)}',
      '.freehand-textarea{box-sizing:border-box;width:100%;min-height:104px;resize:vertical;padding:8px 10px;border:.5px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-l1,transparent);color:var(--dsw-alias-label-primary);font-family:var(--dsw-font-mono);font-size:12px;line-height:1.6}',
      '.freehand-select{box-sizing:border-box;height:32px;padding:0 8px;border:.5px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-l1,transparent);color:var(--dsw-alias-label-primary);font-size:13px}',
      '.freehand-input{box-sizing:border-box;width:100%;max-width:240px;height:32px;padding:0 8px;border:.5px solid var(--dsw-alias-border-l2);border-radius:8px;background:var(--dsw-alias-bg-l1,transparent);color:var(--dsw-alias-label-primary);font-family:var(--dsw-font-mono);font-size:13px;font-variant-numeric:tabular-nums}',
      '.freehand-input:disabled{opacity:.6}',
      '.freehand-switch{display:flex;align-items:center;gap:8px}',
      '.freehand-switch>.freehand-label{flex:1;min-width:0}',
      '.freehand-group{border-top:.5px solid var(--dsw-alias-border-l2);padding:12px 0}',
      '.freehand-group-head{cursor:pointer;display:flex;align-items:center;gap:8px;list-style:none;font-size:13px;font-weight:500;line-height:1.5;color:var(--dsw-alias-label-primary)}',
      '.freehand-group-head::-webkit-details-marker{display:none}',
      '.freehand-group-head::before{content:"\\25B8";flex:none;font-size:10px;color:var(--dsw-alias-label-tertiary);transition:transform .15s}',
      '.freehand-group[open] .freehand-group-head::before{transform:rotate(90deg)}',
      '.freehand-group-title{flex:none}',
      '.freehand-group-meta{min-width:0;margin-left:auto;font-size:11px;font-weight:400;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums}',
      '.freehand-group-body{margin-top:4px}',
    ].join('\n')

    /** Install the stylesheet once and remove it with the owning effect. */
    function installStyles() {
      if (typeof document === 'undefined') return () => {}
      for (const stale of document.querySelectorAll('style[data-dsh-freehand-style]')) stale.remove()
      const element = document.createElement('style')
      element.setAttribute('data-dsh-freehand-style', '')
      element.textContent = STYLES
      document.head.appendChild(element)
      return () => { element.remove() }
    }

    /**
     * Compact a token count for the strip: 950, 12.1k, 3.4M.
     * @param {number} value Token count.
     * @returns {string} The short form.
     */
    function compactTokens(value) {
      const count = Number.isFinite(value) ? Math.max(0, value) : 0
      if (count < 1000) return String(Math.round(count))
      if (count < 1_000_000) return (count / 1000).toFixed(1) + 'k'
      return (count / 1_000_000).toFixed(1) + 'M'
    }

    /**
     * Price one cumulative usage the same way the Host builds the model line.
     * @param {{ inputTokens: number, cachedTokens: number, outputTokens: number }} usage Cumulative usage.
     * @param {object} config Row Config values.
     * @returns {{ symbol: string, text: string, value: number }|undefined} Rendered cost, absent when unpriced.
     */
    function formatCost(usage, config) {
      const input = Number(config.priceInput) || 0
      const cached = Number(config.priceCached) || 0
      const output = Number(config.priceOutput) || 0
      if (input === 0 && cached === 0 && output === 0) return undefined
      const value = (usage.inputTokens * input + usage.cachedTokens * cached + usage.outputTokens * output) / 1_000_000
      const symbol = config.currency === 'CNY' ? '\u00A5' : '$'
      return { symbol, text: value > 0 && value < 0.01 ? value.toFixed(4) : value.toFixed(2), value }
    }

    /**
     * Read the row Config as the Host currently serves it.
     * @param {object} ctx Client context.
     * @returns {object} Config values, or an empty object when unreadable.
     */
    function readConfig(ctx) {
      try {
        const form = ctx.configForms?.get?.(CONFIG_NAMESPACE)
        const snapshot = form?.state ?? form?.snapshot ?? form?.getSnapshot?.()
        const value = snapshot?.value
        return value !== null && typeof value === 'object' ? value : {}
      } catch {
        return {}
      }
    }

    /** The meter strip above the composer. */
    function FreehandMeter(props) {
      const { t, ctx } = props
      const value = props.useProjection(PROJECTION_KEY)
      const pressure = props.useProjection('contextPressure')
      if (value === undefined || value === null || value.active !== true) return null
      const config = readConfig(ctx)
      if (config.showMeter === false) return null
      const contextTokens = pressure?.projectedTokens ?? pressure?.pressureTokens
        ?? (Number(value.inputTokens) || 0) + (Number(value.outputTokens) || 0)
      const overrideWindow = Number(config.contextWindowOverride) || 0
      const window = overrideWindow > 0 ? overrideWindow : pressure?.contextWindow
      const ratio = Number.isFinite(contextTokens) && Number.isFinite(window) && window > 0
        ? Math.min(1, Math.max(0, contextTokens / window))
        : undefined
      const context = Number.isFinite(contextTokens)
        ? t('meter.context') + ' ' + compactTokens(contextTokens)
          + (ratio === undefined ? '' : '/' + compactTokens(window) + ' (' + Math.round(ratio * 100) + '%)')
        : undefined
      const tokens = t('meter.in') + ' ' + compactTokens(value.inputTokens)
        + ' (' + t('meter.cached') + ' ' + compactTokens(value.cachedTokens) + ') '
        + t('meter.out') + ' ' + compactTokens(value.outputTokens)
      const cost = formatCost(value, config)
      const elapsed = value.startedAt === null
        ? undefined
        : t('meter.elapsed', { minutes: Math.max(0, (Date.now() - value.startedAt) / 60_000).toFixed(1) })
      const maxTurns = Number(config.maxTurns) || 0
      const maxCost = Number(config.maxCostUsd) || 0
      const overTurns = maxTurns > 0 && value.turns >= maxTurns
      const overBudget = maxCost > 0 && cost !== undefined && cost.value > maxCost
      const parts = [
        maxTurns > 0 ? t('meter.turnOf', { turn: value.turns, max: maxTurns }) : t('meter.turn', { turn: value.turns }),
        context,
        tokens,
        cost === undefined ? undefined : cost.symbol + cost.text,
        overBudget ? t('meter.warnBudget', { cost: cost.symbol + cost.text }) : undefined,
        overTurns ? t('meter.warnTurns') : undefined,
        elapsed,
      ]
      const wide = config.meterStyle === 'wide'
      const head = h('div', { className: 'freehand-dock-head' },
        h('span', { className: 'freehand-dock-badge', 'aria-hidden': 'true' }, t('meter.label')),
        h('span', { className: 'freehand-dock-meta' },
          parts.filter(part => part !== undefined).map((part, index) => h('span', { key: index }, part))))
      const children = [head]
      if (wide && ratio !== undefined) {
        children.push(h('div', { className: 'freehand-bar', role: 'presentation' },
          h('div', { className: 'freehand-bar-fill', style: { width: Math.round(ratio * 100) + '%' } })))
      }
      return h('div', {
        className: 'freehand-dock',
        'data-freehand': 'meter',
        'data-style': wide ? 'wide' : 'compact',
        'data-warn': overBudget || overTurns ? 'true' : 'false',
        title: t('meter.title'),
        'aria-label': t('meter.title'),
      }, ...children)
    }

    /**
     * One editable numeric row. A plain controlled input keeps the field
     * obviously editable in every context, including inside the collapsed cost
     * group, and edits stage through the shared form model like the prompt.
     */
    function numberField(props, t, name, extra) {
      return h('div', { className: 'freehand-field' },
        h('label', { className: 'freehand-label', htmlFor: 'freehand-' + name }, t(name)),
        h('input', {
          id: 'freehand-' + name,
          className: 'freehand-input',
          type: 'text',
          inputMode: 'decimal',
          autoComplete: 'off',
          spellCheck: false,
          value: props.state[name].text,
          placeholder: extra?.placeholder ?? '0',
          disabled: !props.usable,
          onChange: (event) => { props.edit(name, event.target.value) },
        }),
        h('p', { className: 'freehand-hint' }, t(name + 'Hint')))
    }

    /** One boolean row with the shared switch. */
    function switchRow(props, t, name) {
      const on = props.state[name].text !== 'off'
      return h('div', { className: 'freehand-field' },
        h('div', { className: 'freehand-switch' },
          h('span', { className: 'freehand-label' }, t(name)),
          h(ui.Switch, {
            checked: on,
            label: t(name),
            disabled: !props.usable,
            onChange: (next) => { props.edit(name, next ? 'on' : 'off') },
          })),
        h('p', { className: 'freehand-hint' }, t(name + 'Hint')))
    }

    /** Settings navigation icon: the package mark at the requested square size. */
    function FreehandIcon(props) {
      const size = Number.isFinite(props?.size) ? props.size : 16
      const stroke = { stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' }
      return h('svg', {
        viewBox: '0 0 36 36',
        width: size,
        height: size,
        fill: 'none',
        'aria-hidden': 'true',
        'data-freehand': 'icon',
      },
        h('rect', { x: 4.5, y: 5.5, width: 27, height: 25, rx: 6, stroke: 'currentColor', strokeWidth: 2 }),
        h('path', { d: 'M13.5 9.5 9.5 18l4 8.5', ...stroke }),
        h('path', { d: 'M22.5 26.5l4-8.5-4-8.5', ...stroke }),
        h('path', { d: 'M18 12v12', ...stroke }))
    }

    /** One select row for an enumerated field. */
    function selectField(props, t, name, values) {
      return h('div', { className: 'freehand-field' },
        h('label', { className: 'freehand-label', htmlFor: 'freehand-' + name }, t(name)),
        h('select', {
          id: 'freehand-' + name,
          className: 'freehand-select',
          value: values.includes(props.state[name].text) ? props.state[name].text : values[0],
          disabled: !props.usable,
          onChange: (event) => { props.edit(name, event.target.value) },
        },
          values.map(value => h('option', { key: value, value }, t(value)))),
        h('p', { className: 'freehand-hint' }, t(name + 'Hint')))
    }

    /** The currency selector row. */
    function currencyField(props, t) {
      return h('div', { className: 'freehand-field' },
        h('label', { className: 'freehand-label', htmlFor: 'freehand-currency' }, t('currency')),
        h('select', {
          id: 'freehand-currency',
          className: 'freehand-select',
          value: props.state.currency.text === 'CNY' ? 'CNY' : 'USD',
          disabled: !props.usable,
          onChange: (event) => { props.edit('currency', event.target.value) },
        },
          h('option', { value: 'USD' }, 'USD'),
          h('option', { value: 'CNY' }, 'CNY')),
        h('p', { className: 'freehand-hint' }, t('currencyHint')))
    }

    /**
     * The collapsed Model-cost group: pricing, currency, and the cost budget.
     * A native `<details>` keeps the page short without owning open state, so a
     * form re-render never fights the user's toggle.
     */
    function costGroup(props, t) {
      const { state } = props
      const symbol = state.currency.text === 'CNY' ? '\u00A5' : '$'
      const priced = ['priceInput', 'priceCached', 'priceOutput']
        .some(name => Number(state[name].text) > 0)
      const meta = priced
        ? symbol + state.priceInput.text + ' / ' + state.priceCached.text + ' / ' + state.priceOutput.text
        : t('costUnset')
      return h('details', { className: 'freehand-group' },
        h('summary', { className: 'freehand-group-head' },
          h('span', { className: 'freehand-group-title' }, t('costGroup')),
          h('span', { className: 'freehand-group-meta' }, meta)),
        h('div', { className: 'freehand-group-body' },
          h('p', { className: 'freehand-hint' }, t('costGroupHint')),
          numberField(props, t, 'priceInput', { placeholder: '0' }),
          numberField(props, t, 'priceCached', { placeholder: '0' }),
          numberField(props, t, 'priceOutput', { placeholder: '0' }),
          currencyField(props, t),
          numberField(props, t, 'maxCostUsd', { placeholder: '0' })))
    }

    /** The Settings panel's FreeHand page. */
    function FreehandSettingsPage(props) {
      const { t } = props
      const state = props.useFreehandForm((snapshot) => snapshot)
      const usable = state.writable
      const bound = { ...props, state, usable }
      return h('section', { className: 'freehand-page' },
        h('h2', { className: 'freehand-page-title' }, t('pageTitle')),
        h('p', { className: 'freehand-page-desc' }, t('pageDesc')),
        h(ui.SettingsForm, {
          labels: {
            unavailable: t('unavailable'),
            readOnly: t('readOnly'),
            saveFailed: t('saveFailed'),
            save: t('save'),
            saving: t('saving'),
          },
          state,
          onSave: props.save,
          onDiscard: props.discard,
        },
          h('div', { className: 'freehand-field' },
            h('label', { className: 'freehand-label', htmlFor: 'freehand-prompt' }, t('prompt')),
            h('textarea', {
              id: 'freehand-prompt',
              className: 'freehand-textarea',
              value: state.prompt.text,
              disabled: !usable,
              placeholder: t('promptPlaceholder'),
              onChange: (event) => { props.edit('prompt', event.target.value) },
            }),
            h('p', { className: 'freehand-hint' }, t('promptHint'))),
          switchRow(bound, t, 'showMeter'),
          switchRow(bound, t, 'meterNote'),
          switchRow(bound, t, 'dropAgentInstructions'),
          selectField(bound, t, 'meterStyle', ['compact', 'wide']),
          costGroup(bound, t),
          numberField(bound, t, 'maxTurns', { placeholder: '0' }),
          numberField(bound, t, 'contextWindowOverride', { placeholder: '0' })))
    }

    /** Form field specs: staged text that parses to the Config value on save. */
    const booleanSpec = (field) => ({
      field,
      format: (value) => value === false ? 'off' : 'on',
      parse: (text) => text === 'on' ? { kind: 'set', value: true } : text === 'off' ? { kind: 'set', value: false } : undefined,
    })
    const priceSpec = (field) => ({
      field,
      format: (value) => String(typeof value === 'number' ? value : 0),
      parse: (text) => {
        const value = Number(text.trim())
        return Number.isFinite(value) && value >= 0 ? { kind: 'set', value } : undefined
      },
    })
    const textSpec = (field) => ({
      field,
      format: (value) => typeof value === 'string' ? value : '',
      parse: (text) => ({ kind: 'set', value: text }),
    })
    const intSpec = (field) => ({
      field,
      format: (value) => String(typeof value === 'number' ? value : 0),
      parse: (text) => {
        const value = Number(text.trim())
        return Number.isInteger(value) && value >= 0 ? { kind: 'set', value } : undefined
      },
    })

    /**
     * Register dictionaries, styles, the meter strip, and the Settings page.
     * @param {object} ctx Client plugin context.
     */
    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(NS, DICT), NS + ': dictionaries')
      const t = ctx.locale.bind(NS)
      ctx.effect(() => installStyles(), NS + ': styles')

      ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({
        name: 'conversation.input.dock',
        id: 'freehand-meter',
        order: 5,
        locale: NS,
      }, (props) => h(FreehandMeter, { ...props, ctx, t })))

      const form = new ui.SettingsFormModel(ctx.configForms.get(CONFIG_NAMESPACE), [
        textSpec('prompt'),
        booleanSpec('showMeter'),
        booleanSpec('meterNote'),
        booleanSpec('dropAgentInstructions'),
        textSpec('meterStyle'),
        priceSpec('priceInput'),
        priceSpec('priceCached'),
        priceSpec('priceOutput'),
        textSpec('currency'),
        priceSpec('maxCostUsd'),
        intSpec('maxTurns'),
        intSpec('contextWindowOverride'),
      ])
      const store = form.bind(() => ({
        ...form.shell(),
        prompt: form.field('prompt'),
        showMeter: form.field('showMeter'),
        meterNote: form.field('meterNote'),
        dropAgentInstructions: form.field('dropAgentInstructions'),
        meterStyle: form.field('meterStyle'),
        priceInput: form.field('priceInput'),
        priceCached: form.field('priceCached'),
        priceOutput: form.field('priceOutput'),
        currency: form.field('currency'),
        maxCostUsd: form.field('maxCostUsd'),
        maxTurns: form.field('maxTurns'),
        contextWindowOverride: form.field('contextWindowOverride'),
      }))
      ctx.effect(() => () => form.dispose(), NS + ': config form')

      // The nav icon and the page live and die together: both registrations sit
      // inside the same served-namespace guard, so a deployment whose Host stops
      // serving `freehand` shows neither.
      ctx.effect(() => ctx.configForms.whileServed([CONFIG_NAMESPACE], () => {
        const disposers = []
        const keep = (dispose) => {
          if (typeof dispose === 'function') disposers.push(dispose)
        }
        keep(ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
          name: 'settings.section.icon',
          id: CONFIG_NAMESPACE,
          order: 50,
          label: () => t('pageTitle'),
        }, (props) => h(FreehandIcon, props))))
        keep(ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: CONFIG_NAMESPACE,
          order: 50,
          label: () => t('pageTitle'),
          locale: NS,
          inject: () => {
            const actions = form.actions()
            return { hooks: { freehandForm: store }, ...actions }
          },
        }, FreehandSettingsPage)))
        return () => { for (const dispose of disposers) dispose() }
      }), NS + ': settings page')
    }

    return {
      inject: ['slots', 'locale', 'configForms'],
      apply,
      /** Pure helpers used by the package tests. */
      __internals: {
        DICT,
        PROJECTION_KEY,
        CONFIG_NAMESPACE,
        compactTokens,
        formatCost,
        readConfig,
        FreehandMeter,
        FreehandIcon,
        FreehandSettingsPage,
        installStyles,
      },
    }
  },
})
