import test from 'node:test'
import assert from 'node:assert/strict'
import { FREEHAND_PROMPT, buildPrompt, wordCount } from '../lib/prompt.js'
import { normalizeOptions } from '../lib/options.js'

test('the built-in prompt stays in FreeHand\'s ~200-word budget', () => {
  const words = wordCount(FREEHAND_PROMPT)
  assert.ok(words > 100, 'prompt is suspiciously short: ' + words)
  assert.ok(words < 240, 'prompt drifted past the budget: ' + words)
})

test('the built-in prompt states the three FreeHand properties', () => {
  assert.match(FREEHAND_PROMPT, /Tool: bash/)
  assert.match(FREEHAND_PROMPT, /\[harness\]|harness appends one line/u)
  assert.match(FREEHAND_PROMPT, /reply without calling a tool/u)
})

test('the built-in prompt promises nothing DSH cannot do', () => {
  // FreeHand lets the model edit transcript.json; DSH has no such API, so the
  // adapted prompt must not claim an editable transcript.
  assert.doesNotMatch(FREEHAND_PROMPT, /transcript\.json|edit (your|the) context|whenever you like/u)
})

test('buildPrompt falls back to the built-in prompt for a blank override', () => {
  assert.equal(buildPrompt(normalizeOptions({})), FREEHAND_PROMPT)
  assert.equal(buildPrompt(normalizeOptions({ prompt: '   ' })), FREEHAND_PROMPT)
  assert.equal(buildPrompt(undefined), FREEHAND_PROMPT)
})

test('buildPrompt returns a configured override whole', () => {
  assert.equal(buildPrompt({ prompt: 'Only this.' }), 'Only this.')
  assert.equal(buildPrompt(normalizeOptions({ prompt: ' One bash tool. ' })), 'One bash tool.')
})
