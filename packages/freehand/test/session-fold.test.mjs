import test from 'node:test'
import assert from 'node:assert/strict'
import { apply, freehandProjectionDefinition, init, view } from '../lib/session-fold.js'

/** Fold a list of events from an empty state. */
const fold = (events) => {
  let state = init()
  for (const event of events) state = apply(state, event)
  return state
}

test('the projection declares the Client-readable key and schema', () => {
  assert.equal(freehandProjectionDefinition.key, 'freehand')
  assert.equal(freehandProjectionDefinition.stateVersion, 1)
  assert.equal(typeof freehandProjectionDefinition.wire.view, 'function')
  assert.doesNotThrow(() => freehandProjectionDefinition.stateSchema.parse(init()))
})

test('init describes a session that has done nothing yet', () => {
  assert.deepEqual(init(), {
    active: false,
    turns: 0,
    inputTokens: 0,
    cachedTokens: 0,
    outputTokens: 0,
    startedAt: null,
    lastAt: null,
  })
})

test('freehand/mode replaces the whole mode', () => {
  assert.equal(fold([{ type: 'freehand/mode', time: 1, data: { active: true } }]).active, true)
  assert.equal(fold([
    { type: 'freehand/mode', time: 1, data: { active: true } },
    { type: 'freehand/mode', time: 2, data: { active: false } },
  ]).active, false)
})

test('turn/start counts turns and records the first and last timestamps', () => {
  const state = fold([
    { type: 'turn/start', time: 1_000, data: { turn: 1 } },
    { type: 'user/message', time: 1_100, data: {} },
    { type: 'turn/start', time: 2_000, data: { turn: 2 } },
  ])
  assert.equal(state.turns, 2)
  assert.equal(state.startedAt, 1_000)
  assert.equal(state.lastAt, 2_000)
})

test('assistant usage accumulates uncached, cached, and output tokens', () => {
  const state = fold([
    { type: 'assistant/message', time: 1, data: { usage: { inputTokens: 1_000, cacheReadTokens: 800, outputTokens: 100 } } },
    { type: 'assistant/message', time: 2, data: { usage: { inputTokens: 500, cacheReadTokens: 0, outputTokens: 50 } } },
  ])
  assert.equal(state.inputTokens, 700)
  assert.equal(state.cachedTokens, 800)
  assert.equal(state.outputTokens, 150)
})

test('assistant messages without usage keep the totals', () => {
  const before = fold([{ type: 'assistant/message', time: 1, data: { usage: { inputTokens: 10, outputTokens: 2 } } }])
  const after = apply(before, { type: 'assistant/message', time: 2, data: {} })
  assert.equal(after.inputTokens, 10)
  assert.equal(after.outputTokens, 2)
})

test('unrelated events only move lastAt', () => {
  const state = fold([{ type: 'tool/call', time: 500, data: {} }])
  assert.equal(state.lastAt, 500)
  assert.equal(state.turns, 0)
})

test('an unusable event returns the same reference', () => {
  const state = init()
  assert.equal(apply(state, null), state)
  assert.equal(apply(state, {}), state)
  assert.equal(apply(state, { type: 'turn/start', time: 1, data: { turn: 1 } }).turns, 1)
})

test('view is a detached scalar copy the Client can compare', () => {
  const state = fold([
    { type: 'freehand/mode', time: 1, data: { active: true } },
    { type: 'turn/start', time: 2, data: { turn: 1 } },
  ])
  const snapshot = view(state)
  assert.deepEqual(snapshot, state)
  assert.notEqual(snapshot, state)
  assert.doesNotThrow(() => freehandProjectionDefinition.wire.viewSchema.parse(snapshot))
})

test('schemas reject malformed states', () => {
  assert.throws(() => freehandProjectionDefinition.stateSchema.parse({ ...init(), active: 'yes' }))
  assert.throws(() => freehandProjectionDefinition.stateSchema.parse({ ...init(), turns: -1 }))
  assert.throws(() => freehandProjectionDefinition.stateSchema.parse({ ...init(), lastAt: 'now' }))
  assert.doesNotThrow(() => freehandProjectionDefinition.wire.viewSchema.parse({
    active: false, turns: 0, inputTokens: 0, cachedTokens: 0, outputTokens: 0,
  }))
})
