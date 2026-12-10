import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const SOURCE = readFileSync(
  fileURLToPath(new URL('../lib/client.js', import.meta.url)),
  'utf8',
)

/** Minimal React surface the Client bundle uses. */
const React = {
  createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
  useState: (initial) => [initial, () => {}],
  useEffect: (effect) => { effect() },
}

/** Primitive stand-ins: each renders a marker element the tests can inspect. */
const ui = {
  SettingsForm: function SettingsForm() {},
  Switch: function Switch() {},
  SettingsFormModel: class SettingsFormModel {
    constructor(form, specs) {
      this.form = form
      this.specs = specs
      this.calls = []
    }

    bind(selector) {
      this.selector = selector
      return { subscribe() { return () => {} }, get: () => selector() }
    }

    shell() { return { writable: true, failed: false } }

    field(name) { return { text: String(this.form.value?.[name] ?? '') } }

    actions() {
      return {
        edit: (name, text) => { this.calls.push(['edit', name, text]) },
        resetField: (name) => { this.calls.push(['reset', name]) },
        save: () => { this.calls.push(['save']) },
        discard: () => { this.calls.push(['discard']) },
      }
    }

    dispose() {}
  },
}

const requireStub = (id) => {
  if (id === 'react') return React
  if (id === '@deepseek-ai/dsh-client-ui-primitives') return ui
  throw new Error('unexpected require: ' + id)
}

function loadClient() {
  let entry
  const windowStub = { __ModuleLoader__: { load: (descriptor) => { entry = descriptor } } }
  const run = new Function('window', 'require', 'document', SOURCE)
  run(windowStub, requireStub, undefined)
  return entry
}

function createCtx(configValue = {}) {
  const calls = { locale: [], slots: [], effects: [], served: [], forms: [] }
  const registrations = []
  const ctx = {
    locale: {
      register: (namespace, dictionary) => {
        calls.locale.push({ namespace, dictionary })
        return () => {}
      },
      bind: (namespace) => (key, vars) => namespace + ':' + key + (vars ? ':' + JSON.stringify(vars) : ''),
    },
    slots: {
      inject: (name, factory) => {
        calls.slots.push(name)
        registrations.push(factory())
      },
      register: (options, component) => ({ options, component }),
    },
    effect: (effect, label) => {
      calls.effects.push(label)
      effect()
    },
    configForms: {
      get: (namespace) => {
        calls.forms.push(namespace)
        return { state: { value: configValue, revision: 1, writable: true }, value: configValue }
      },
      whileServed: (namespaces, register) => {
        calls.served.push(namespaces)
        return register(namespaces)
      },
    },
  }
  return { ctx, calls, registrations }
}

const meterValue = {
  active: true,
  turns: 3,
  inputTokens: 12_100,
  cachedTokens: 10_000,
  outputTokens: 1_200,
  startedAt: Date.now() - 6.3 * 60_000,
  lastAt: Date.now(),
}

const meterProps = (overrides = {}) => ({
  useProjection: (key) => {
    if (key === 'freehand') return overrides.value ?? meterValue
    if (key === 'contextPressure') {
      return overrides.pressure ?? { pressureTokens: 54_900, projectedTokens: 54_900, contextWindow: 131_072 }
    }
    return undefined
  },
  ctx: overrides.ctx ?? createCtx().ctx,
  t: (key, vars) => key + (vars ? ':' + JSON.stringify(vars) : ''),
})

/** Flatten the variadic/array children the fake createElement produces. */
const flatten = (children) => children.flatMap(child => Array.isArray(child) ? flatten(child) : [child])

test('the client registers a lazy factory under the package id', () => {
  const entry = loadClient()
  assert.equal(entry.id, 'dsh-freehand')
  const exported = entry.factory(requireStub)
  assert.deepEqual(exported.inject, ['slots', 'locale', 'configForms'])
  assert.equal(typeof exported.apply, 'function')
  assert.equal(typeof exported.__internals, 'object')
})

test('apply registers dictionaries, styles, the meter strip, and both Settings slots', () => {
  const exported = loadClient().factory(requireStub)
  const { ctx, calls, registrations } = createCtx()
  exported.apply(ctx)

  assert.equal(calls.locale.length, 1)
  assert.equal(calls.locale[0].namespace, 'dsh-freehand')
  assert.deepEqual(calls.forms, ['freehand'])
  assert.deepEqual(calls.served, [['freehand']])
  assert.deepEqual(calls.slots, ['conversation.input.dock', 'settings.section.icon', 'settings.section'])

  const [dock, icon, page] = registrations
  assert.equal(dock.options.name, 'conversation.input.dock')
  assert.equal(dock.options.id, 'freehand-meter')
  assert.equal(dock.options.order, 5)
  assert.equal(dock.options.locale, 'dsh-freehand')

  // The Settings shell only paints an icon whose id matches a section id.
  assert.equal(icon.options.name, 'settings.section.icon')
  assert.equal(icon.options.id, 'freehand')
  assert.equal(icon.options.order, 50)
  assert.equal(typeof icon.options.label, 'function')
  assert.equal(icon.options.label(), 'dsh-freehand:pageTitle')

  assert.equal(page.options.name, 'settings.section')
  assert.equal(page.options.id, icon.options.id)
  assert.equal(page.options.order, icon.options.order)
  assert.equal(page.options.locale, 'dsh-freehand')

  const face = page.options.inject()
  assert.deepEqual(Object.keys(face.hooks), ['freehandForm'])
  assert.equal(typeof face.edit, 'function')
  assert.equal(typeof face.save, 'function')
})

test('the Settings icon draws the package mark at the requested size', () => {
  const exported = loadClient().factory(requireStub)
  const { ctx, registrations } = createCtx()
  exported.apply(ctx)
  const icon = registrations.find(registration => registration.options.name === 'settings.section.icon')
  const element = icon.component({ size: 18, active: true })
  assert.equal(element.type.name, 'FreehandIcon')
  const svg = exported.__internals.FreehandIcon({ size: 18, active: true })
  assert.equal(svg.type, 'svg')
  assert.equal(svg.props.width, 18)
  assert.equal(svg.props.height, 18)
  assert.equal(svg.props['data-freehand'], 'icon')
  assert.equal(svg.props['aria-hidden'], 'true')
  assert.equal(svg.children.length, 4)
})

test('the meter strip renders nothing while the mode is off', () => {
  const exported = loadClient().factory(requireStub)
  const { ctx } = createCtx()
  exported.apply(ctx)
  const dock = exported.__internals.FreehandMeter
  assert.equal(dock(meterProps({ value: { ...meterValue, active: false } })), null)
  assert.equal(dock({ ...meterProps(), useProjection: () => undefined }), null)
})

test('the meter strip renders nothing when the row hides it', () => {
  const exported = loadClient().factory(requireStub)
  const { ctx } = createCtx({ showMeter: false })
  exported.apply(ctx)
  assert.equal(exported.__internals.FreehandMeter(meterProps({ ctx })), null)
})

test('the meter strip shows turn, context, tokens, elapsed, and hides zero cost', () => {
  const exported = loadClient().factory(requireStub)
  const { ctx } = createCtx({})
  exported.apply(ctx)
  const element = exported.__internals.FreehandMeter(meterProps({ ctx }))
  assert.equal(element.type, 'div')
  assert.equal(element.props['data-freehand'], 'meter')
  assert.equal(element.props.className, 'freehand-dock')
  const parts = flatten(element.children[0].children[1].children).map(child => child.children[0])
  assert.equal(parts[0], 'meter.turn:{"turn":3}')
  assert.equal(parts[1], 'meter.context 54.9k/131.1k (42%)')
  assert.equal(parts[2], 'meter.in 12.1k (meter.cached 10.0k) meter.out 1.2k')
  assert.match(parts[3], /^meter\.elapsed:\{"minutes":"6\.3"\}$/u)
  assert.equal(parts.length, 4)
  assert.equal(element.props['data-style'], 'compact')
  assert.equal(element.props['data-warn'], 'false')
  assert.equal(element.children.length, 1)
})

test('the wide style adds a context bar and the budgets turn the strip into a warning', () => {
  const exported = loadClient().factory(requireStub)
  const { ctx } = createCtx({ meterStyle: 'wide', maxTurns: 3 })
  exported.apply(ctx)
  const element = exported.__internals.FreehandMeter(meterProps({ ctx }))

  assert.equal(element.props['data-style'], 'wide')
  assert.equal(element.props['data-warn'], 'true')
  const parts = flatten(element.children[0].children[1].children).map(child => child.children[0])
  assert.equal(parts[0], 'meter.turnOf:{"turn":3,"max":3}')
  assert.equal(parts.at(-2), 'meter.warnTurns')
  assert.equal(element.children[1].type, 'div')
  assert.equal(element.children[1].props.className, 'freehand-bar')
  assert.equal(element.children[1].children[0].props.style.width, '42%')
})

test('the context-window override replaces an unknown routed window', () => {
  const exported = loadClient().factory(requireStub)
  const { ctx } = createCtx({ contextWindowOverride: 65536 })
  exported.apply(ctx)
  const element = exported.__internals.FreehandMeter(meterProps({ ctx, pressure: { projectedTokens: 54_900 } }))
  const parts = flatten(element.children[0].children[1].children).map(child => child.children[0])
  // The pressure projection carries no window here, so the override supplies it.
  assert.equal(parts[1], 'meter.context 54.9k/65.5k (84%)')
})

test('the meter strip prices tokens once the row configures prices', () => {
  const exported = loadClient().factory(requireStub)
  const { ctx } = createCtx({ priceInput: 10, priceCached: 2, priceOutput: 30 })
  exported.apply(ctx)
  const element = exported.__internals.FreehandMeter(meterProps({ ctx }))
  const parts = flatten(element.children[0].children[1].children).map(child => child.children[0])
  // 12,100 × 10 + 10,000 × 2 + 1,200 × 30, all per million.
  assert.equal(parts[3], '$0.18')
})

test('compactTokens stays short at every scale', () => {
  const { compactTokens } = loadClient().factory(requireStub).__internals
  assert.equal(compactTokens(950), '950')
  assert.equal(compactTokens(12_100), '12.1k')
  assert.equal(compactTokens(3_400_000), '3.4M')
  assert.equal(compactTokens(Number.NaN), '0')
})

test('the Settings page renders its title and the eight fields, without a tool list', () => {
  const exported = loadClient().factory(requireStub)
  const { ctx, registrations } = createCtx()
  exported.apply(ctx)
  const page = registrations.find(registration => registration.options.name === 'settings.section')
  const state = {
    writable: true,
    prompt: { text: 'You are a coding agent.\nTool: bash.' },
    showMeter: { text: 'on' },
    meterNote: { text: 'off' },
    dropAgentInstructions: { text: 'on' },
    meterStyle: { text: 'compact' },
    priceInput: { text: '0' },
    priceCached: { text: '0' },
    priceOutput: { text: '0' },
    currency: { text: 'USD' },
    maxCostUsd: { text: '0' },
    maxTurns: { text: '0' },
    contextWindowOverride: { text: '0' },
  }
  const edits = []
  const props = {
    ...page.options.inject(),
    t: (key) => 'T:' + key,
    useFreehandForm: (selector) => selector(state),
  }
  props.edit = (name, text) => { edits.push([name, text]) }
  const pageElement = page.component(props)
  assert.equal(pageElement.type, 'section')
  assert.equal(pageElement.props.className, 'freehand-page')
  assert.equal(pageElement.children[0].children[0], 'T:pageTitle')
  assert.equal(pageElement.children[1].children[0], 'T:pageDesc')

  const form = pageElement.children[2]
  assert.equal(form.type, ui.SettingsForm)
  const promptField = form.children.find(child => child.props?.className === 'freehand-field')
  const textarea = promptField.children[1]
  assert.equal(textarea.type, 'textarea')
  // The resolved Config value (the built-in prompt by default) is what the box shows.
  assert.equal(textarea.props.value, 'You are a coding agent.\nTool: bash.')
  assert.equal(typeof textarea.props.onChange, 'function')
  // Two editable numeric inputs stay on the page; the cost fields live in the group.
  const topInputs = form.children.filter(child => child.children?.[1]?.type === 'input')
  assert.deepEqual(topInputs.map(child => child.children[1].props.id),
    ['freehand-maxTurns', 'freehand-contextWindowOverride'])
  assert.equal(form.children.filter(child => child.type === 'div' && child.children?.[0]?.type === 'div').length, 3)
  const selects = form.children.filter(child => child.type === 'div' && child.children?.[1]?.type === 'select')
  assert.equal(selects.length, 1)
  assert.equal(selects[0].children[1].props.id, 'freehand-meterStyle')
  assert.deepEqual(flatten(selects[0].children[1].children).map(option => option.props.value), ['compact', 'wide'])

  const group = form.children.find(child => child.type === 'details')
  assert.equal(group.props.className, 'freehand-group')
  // No `open` prop: the group starts collapsed and the browser owns the toggle.
  assert.equal('open' in group.props, false)
  assert.equal(group.children[0].children[0].children[0], 'T:costGroup')
  assert.equal(group.children[0].children[1].children[0], 'T:costUnset')
  const body = group.children[1]
  assert.equal(body.props.className, 'freehand-group-body')
  assert.equal(body.children[0].children[0], 'T:costGroupHint')
  const inputs = body.children.filter(child => child.children?.[1]?.type === 'input')
  assert.deepEqual(inputs.map(child => child.children[1].props.id), [
    'freehand-priceInput', 'freehand-priceCached', 'freehand-priceOutput', 'freehand-maxCostUsd',
  ])
  const currencyRow = body.children.find(child => child.children?.[1]?.type === 'select')
  assert.equal(currencyRow.children[1].props.id, 'freehand-currency')
  // Every expanded field is a plain controlled input: typing stages through edit().
  const priceInput = inputs[0]
  assert.equal(priceInput.children[1].props.value, '0')
  priceInput.children[1].props.onChange({ target: { value: '0.5' } })
  assert.deepEqual(edits, [['priceInput', '0.5']])
  assert.equal(priceInput.children[1].props.disabled, false)
  assert.equal(pageElement.children.length, 3)
})

test('the cost group summarizes the prices it holds', () => {
  const exported = loadClient().factory(requireStub)
  const { ctx, registrations } = createCtx()
  exported.apply(ctx)
  const page = registrations.find(registration => registration.options.name === 'settings.section')
  const state = {
    writable: true,
    prompt: { text: '' },
    showMeter: { text: 'on' },
    meterNote: { text: 'on' },
    dropAgentInstructions: { text: 'on' },
    meterStyle: { text: 'compact' },
    priceInput: { text: '0.27' },
    priceCached: { text: '0.07' },
    priceOutput: { text: '1.1' },
    currency: { text: 'CNY' },
    maxCostUsd: { text: '5' },
    maxTurns: { text: '0' },
    contextWindowOverride: { text: '0' },
  }
  const props = {
    ...page.options.inject(),
    t: (key) => 'T:' + key,
    useFreehandForm: (selector) => selector(state),
  }
  const group = page.component(props).children[2].children.find(child => child.type === 'details')
  assert.equal(group.children[0].children[1].children[0], '\u00A50.27 / 0.07 / 1.1')
})

test('both dictionaries describe the mode', () => {
  const { DICT } = loadClient().factory(requireStub).__internals
  for (const language of ['en', 'zh']) {
    assert.ok(DICT[language], 'missing dictionary for ' + language)
    for (const key of ['pageTitle', 'pageDesc', 'prompt', 'showMeter', 'meterNote', 'dropAgentInstructions',
      'meterStyle', 'costGroup', 'costGroupHint', 'costUnset', 'maxCostUsd', 'maxTurns',
      'contextWindowOverride', 'currency', 'save']) {
      assert.equal(typeof DICT[language][key], 'string')
      assert.ok(DICT[language][key].length > 0)
    }
    assert.equal(DICT[language].allowedTools, undefined)
    assert.equal(DICT[language].summary, undefined)
  }
})
