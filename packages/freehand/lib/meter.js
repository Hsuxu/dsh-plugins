/**
 * Formatting for the FreeHand meter: the model-visible `[harness]` line and the
 * numbers the Web dock renders.
 *
 * FreeHand appends `[harness] turn N | context X / W tokens | total in … out …
 * | $… | … min elapsed` after every turn. DSH has no per-turn accumulator the
 * plugin can append to, so the same line is computed at the first step of the
 * next turn from the session projection and injected as a user-role notice. The
 * numbers are identical; only the moment differs.
 *
 * No DSH dependency: the whole module is a pure function of its arguments so the
 * package tests can pin the exact text.
 */
import { hasPricing } from './options.js'

/** Currency symbols the meter renders. */
const SYMBOLS = { USD: '$', CNY: '\u00A5' }
/**
 * Group an integer with commas, independently of the process locale.
 * @param {number} value Token count.
 * @returns {string} The grouped number, or `0` for an unusable value.
 */
export function groupTokens(value) {
  const count = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0
  return String(count).replace(/\B(?=(\d{3})+(?!\d))/gu, ',')
}

/**
 * Price the cumulative usage the projection folded.
 *
 * @param {{ inputTokens: number, cachedTokens: number, outputTokens: number }} usage Current usage.
 * @param {{ priceInput: number, priceCached: number, priceOutput: number }} options Normalized configuration.
 * @returns {number} Estimated cost, in the configured currency.
 */
export function computeCost(usage, options) {
  const input = Number.isFinite(usage?.inputTokens) ? Math.max(0, usage.inputTokens) : 0
  const cached = Number.isFinite(usage?.cachedTokens) ? Math.max(0, usage.cachedTokens) : 0
  const output = Number.isFinite(usage?.outputTokens) ? Math.max(0, usage.outputTokens) : 0
  // Prices are quoted per million tokens; cached input is reported separately
  // and priced at its own rate, so it is not subtracted from the input count.
  return (input * options.priceInput + cached * options.priceCached + output * options.priceOutput) / 1_000_000
}

/**
 * Render a cost with a currency symbol, keeping sub-cent amounts readable.
 * @param {number} cost Cost in the configured currency.
 * @param {string} currency Currency code.
 * @returns {string} For example `$0.42` or `$0.0042`.
 */
export function formatCost(cost, currency) {
  const symbol = SYMBOLS[currency] ?? SYMBOLS.USD
  const digits = cost > 0 && cost < 0.01 ? 4 : 2
  return symbol + cost.toFixed(digits)
}

/**
 * Build the model-visible meter line.
 *
 * @param {object} metrics One turn's numbers.
 * @param {number} metrics.turn 1-based turn number the line describes.
 * @param {number} metrics.contextTokens Tokens the conversation currently occupies.
 * @param {number} [metrics.contextWindow] Routed model's context capacity, when known.
 * @param {number} metrics.inputTokens Cumulative uncached input tokens.
 * @param {number} metrics.cachedTokens Cumulative cache-read tokens.
 * @param {number} metrics.outputTokens Cumulative output tokens.
 * @param {number} metrics.elapsedMs Wall-clock time since the first turn started.
 * @param {object} options Normalized configuration.
 * @returns {string} The `[harness]` line, without a trailing newline.
 */
export function formatMeterLine(metrics, options) {
  const turn = Number.isFinite(metrics?.turn) ? Math.max(1, Math.round(metrics.turn)) : 1
  const maxTurns = Number.isFinite(options?.maxTurns) && options.maxTurns > 0 ? Math.floor(options.maxTurns) : 0
  const context = Number.isFinite(metrics?.contextWindow) && metrics.contextWindow > 0
    ? `context ${groupTokens(metrics.contextTokens)} / ${groupTokens(metrics.contextWindow)} tokens`
    : `context ${groupTokens(metrics?.contextTokens)} tokens`
  const tokens = `total in ${groupTokens(metrics?.inputTokens)}`
    + ` (cached ${groupTokens(metrics?.cachedTokens)})`
    + ` out ${groupTokens(metrics?.outputTokens)}`
  const elapsedMs = Number.isFinite(metrics?.elapsedMs) ? Math.max(0, metrics.elapsedMs) : 0
  const elapsed = `${(elapsedMs / 60_000).toFixed(1)} min elapsed`
  const parts = [maxTurns > 0 ? `turn ${turn}/${maxTurns}` : `turn ${turn}`, context, tokens]
  if (hasPricing(options)) {
    const cost = computeCost(metrics, options)
    parts.push(formatCost(cost, options.currency))
    if (options.maxCostUsd > 0 && cost > options.maxCostUsd) {
      parts.push(`! over budget ${formatCost(cost, options.currency)}/${formatCost(options.maxCostUsd, options.currency)}`)
    }
  }
  if (maxTurns > 0 && turn >= maxTurns) parts.push('! turn limit reached')
  parts.push(elapsed)
  return `[harness] ${parts.join(' | ')}`
}
