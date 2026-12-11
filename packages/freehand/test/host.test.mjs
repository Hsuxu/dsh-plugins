import test from 'node:test'
import assert from 'node:assert/strict'
import { apply, Config, name } from '../lib/index.js'
import { FREEHAND_PROMPT } from '../lib/prompt.js'
import { apply as fold, init } from '../lib/session-fold.js'

/** Build the reactive Config object the Loader passes to `apply`. */
function createConfig(overrides = {}) {
  const fields = {
    prompt: '',
    showMeter: true,
    meterNote: true,
    meterStyle: 'compact',
    dropAgentInstructions: true,
    priceInput: 0,
    priceCached: 0,
    priceOutput: 0,
    currency: 'USD',
    maxCostUsd: 0,
    maxTurns: 0,
    contextWindowOverride: 0,
    ...overrides,
  }
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, { get: () => value }]))
}

/**
 * Hand-built Cordis context: records every registration and drives the scoped
 * listeners the mode installs on one agent.
 */
function createRuntime({ tools = ['bash', 'read', 'write'], openTurn = false, config = {} } = {}) {
  const recorded = {
    events: [],
    commands: [],
    restrictions: [],
    lifted: [],
    injected: [],
    warnings: [],
    projections: [],
    globalHandlers: new Map(),
  }
  const sessionState = new Map()
  const pending = []

  const ctx = {
    logger: { warn: (...args) => recorded.warnings.push(args) },
    effect(fn) {
      const result = fn()
      if (result !== null && typeof result === 'object') {
        if (typeof result[Symbol.asyncIterator] === 'function') {
          pending.push(result[Symbol.asyncIterator]().next())
        } else if (typeof result[Symbol.iterator] === 'function') {
          result[Symbol.iterator]().next()
        }
      }
      return typeof result === 'function' ? result : () => {}
    },
    on(event, listener) {
      recorded.globalHandlers.set(event, listener)
      return () => { recorded.globalHandlers.delete(event) }
    },
    inject(deps, callback) {
      if (deps.includes('commands')) {
        callback({
          commands: {
            register(definition) {
              recorded.commands.push(definition)
              return () => {}
            },
          },
        })
      }
    },
    get(service) {
      return service === 'tokenMeter'
        ? { contextPressure: () => ({ pressureTokens: 1_000, projectedTokens: 1_200, contextWindow: 64_000 }) }
        : undefined
    },
    sessionProjections: {
      async register(definition) {
        recorded.projections.push(definition)
        return { stateOf: session => sessionState.get(session) ?? init() }
      },
    },
    tools: {
      definitions: () => tools.map(tool => ({ name: tool })),
      restrict(filter) {
        recorded.restrictions.push(filter)
        return () => { recorded.lifted.push(filter) }
      },
    },
    agents: { turnBoundaryOf: () => ({ openTurnStartSeq: openTurn ? 1 : null }) },
  }

  /** Create one agent, optionally reusing a Session (the resume path). */
  function makeAgent(id, existingSession) {
    const session = existingSession ?? {
      id,
      append(type, data) {
        const event = { type, time: Date.now(), data }
        recorded.events.push([id, type, data])
        sessionState.set(session, fold(sessionState.get(session) ?? init(), event))
        return event
      },
    }
    if (!sessionState.has(session)) sessionState.set(session, init())
    const handlers = new Map()
    const disposers = []
    const scoped = {
      on(event, listener) {
        handlers.set(event, listener)
        return () => { handlers.delete(event) }
      },
      effect(fn) {
        const result = fn()
        const dispose = typeof result === 'function' ? result : () => {}
        disposers.push(dispose)
        return dispose
      },
      tools: ctx.tools,
      systemPrompt: { suppressRuntimeContext: () => () => {} },
    }
    const agent = {
      id,
      session,
      ctx: scoped,
      inject(message) { recorded.injected.push(message) },
    }
    return { agent, handlers, disposers }
  }

  return {
    ctx,
    config: createConfig(config),
    recorded,
    makeAgent,
    /** Let the async projection effect settle. */
    async ready() {
      await Promise.all(pending)
    },
    /** Invoke the registered command by name. */
    run(agent, rawInput) {
      return recorded.commands.find(command => command.name === 'freehand').handler({ agent, rawInput })
    },
  }
}

/** One proposed step with an AGENTS.md instruction and a real user message. */
function step(turn = 1) {
  const instructions = { role: 'user', content: [{ type: 'text', text: 'AGENTS.md body' }], source: { kind: 'agent-instructions' } }
  const prompt = { role: 'user', content: [{ type: 'text', text: 'do the thing' }], source: { kind: 'user' } }
  return async () => ({ kind: 'enter', messages: [instructions, prompt] })
}

async function setup(options) {
  const runtime = createRuntime(options)
  apply(runtime.ctx, runtime.config)
  await runtime.ready()
  return runtime
}

test('the plugin exports its name and a Config schema', () => {
  assert.equal(name, 'dsh-freehand')
  assert.ok(Config.shape !== undefined)
  assert.deepEqual(Object.keys(Config.shape).sort(), [
    'contextWindowOverride', 'currency', 'dropAgentInstructions', 'maxCostUsd',
    'maxTurns', 'meterNote', 'meterStyle', 'priceCached', 'priceInput',
    'priceOutput', 'prompt', 'showMeter',
  ])
})

test('the prompt field defaults to the built-in prompt so the editor shows it', () => {
  assert.equal(Config.shape.prompt._default, FREEHAND_PROMPT)
  assert.equal(Config.shape.prompt._default.split(/\s+/u).filter(Boolean).length > 100, true)
})

test('apply registers the projection and the /freehand command', async () => {
  const runtime = await setup()
  assert.equal(runtime.recorded.projections.length, 1)
  assert.equal(runtime.recorded.projections[0].key, 'freehand')
  assert.equal(runtime.recorded.commands.length, 1)
  const command = runtime.recorded.commands[0]
  assert.equal(command.name, 'freehand')
  assert.equal(command.description, 'Enter or leave FreeHand minimal mode for this session')
  assert.deepEqual(command.input, { hint: '[on|off|status]' })
  assert.ok(runtime.recorded.globalHandlers.has('agent/created'))
})

test('/freehand on records the mode, replaces the prompt, narrows tools, and notifies the model', async () => {
  const runtime = await setup()
  const { agent, handlers } = runtime.makeAgent('session-1')
  const result = runtime.run(agent, 'on')

  assert.equal(result.kind, 'success')
  assert.match(result.text, /^FreeHand mode on\./)
  assert.deepEqual(runtime.recorded.events.at(-1), ['session-1', 'freehand/mode', { active: true }])
  assert.deepEqual(runtime.recorded.restrictions, [{ allow: ['bash'] }])
  assert.equal(runtime.recorded.injected.length, 1)
  assert.match(runtime.recorded.injected[0].content[0].text, /switched this session to FreeHand mode/)

  const assembled = await handlers.get('system-prompt/assemble')({}, {}, async () => ({
    sections: [{ name: 'harness:identity', text: 'You are an AI agent.' }],
    contexts: [],
    variables: {},
  }))
  assert.deepEqual(assembled.sections, [{ name: 'freehand:prompt', text: FREEHAND_PROMPT }])
  assert.deepEqual(assembled.contexts, [])
})

test('a proposed step drops AGENTS.md and carries one meter line per turn', async () => {
  const runtime = await setup()
  const { agent, handlers } = runtime.makeAgent('session-1')
  runtime.run(agent, 'on')
  const preStep = handlers.get('agent/pre-step')
  const signal = { aborted: false }

  const first = await preStep({ agent, turn: 1, step: 1, signal }, step(1))
  assert.equal(first.kind, 'enter')
  assert.equal(first.messages.length, 2)
  assert.equal(first.messages[0].content[0].text, 'do the thing')
  assert.match(first.messages[1].content[0].text, /^\[harness\] turn 1 \| context 1,200 \/ 64,000 tokens \|/u)

  const sameTurn = await preStep({ agent, turn: 1, step: 2, signal }, step(1))
  assert.equal(sameTurn.messages.length, 1)

  const nextTurn = await preStep({ agent, turn: 2, step: 1, signal }, step(2))
  assert.equal(nextTurn.messages.length, 2)
  assert.match(nextTurn.messages[1].content[0].text, /^\[harness\] turn 2 \|/u)
})

test('/freehand off lifts the restriction and restores the deployment prompt', async () => {
  const runtime = await setup()
  const { agent, handlers } = runtime.makeAgent('session-1')
  runtime.run(agent, 'on')
  const promptListener = handlers.get('system-prompt/assemble')
  const result = runtime.run(agent, 'off')

  assert.match(result.text, /^FreeHand mode off\./)
  assert.deepEqual(runtime.recorded.events.at(-1), ['session-1', 'freehand/mode', { active: false }])
  assert.deepEqual(runtime.recorded.lifted, [{ allow: ['bash'] }])
  assert.equal(handlers.has('system-prompt/assemble'), false)
  assert.equal(handlers.has('agent/pre-step'), false)
  assert.equal(typeof promptListener, 'function')

  // A step entering after the switch keeps AGENTS.md and adds no meter line.
  const again = runtime.run(agent, 'on')
  assert.match(again.text, /^FreeHand mode on\./)
})

test('/freehand status reports the state without changing it', async () => {
  const runtime = await setup()
  const { agent } = runtime.makeAgent('session-1')
  assert.match(runtime.run(agent, 'status').text, /is off for this session/)

  runtime.run(agent, 'on')
  const events = runtime.recorded.events.length
  const status = runtime.run(agent, 'status')
  assert.equal(status.kind, 'success')
  assert.match(status.text, /is on for this session/u)
  assert.match(status.text, /Tools: bash\./u)
  assert.match(status.text, /Prompt: built-in\./u)
  assert.equal(runtime.recorded.events.length, events)
})

test('/freehand without an argument toggles', async () => {
  const runtime = await setup()
  const { agent } = runtime.makeAgent('session-1')
  assert.match(runtime.run(agent, '').text, /^FreeHand mode on\./u)
  assert.match(runtime.run(agent, '').text, /^FreeHand mode off\./u)
})

test('an unknown argument is rejected without touching the mode', async () => {
  const runtime = await setup()
  const { agent } = runtime.makeAgent('session-1')
  const result = runtime.run(agent, 'maybe')
  assert.equal(result.kind, 'error')
  assert.equal(result.text, 'Usage: /freehand [on|off|status]')
  assert.equal(runtime.recorded.events.length, 0)
})

test('a route without bash still assembles and reports it', async () => {
  const runtime = await setup({ tools: ['run_code'] })
  const { agent, handlers } = runtime.makeAgent('session-1')
  const result = runtime.run(agent, 'on')
  assert.deepEqual(runtime.recorded.restrictions, [])
  assert.match(result.text, /Tools: not narrowed on this route\./u)
  assert.ok(handlers.has('system-prompt/assemble'))
})

test('a selection made during an open turn waits for the next accepted step', async () => {
  const runtime = await setup({ openTurn: true })
  const { agent, handlers } = runtime.makeAgent('session-1')
  const result = runtime.run(agent, 'on')

  assert.match(result.text, /applies from the next step/u)
  assert.equal(runtime.recorded.events.length, 0)

  await handlers.get('agent/pre-step')({ agent, turn: 1, step: 1, signal: { aborted: false } }, step(1))
  assert.deepEqual(runtime.recorded.events, [['session-1', 'freehand/mode', { active: true }]])
})

test('a resumed session re-assembles the recorded mode on agent/created', async () => {
  const runtime = await setup()
  const first = runtime.makeAgent('session-1')
  runtime.run(first.agent, 'on')

  const resumed = runtime.makeAgent('session-1', first.agent.session)
  runtime.recorded.globalHandlers.get('agent/created')({ agent: resumed.agent })
  assert.ok(resumed.handlers.has('system-prompt/assemble'))
  assert.ok(resumed.handlers.has('agent/pre-step'))
})

test('a session that never entered the mode is untouched on agent/created', async () => {
  const runtime = await setup()
  const other = runtime.makeAgent('session-2')
  runtime.recorded.globalHandlers.get('agent/created')({ agent: other.agent })
  assert.equal(other.handlers.has('system-prompt/assemble'), false)
})

test('meterNote and dropAgentInstructions are honored', async () => {
  const runtime = await setup({ config: { meterNote: false, dropAgentInstructions: false } })
  const { agent, handlers } = runtime.makeAgent('session-1')
  runtime.run(agent, 'on')
  const decision = await handlers.get('agent/pre-step')(
    { agent, turn: 1, step: 1, signal: { aborted: false } },
    step(1),
  )
  assert.equal(decision.messages.length, 2)
  assert.equal(decision.messages[0].source.kind, 'agent-instructions')
})

test('bash is the only tool even when the route exposes many, and a prompt override is used verbatim', async () => {
  const runtime = await setup({ config: { prompt: 'Only this.' } })
  const { agent, handlers } = runtime.makeAgent('session-1')
  runtime.run(agent, 'on')
  assert.deepEqual(runtime.recorded.restrictions, [{ allow: ['bash'] }])
  const assembled = await handlers.get('system-prompt/assemble')({}, {}, async () => ({
    sections: [], contexts: [], variables: {},
  }))
  assert.equal(assembled.sections[0].text, 'Only this.')
})

test('the meter honors the context-window override and the turn budget', async () => {
  const runtime = await setup({ config: { contextWindowOverride: 32_000, maxTurns: 2 } })
  const { agent, handlers } = runtime.makeAgent('session-1')
  runtime.run(agent, 'on')
  const first = await handlers.get('agent/pre-step')(
    { agent, turn: 1, step: 1, signal: { aborted: false } },
    step(1),
  )
  assert.match(first.messages.at(-1).content[0].text, /^\[harness\] turn 1\/2 \| context 1,200 \/ 32,000 tokens \|/u)

  const limited = await handlers.get('agent/pre-step')(
    { agent, turn: 2, step: 1, signal: { aborted: false } },
    step(2),
  )
  assert.match(limited.messages.at(-1).content[0].text, /turn 2\/2/u)
  assert.match(limited.messages.at(-1).content[0].text, /! turn limit reached/u)
})
