import test from 'node:test'
import assert from 'node:assert/strict'
import { computeCost, formatCost, formatMeterLine, groupTokens } from '../lib/meter.js'
import { normalizeOptions } from '../lib/options.js'

const priced = normalizeOptions({ priceInput: 1, priceCached: 0.1, priceOutput: 2, currency: 'USD' })

/** One turn's numbers used by the line tests. */
const metrics = {
  turn: 7,
  contextTokens: 41_203,
  contextWindow: 131_072,
  inputTokens: 88_410,
  cachedTokens: 71_200,
  outputTokens: 9_332,
  elapsedMs: 6.3 * 60_000,
}

test('groupTokens groups with commas and floors junk to zero', () => {
  assert.equal(groupTokens(0), '0')
  assert.equal(groupTokens(999), '999')
  assert.equal(groupTokens(41_203), '41,203')
  assert.equal(groupTokens(1_234_567), '1,234,567')
  assert.equal(groupTokens(-5), '0')
  assert.equal(groupTokens(Number.NaN), '0')
})

test('computeCost prices uncached, cached, and output tokens per million', () => {
  const cost = computeCost(metrics, priced)
  assert.equal(Number(cost.toFixed(6)), Number(((88_410 * 1 + 71_200 * 0.1 + 9_332 * 2) / 1e6).toFixed(6)))
  assert.equal(computeCost(metrics, normalizeOptions({})), 0)
})

test('formatCost keeps sub-cent amounts readable and picks the symbol', () => {
  assert.equal(formatCost(0.42, 'USD'), '$0.42')
  assert.equal(formatCost(0.0042, 'USD'), '$0.0042')
  assert.equal(formatCost(12.5, 'CNY'), '\u00A512.50')
  assert.equal(formatCost(1, 'EUR'), '$1.00')
})

test('formatMeterLine matches FreeHand\'s shape when the window and prices are known', () => {
  assert.equal(
    formatMeterLine(metrics, priced),
    '[harness] turn 7 | context 41,203 / 131,072 tokens | total in 88,410 (cached 71,200) out 9,332 | $0.11 | 6.3 min elapsed',
  )
})

test('formatMeterLine omits an unknown window', () => {
  assert.equal(
    formatMeterLine({ ...metrics, contextWindow: undefined }, normalizeOptions({})),
    '[harness] turn 7 | context 41,203 tokens | total in 88,410 (cached 71,200) out 9,332 | 6.3 min elapsed',
  )
})

test('formatMeterLine hides cost while every price is zero', () => {
  const line = formatMeterLine(metrics, normalizeOptions({}))
  assert.doesNotMatch(line, /\$|\u00A5/u)
})

test('formatMeterLine clamps an unusable turn and elapsed time', () => {
  const line = formatMeterLine({ ...metrics, turn: 0, elapsedMs: -10 }, normalizeOptions({}))
  assert.match(line, /^\[harness\] turn 1 \|/u)
  assert.match(line, /0\.0 min elapsed$/u)
})

test('a turn budget adds the limit to the turn counter and warns at it', () => {
  const limited = normalizeOptions({ maxTurns: 10 })
  assert.match(formatMeterLine(metrics, limited), /^\[harness\] turn 7\/10 \|/u)
  assert.doesNotMatch(formatMeterLine(metrics, limited), /turn limit reached/u)

  const atLimit = formatMeterLine({ ...metrics, turn: 10 }, limited)
  assert.match(atLimit, /turn 10\/10 \|/u)
  assert.match(atLimit, /\| ! turn limit reached \|/u)
})

test('a cost budget warns once the estimated cost passes it', () => {
  const bounded = normalizeOptions({ priceInput: 1, priceCached: 0.1, priceOutput: 2, maxCostUsd: 0.1 })
  const line = formatMeterLine(metrics, bounded)
  assert.match(line, /\$0\.11 \| ! over budget \$0\.11\/\$0\.10 \|/u)

  const loose = normalizeOptions({ priceInput: 1, priceCached: 0.1, priceOutput: 2, maxCostUsd: 1 })
  assert.doesNotMatch(formatMeterLine(metrics, loose), /over budget/u)
})
