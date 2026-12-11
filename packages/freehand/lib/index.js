/**
 * Host half of `dsh-freehand`.
 *
 * FreeHand mode is a plugin-owned per-Session mode, not an agent preset: DSH
 * refuses to switch a started Session's preset. `/freehand on` therefore
 * assembles the mode on that one agent's scoped context and records it in the
 * Session log, exactly the way plan mode owns its state:
 *
 * - the system prompt is replaced through the `system-prompt/assemble`
 *   waterfall (a complete section would collide with a preset that already
 *   declares one; the waterfall degrades quietly instead of failing the turn);
 * - the visible tool set is narrowed with `tools.restrict`, when the routed
 *   executor inherited the configured names;
 * - `AGENTS.md`-style `agent-instructions` messages are dropped from the steps
 *   entering the model;
 * - one `[harness]` meter line is appended to the first step of each turn.
 *
 * The mode itself is a `freehand/mode` Session event folded by the projection in
 * `session-fold.js`, so resume and fork restore it.
 */
import z from '@deepseek-ai/schemastery'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { normalizeOptions } from './options.js'
import { FREEHAND_PROMPT, buildPrompt } from './prompt.js'
import { formatMeterLine } from './meter.js'
import {
  MODE_EVENT,
  freehandProjectionDefinition,
  init as initState,
} from './session-fold.js'

/** Cordis plugin name, shown in logs and in the plugin inventory. */
export const name = 'dsh-freehand'

/** Services the mode cannot work without. `tokenMeter` and `commands` are optional. */
export const inject = ['systemPrompt', 'tools', 'sessionProjections', 'agents']

/**
 * The one tool FreeHand mode exposes. Not configurable: the point of the mode is
 * a single shell interface, and a route that does not provide it (the PTC
 * transport exposes `run_code`) simply keeps its own tool set.
 */
export const TOOL = 'bash'

/**
 * Editable in Settings → FreeHand, the browser half's `settings.section`. Every
 * field is volatile: the mode reads it on each assembly, so a save applies to
 * the next turn without reloading the row.
 */
export const Config = z.object({
  // The default IS the built-in prompt, so Settings → FreeHand shows the text
  // the mode sends instead of an empty box with a placeholder. Clearing it
  // still falls back to the built-in prompt.
  prompt: z.string().default(FREEHAND_PROMPT)
    .description('System prompt FreeHand mode sends; defaults to the built-in prompt.')
    .volatile(),
  showMeter: z.boolean().default(true)
    .description('Show the context, token, cost, and elapsed-time strip above the composer.')
    .volatile(),
  meterNote: z.boolean().default(true)
    .description('Append one [harness] meter line to the model-visible conversation each turn.')
    .volatile(),
  meterStyle: z.union(['compact', 'wide']).default('compact')
    .description('Shape of the meter strip above the composer: one line, or a line plus a context bar.')
    .volatile(),
  dropAgentInstructions: z.boolean().default(true)
    .description('Drop AGENTS.md and other agent-instruction messages from steps entering the model.')
    .volatile(),
  priceInput: z.number().default(0)
    .description('Uncached input price per million tokens, in the configured currency; 0 hides cost.')
    .volatile(),
  priceCached: z.number().default(0)
    .description('Cached input price per million tokens; 0 prices cached tokens as free.')
    .volatile(),
  priceOutput: z.number().default(0)
    .description('Output price per million tokens; 0 hides output cost contribution.')
    .volatile(),
  currency: z.union(['USD', 'CNY']).default('USD')
    .description('Currency of the meter cost.')
    .volatile(),
  maxCostUsd: z.number().default(0)
    .description('Session cost budget in the configured currency; above it the meter warns. 0 disables.')
    .volatile(),
  maxTurns: z.number().default(0)
    .description('Turn budget for the Session; the meter shows turn N/max and warns at the limit. 0 disables.')
    .volatile(),
  contextWindowOverride: z.number().default(0)
    .description('Context window the meter uses when the routed model does not declare one; 0 uses the routed value.')
    .volatile(),
})

/** Prompt section name FreeHand mode assembles in place of the deployment prompt. */
const PROMPT_SECTION = 'freehand:prompt'

/**
 * Register the mode service, the projection, the `/freehand` command, and the
 * resume path that re-assembles the mode on a restored agent.
 *
 * @param ctx - The plugin context.
 * @param config - The bundle row's Config object; fields are read lazily.
 */
export function apply(ctx, config) {
  /** One normalized read of the live Config. */
  const options = () => normalizeOptions({
    prompt: config.prompt.get(),
    showMeter: config.showMeter.get(),
    meterNote: config.meterNote.get(),
    meterStyle: config.meterStyle.get(),
    dropAgentInstructions: config.dropAgentInstructions.get(),
    priceInput: config.priceInput.get(),
    priceCached: config.priceCached.get(),
    priceOutput: config.priceOutput.get(),
    currency: config.currency.get(),
    maxCostUsd: config.maxCostUsd.get(),
    maxTurns: config.maxTurns.get(),
    contextWindowOverride: config.contextWindowOverride.get(),
  })

  /** Projection reader; undefined until the registration settles. */
  let handle
  /** Per-agent scoped disposers of the assembled mode. */
  const installed = new WeakMap()
  /** Selections made during an open turn, committed at the next accepted step. */
  const pending = new WeakMap()
  /** Turn whose meter line was already injected. */
  const noted = new WeakMap()

  ctx.effect(async function* () {
    handle = await ctx.sessionProjections.register(freehandProjectionDefinition)
    yield
    handle = undefined
  }, 'dsh-freehand: projection')

  /** @param session - The Session to read. */
  const stateOf = (session) => (handle === undefined ? initState() : handle.stateOf(session))

  /**
   * Whether a turn is already open, which makes a mode append wait for the next
   * accepted step.
   * @param session - The Session to inspect.
   * @returns True while a turn is in flight.
   */
  function turnIsOpen(session) {
    try {
      return ctx.agents.turnBoundaryOf(session).openTurnStartSeq !== null
    } catch {
      return false
    }
  }

  /**
   * Whether the routed executor exposes the single tool FreeHand mode keeps.
   * @param agent - The agent being assembled.
   * @returns True when the inherited tools include `bash`.
   */
  function toolAvailable(agent) {
    try {
      return ctx.tools.definitions(agent.ctx).some(definition => definition.name === TOOL)
    } catch {
      return false
    }
  }

  /**
   * Build one meter line from the projection, the token meter, and the clock.
   * @param session - The Session being measured.
   * @param turn - 1-based turn number the line describes.
   * @param opts - Normalized configuration.
   * @returns The model-facing line.
   */
  function meterLine(session, turn, opts) {
    const state = stateOf(session)
    let contextTokens = state.inputTokens + state.outputTokens
    let contextWindow = opts.contextWindowOverride > 0 ? opts.contextWindowOverride : undefined
    try {
      const pressure = ctx.get('tokenMeter')?.contextPressure?.(session)
      if (pressure !== undefined && pressure !== null) {
        contextTokens = pressure.projectedTokens ?? pressure.pressureTokens ?? contextTokens
        if (opts.contextWindowOverride === 0) contextWindow = pressure.contextWindow
      }
    } catch {
      // Measurement is advisory; a failure falls back to the folded totals.
    }
    const elapsedMs = state.startedAt === null ? 0 : Date.now() - state.startedAt
    return formatMeterLine({
      turn,
      contextTokens,
      contextWindow,
      inputTokens: state.inputTokens,
      cachedTokens: state.cachedTokens,
      outputTokens: state.outputTokens,
      elapsedMs,
    }, opts)
  }

  /**
   * Inject one model-facing notice.
   * @param agent - The agent to notify.
   * @param text - Already-localized-free English notice text.
   */
  function notify(agent, text) {
    agent.inject(createUserMessage({
      content: [{ type: 'text', text }],
      source: { kind: 'freehand', form: 'notice', summary: text },
    }))
  }

  /**
   * Assemble FreeHand mode on one agent: prompt replacement, tool restriction,
   * instruction drop, and the per-turn meter note.
   * @param agent - The agent to assemble.
   */
  function install(agent) {
    if (installed.has(agent)) return
    const scoped = agent?.ctx
    const session = agent?.session
    if (scoped === undefined || typeof scoped.on !== 'function' || session === undefined) {
      ctx.logger?.warn?.('dsh-freehand: this agent has no scoped context; FreeHand mode was not assembled')
      return
    }
    const disposers = []

    disposers.push(scoped.effect(() => scoped.on('system-prompt/assemble', async (assembly, _context, next) => {
      const result = await next()
      return { ...result, sections: [{ name: PROMPT_SECTION, text: buildPrompt(options()) }] }
    }), 'dsh-freehand: prompt'))

    const restrict = toolAvailable(agent)
    if (restrict) {
      try {
        disposers.push(scoped.effect(() => scoped.tools.restrict({ allow: [TOOL] }), 'dsh-freehand: tools'))
      } catch (error) {
        ctx.logger?.warn?.('dsh-freehand: could not restrict tools: %o', error)
      }
    }

    disposers.push(scoped.effect(() => scoped.on('agent/pre-step', async (payload, next) => {
      const decision = await next()
      if (decision.kind !== 'enter' || payload.signal?.aborted === true) return decision
      // A selection made during an open turn commits here: pre-step runs outside
      // Session.append publication, so appending the log-only mode event cannot
      // re-enter the session.
      const wanted = pending.get(session)
      if (wanted !== undefined) {
        pending.delete(session)
        session.append(MODE_EVENT, { active: wanted })
      }
      const opts = options()
      let messages = decision.messages
      if (opts.dropAgentInstructions) {
        const kept = messages.filter(message => message?.source?.kind !== 'agent-instructions')
        if (kept.length !== messages.length) messages = kept
      }
      let note
      if (opts.meterNote && noted.get(session) !== payload.turn) {
        note = createUserMessage({
          content: [{ type: 'text', text: meterLine(session, payload.turn, opts) }],
          source: { kind: 'freehand', form: 'notice', summary: 'meter' },
        })
        noted.set(session, payload.turn)
      }
      if (messages === decision.messages && note === undefined) return decision
      return { ...decision, messages: note === undefined ? messages : [...messages, note] }
    }), 'dsh-freehand: steps'))

    installed.set(agent, disposers)
  }

  /**
   * Release the assembled mode from one agent.
   * @param agent - The agent to unwind.
   */
  function uninstall(agent) {
    const disposers = installed.get(agent)
    if (disposers === undefined) return
    installed.delete(agent)
    for (const dispose of disposers.reverse()) {
      try {
        dispose()
      } catch (error) {
        ctx.logger?.warn?.('dsh-freehand: failed to uninstall: %o', error)
      }
    }
  }

  /**
   * Commit a mode selection and assemble or release the runtime immediately.
   * @param agent - The agent to switch.
   * @param active - Whether FreeHand mode should be in force.
   * @returns What happened: `committed`, `queued`, or `noop`.
   */
  function setMode(agent, active) {
    const session = agent.session
    const current = stateOf(session).active
    if (current === active) {
      if (active) install(agent)
      return 'noop'
    }
    if (active) install(agent)
    else uninstall(agent)
    if (turnIsOpen(session)) {
      pending.set(session, active)
      return 'queued'
    }
    pending.delete(session)
    session.append(MODE_EVENT, { active })
    return 'committed'
  }

  /**
   * Human-readable state for `/freehand status` and the command's reply.
   * @param agent - The agent to describe.
   * @returns The multi-line status text.
   */
  function describe(agent) {
    const session = agent.session
    const state = stateOf(session)
    const opts = options()
    const lines = [`FreeHand mode is ${state.active ? 'on' : 'off'} for this session.`]
    if (!state.active) {
      lines.push('Run /freehand on to enter it.')
      return lines.join('\n')
    }
    lines.push(toolAvailable(agent)
      ? `Tools: ${TOOL}.`
      : `Tools: not narrowed (the routed executor does not expose \`${TOOL}\`).`)
    lines.push(`Prompt: ${opts.prompt === '' || opts.prompt === FREEHAND_PROMPT ? 'built-in' : 'configured override'}.`)
    lines.push(`AGENTS.md: ${opts.dropAgentInstructions ? 'dropped from new steps' : 'kept'}.`)
    if (state.turns > 0) {
      lines.push(meterLine(session, state.turns, opts))
    }
    return lines.join('\n')
  }

  /**
   * Handle `/freehand`.
   * @param agent - The invoking agent.
   * @param rawInput - Everything after the command name.
   * @returns A command result.
   */
  function run(agent, rawInput) {
    const argument = rawInput.trim().toLowerCase()
    if (argument === 'status') return { kind: 'success', text: describe(agent) }
    if (argument !== '' && argument !== 'on' && argument !== 'off') {
      return { kind: 'error', text: 'Usage: /freehand [on|off|status]' }
    }
    const active = argument === '' ? !stateOf(agent.session).active : argument === 'on'
    const outcome = setMode(agent, active)
    if (outcome === 'noop') {
      return { kind: 'success', text: `FreeHand mode is already ${active ? 'on' : 'off'}.` }
    }
    notify(agent, active
      ? 'The user switched this session to FreeHand mode: one bash tool and a minimal system prompt.'
      : 'The user switched this session back to the default mode.')
    const when = outcome === 'queued' ? ' (applies from the next step)' : ''
    const lines = [`FreeHand mode ${active ? 'on' : 'off'}${when}.`]
    if (active) {
      lines.push(toolAvailable(agent) ? `Tools: ${TOOL}.` : 'Tools: not narrowed on this route.')
    }
    return { kind: 'success', text: lines.join('\n') }
  }

  ctx.inject(['commands'], (commandCtx) => {
    commandCtx.commands.register({
      name: 'freehand',
      description: 'Enter or leave FreeHand minimal mode for this session',
      input: { hint: '[on|off|status]' },
      handler: ({ agent, rawInput }) => run(agent, rawInput),
    })
  })

  ctx.effect(() => ctx.on('agent/created', ({ agent }) => {
    if (stateOf(agent.session).active) install(agent)
  }), 'dsh-freehand: resume')
}
