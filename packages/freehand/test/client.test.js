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
  SettingsValueField: function SettingsValueField() {},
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

test('apply registers dictionaries, styles, the meter strip, and the row page', () => {
  const exported = loadClient().factory(requireStub)
  const { ctx, calls, registrations } = createCtx()
  exported.apply(ctx)

  assert.equal(calls.locale.length, 1)
  assert.equal(calls.locale[0].namespace, 'dsh-freehand')
  assert.deepEqual(calls.forms, ['freehand'])
  assert.deepEqual(calls.served, [['freehand']])
  assert.deepEqual(calls.slots, ['conversation.input.dock', 'plugins.row.config'])

  const [dock, page] = registrations
  assert.equal(dock.options.name, 'conversation.input.dock')
  assert.equal(dock.options.id, 'freehand-meter')
  assert.equal(dock.options.order, 5)
  assert.equal(dock.options.locale, 'dsh-freehand')

  assert.equal(page.options.name, 'plugins.row.config')
  assert.equal(page.options.key, 'dsh-freehand#freehand')
  assert.equal(page.options.locale, 'dsh-freehand')

  const face = page.options.inject()
  assert.deepEqual(Object.keys(face.hooks), ['freehandForm'])
  assert.equal(typeof face.edit, 'function')
  assert.equal(typeof face.save, 'function')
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
  const parts = flatten(element.children[1].children).map(child => child.children[0])
  assert.equal(parts[0], 'meter.turn:{"turn":3}')
  assert.equal(parts[1], 'meter.context 54.9k/131.1k (42%)')
  assert.equal(parts[2], 'meter.in 12.1k (meter.cached 10.0k) meter.out 1.2k')
  assert.match(parts[3], /^meter\.elapsed:\{"minutes":"6\.3"\}$/u)
  assert.equal(parts.length, 4)
})

test('the meter strip prices tokens once the row configures prices', () => {
  const exported = loadClient().factory(requireStub)
  const { ctx } = createCtx({ priceInput: 10, priceCached: 2, priceOutput: 30 })
  exported.apply(ctx)
  const element = exported.__internals.FreehandMeter(meterProps({ ctx }))
  const parts = flatten(element.children[1].children).map(child => child.children[0])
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

test('the config page renders a summary and a full page', () => {
  const exported = loadClient().factory(requireStub)
  const { ctx, registrations } = createCtx()
  exported.apply(ctx)
  const page = registrations.find(registration => registration.options.name === 'plugins.row.config')
  const state = {
    writable: true,
    prompt: { text: '' },
    allowedTools: { text: 'bash' },
    showMeter: { text: 'on' },
    meterNote: { text: 'off' },
    dropAgentInstructions: { text: 'on' },
    priceInput: { text: '0' },
    priceCached: { text: '0' },
    priceOutput: { text: '0' },
    currency: { text: 'USD' },
  }
  const props = {
    ...page.options.inject(),
    view: 'summary',
    t: (key) => 'T:' + key,
    useFreehandForm: (selector) => selector(state),
  }
  assert.equal(page.component(props), 'T:summary')
  const full = page.component({ ...props, view: 'page' })
  assert.equal(full.type, ui.SettingsForm)
  const promptField = full.children.find(child => child.props?.className === 'freehand-field')
  const textarea = promptField.children[1]
  assert.equal(textarea.type, 'textarea')
  assert.equal(textarea.props.value, '')
  assert.equal(typeof textarea.props.onChange, 'function')
  assert.equal(full.children.filter(child => child.type === ui.SettingsValueField).length, 4)
})

test('both dictionaries describe the mode', () => {
  const { DICT } = loadClient().factory(requireStub).__internals
  for (const language of ['en', 'zh']) {
    assert.ok(DICT[language], 'missing dictionary for ' + language)
    for (const key of ['summary', 'prompt', 'allowedTools', 'showMeter', 'meterNote', 'dropAgentInstructions', 'currency', 'save']) {
      assert.equal(typeof DICT[language][key], 'string')
      assert.ok(DICT[language][key].length > 0)
    }
  }
})
