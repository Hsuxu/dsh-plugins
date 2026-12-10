/**
 * Configuration of one FreeHand mode, detached from the reactive Config object.
 *
 * The plugin reads its settings through `config.<field>.get()` on every use, so
 * a `.volatile()` save applies to the next turn without reloading the row. This
 * module turns one such read into a plain, validated, frozen value; it has no
 * dependency on DSH or Schemastery so the package tests can exercise it directly.
 */

/** Built-in defaults; also the fallback for a raw YAML row that omits a key. */
export const DEFAULTS = Object.freeze({
  prompt: '',
  allowedTools: Object.freeze(['bash']),
  showMeter: true,
  meterNote: true,
  dropAgentInstructions: true,
  priceInput: 0,
  priceCached: 0,
  priceOutput: 0,
  currency: 'USD',
})

/** Currencies the meter can render. */
const CURRENCIES = new Set(['USD', 'CNY'])

/**
 * Coerce one price field: a finite, non-negative USD-per-million-token number.
 * @param {unknown} value Raw value.
 * @returns {number} The normalized price, or 0 when the value is unusable.
 */
function normalizePrice(value) {
  const price = typeof value === 'string' ? Number(value) : value
  return typeof price === 'number' && Number.isFinite(price) && price > 0 ? price : 0
}

/**
 * Coerce the allowed-tool list: non-empty trimmed names, deduplicated, in order.
 * Accepts the Config's comma-separated string, or an array from a raw YAML row.
 * @param {unknown} value Raw value.
 * @returns {readonly string[]} The normalized list.
 */
function normalizeTools(value) {
  const source = typeof value === 'string'
    ? value.split(',')
    : Array.isArray(value) ? value : DEFAULTS.allowedTools
  const names = []
  for (const entry of source) {
    if (typeof entry !== 'string') continue
    const name = entry.trim()
    if (name !== '' && !names.includes(name)) names.push(name)
  }
  return Object.freeze(names)
}

/**
 * Normalize one read of the plugin Config.
 *
 * @param {object|undefined} raw Raw values, typically `{ field: config.field.get() }`.
 * @returns {Readonly<typeof DEFAULTS>} A detached, validated configuration.
 */
export function normalizeOptions(raw) {
  const source = raw === null || typeof raw !== 'object' ? {} : raw
  const prompt = typeof source.prompt === 'string' ? source.prompt.trim() : ''
  const currency = typeof source.currency === 'string' && CURRENCIES.has(source.currency.toUpperCase())
    ? source.currency.toUpperCase()
    : DEFAULTS.currency
  return Object.freeze({
    prompt,
    allowedTools: normalizeTools(source.allowedTools),
    showMeter: source.showMeter !== false,
    meterNote: source.meterNote !== false,
    dropAgentInstructions: source.dropAgentInstructions !== false,
    priceInput: normalizePrice(source.priceInput),
    priceCached: normalizePrice(source.priceCached),
    priceOutput: normalizePrice(source.priceOutput),
    currency,
  })
}

/**
 * Whether the configured price table can price a turn at all.
 * @param {Readonly<typeof DEFAULTS>} options Normalized configuration.
 * @returns {boolean} True when at least one price is non-zero.
 */
export function hasPricing(options) {
  return options.priceInput > 0 || options.priceCached > 0 || options.priceOutput > 0
}
