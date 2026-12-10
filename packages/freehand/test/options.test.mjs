import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULTS, normalizeOptions } from '../lib/options.js'

test('normalizeOptions keeps the documented defaults', () => {
  const options = normalizeOptions(undefined)
  assert.equal(options.prompt, '')
  assert.deepEqual(options.allowedTools, ['bash'])
  assert.equal(options.showMeter, true)
  assert.equal(options.meterNote, true)
  assert.equal(options.dropAgentInstructions, true)
  assert.equal(options.priceInput, 0)
  assert.equal(options.priceCached, 0)
  assert.equal(options.priceOutput, 0)
  assert.equal(options.currency, 'USD')
  assert.deepEqual(options, DEFAULTS)
  assert.ok(Object.isFrozen(options))
})

test('normalizeOptions splits a comma-separated tool list and drops blanks', () => {
  assert.deepEqual(normalizeOptions({ allowedTools: 'bash, read ,,write' }).allowedTools, ['bash', 'read', 'write'])
  assert.deepEqual(normalizeOptions({ allowedTools: ['bash', ' bash ', '', 7] }).allowedTools, ['bash'])
  assert.deepEqual(normalizeOptions({ allowedTools: 'bash,bash' }).allowedTools, ['bash'])
  assert.deepEqual(normalizeOptions({ allowedTools: '' }).allowedTools, [])
})

test('normalizeOptions clamps prices and rejects unusable ones', () => {
  assert.equal(normalizeOptions({ priceInput: '1.5' }).priceInput, 1.5)
  assert.equal(normalizeOptions({ priceInput: -3 }).priceInput, 0)
  assert.equal(normalizeOptions({ priceInput: Number.NaN }).priceInput, 0)
  assert.equal(normalizeOptions({ priceCached: Number.POSITIVE_INFINITY }).priceCached, 0)
})

test('normalizeOptions trims the prompt and normalizes the currency', () => {
  assert.equal(normalizeOptions({ prompt: '  Custom prompt  ' }).prompt, 'Custom prompt')
  assert.equal(normalizeOptions({ prompt: 42 }).prompt, '')
  assert.equal(normalizeOptions({ currency: 'cny' }).currency, 'CNY')
  assert.equal(normalizeOptions({ currency: 'EUR' }).currency, 'USD')
})

test('normalizeOptions treats explicit false as off and anything else as on', () => {
  assert.equal(normalizeOptions({ showMeter: false }).showMeter, false)
  assert.equal(normalizeOptions({ meterNote: false }).meterNote, false)
  assert.equal(normalizeOptions({ dropAgentInstructions: false }).dropAgentInstructions, false)
  assert.equal(normalizeOptions({ showMeter: 'no' }).showMeter, true)
})
