/**
 * Session projection behind FreeHand mode.
 *
 * FreeHand mode is plugin-owned per-Session state, not an agent preset: DSH
 * refuses to switch a Session's preset once it has started a turn. The mode is
 * therefore committed to the Session log as a `freehand/mode` event and folded
 * here, so resume, fork, and the Web dock all read the same recorded state.
 *
 * The same fold accumulates the meter numbers. The registry only calls
 * `stateSchema.parse` / `viewSchema.parse` and compares successive `wire.view`
 * results with `Object.is`, so both schemas are dependency-free and return the
 * value they validated.
 */

/** Projection key; the Client reads it as `useProjection('freehand')`. */
export const PROJECTION_KEY = 'freehand'

/** Session event carrying the committed mode, whole-value replaced by the last one. */
export const MODE_EVENT = 'freehand/mode'

/**
 * @typedef {object} FreehandState
 * @property {boolean} active Whether FreeHand mode is in force from this point on.
 * @property {number} turns Turns started so far.
 * @property {number} inputTokens Cumulative uncached input tokens.
 * @property {number} cachedTokens Cumulative cache-read tokens.
 * @property {number} outputTokens Cumulative output tokens.
 * @property {number|null} startedAt Milliseconds of the first recorded event, if any.
 * @property {number|null} lastAt Milliseconds of the latest recorded event, if any.
 */

/** @returns {FreehandState} The state of a Session with no events yet. */
export function init() {
  return {
    active: false,
    turns: 0,
    inputTokens: 0,
    cachedTokens: 0,
    outputTokens: 0,
    startedAt: null,
    lastAt: null,
  }
}

/**
 * Coerce a Session event timestamp to milliseconds.
 * @param {unknown} value Event `time`, either epoch milliseconds or an ISO string.
 * @returns {number|null} Milliseconds, or null when unusable.
 */
function toMillis(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string') {
    const parsed = Date.parse(value)
    if (Number.isFinite(parsed)) return parsed
  }
  return null
}

/**
 * Read one usage field as a non-negative integer.
 * @param {object} usage Provider usage record.
 * @param {string} key Field name.
 * @returns {number} The count, or 0.
 */
function count(usage, key) {
  const value = usage?.[key]
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : 0
}

/**
 * Fold one committed Session event.
 *
 * Every event updates `lastAt`; only `turn/start`, `assistant/message`, and
 * `freehand/mode` change anything else. Returning the same reference tells the
 * registry this unit did no work.
 *
 * @param {FreehandState} state Current state.
 * @param {{ type: string, time?: unknown, data?: unknown }} event Committed Session event.
 * @returns {FreehandState} The next state, or `state` when unchanged.
 */
export function apply(state, event) {
  if (event === null || typeof event !== 'object' || typeof event.type !== 'string') return state
  const at = toMillis(event.time)
  const startedAt = state.startedAt ?? at
  const lastAt = at === null ? state.lastAt : Math.max(state.lastAt ?? at, at)
  const base = startedAt === state.startedAt && lastAt === state.lastAt ? state : { ...state, startedAt, lastAt }
  const data = event.data !== null && typeof event.data === 'object' ? event.data : undefined

  if (event.type === MODE_EVENT) {
    const active = data?.active === true
    return active === base.active ? base : { ...base, active }
  }

  if (event.type === 'turn/start') {
    const turn = Number.isInteger(data?.turn) && data.turn > 0 ? data.turn : base.turns + 1
    return turn === base.turns ? base : { ...base, turns: Math.max(base.turns, turn) }
  }

  if (event.type === 'assistant/message') {
    const usage = data?.usage
    if (usage === null || typeof usage !== 'object') return base
    const input = count(usage, 'inputTokens')
    const cached = Math.min(count(usage, 'cacheReadTokens'), input)
    const output = count(usage, 'outputTokens')
    if (input === 0 && output === 0 && cached === 0) return base
    // `inputTokens` already includes the cached prefix DSH reports separately;
    // the meter shows the uncached remainder beside the cached count.
    return {
      ...base,
      inputTokens: base.inputTokens + (input - cached),
      cachedTokens: base.cachedTokens + cached,
      outputTokens: base.outputTokens + output,
    }
  }

  return base
}

/**
 * Read the Client view of a state. Every value is a scalar, so the registry can
 * compare successive views with `Object.is`.
 * @param {FreehandState} state Current state.
 * @returns {FreehandState} The same values, detached.
 */
export function view(state) {
  return {
    active: state.active === true,
    turns: state.turns,
    inputTokens: state.inputTokens,
    cachedTokens: state.cachedTokens,
    outputTokens: state.outputTokens,
    startedAt: state.startedAt,
    lastAt: state.lastAt,
  }
}

/**
 * Build the minimal `{ parse }` schema the projection registry needs.
 * @param {string} label Schema name used in error messages.
 * @param {boolean} withTimestamps Whether `startedAt`/`lastAt` must be present.
 * @returns {{ parse(value: unknown): unknown }} The schema.
 */
function createStateSchema(label, withTimestamps) {
  return {
    parse(value) {
      if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        throw new TypeError(`${label} must be a plain object`)
      }
      if (typeof value.active !== 'boolean') throw new TypeError(`${label}.active must be a boolean`)
      for (const key of ['turns', 'inputTokens', 'cachedTokens', 'outputTokens']) {
        if (!Number.isInteger(value[key]) || value[key] < 0) {
          throw new TypeError(`${label}.${key} must be a non-negative integer`)
        }
      }
      if (withTimestamps) {
        for (const key of ['startedAt', 'lastAt']) {
          if (value[key] !== null && !Number.isFinite(value[key])) {
            throw new TypeError(`${label}.${key} must be a number or null`)
          }
        }
      }
      return value
    },
  }
}

const stateSchema = createStateSchema('freehand state', true)
const viewSchema = createStateSchema('freehand view', false)

/** Unit definition registered on the Host `sessionProjections` service. */
export const freehandProjectionDefinition = {
  key: PROJECTION_KEY,
  stateVersion: 1,
  stateSchema,
  init,
  apply,
  wire: {
    viewSchema,
    view,
  },
}
