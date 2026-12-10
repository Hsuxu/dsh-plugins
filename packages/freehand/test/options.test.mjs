import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULTS, normalizeOptions } from '../lib/options.js'

test('normalizeOptions keeps the documented defaults', () => {
  const options = normalizeOptions(undefined)
  assert.equal(options.prompt, '')
  assert.equal(options.showMeter, true)
  assert.equal(options.meterNote, true)
  assert.equal(options.meterStyle, 'compact')
  assert.equal(options.dropAgentInstructions, true)
  assert.equal(options.priceInput, 0)
  assert.equal(options.priceCached, 0)
  assert.equal(options.priceOutput, 0)
  assert.equal(options.currency, 'USD')
  assert.equal(options.maxCostUsd, 0)
  assert.equal(options.maxTurns, 0)
  assert.equal(options.contextWindowOverride, 0)
  assert.deepEqual(options, DEFAULTS)
  assert.equal('allowedTools' in options, false)
  assert.ok(Object.isFrozen(options))
})

test('normalizeOptions accepts only the two meter styles', () => {
  assert.equal(normalizeOptions({ meterStyle: 'wide' }).meterStyle, 'wide')
  assert.equal(normalizeOptions({ meterStyle: 'compact' }).meterStyle, 'compact')
  assert.equal(normalizeOptions({ meterStyle: 'block' }).meterStyle, 'compact')
  assert.equal(normalizeOptions({ meterStyle: 7 }).meterStyle, 'compact')
})

test('normalizeOptions clamps the budget and window fields', () => {
  assert.equal(normalizeOptions({ maxCostUsd: '2.5' }).maxCostUsd, 2.5)
  assert.equal(normalizeOptions({ maxCostUsd: -1 }).maxCostUsd, 0)
  assert.equal(normalizeOptions({ maxTurns: 12 }).maxTurns, 12)
  assert.equal(normalizeOptions({ maxTurns: 12.9 }).maxTurns, 12)
  assert.equal(normalizeOptions({ maxTurns: -4 }).maxTurns, 0)
  assert.equal(normalizeOptions({ contextWindowOverride: '131072' }).contextWindowOverride, 131_072)
  assert.equal(normalizeOptions({ contextWindowOverride: Number.NaN }).contextWindowOverride, 0)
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
