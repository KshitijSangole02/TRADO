// ─────────────────────────────────────────────────────────────────────────
// Backtesting — TradingView look-alike text helpers (pure, no React).
//
// TradingView draws its chart text (legend, watermark, time / price axis, crosshair label) with
// its own font stack, not the app's global font. The chart uses the same stack, so on Windows it
// renders in Trebuchet MS exactly like the reference screenshots.
// ─────────────────────────────────────────────────────────────────────────

export const TV_FONT = "-apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, Ubuntu, sans-serif"

/**
 * TradingView's interval text, from Trado's toolbar label (see aggregate.js → tfLabel):
 *   1m 5m 15m 45m → 1 5 15 45      1h 4h → 1h 4h      D W M → 1D 1W 1M      3D → 3D
 */
export function tvInterval(label = '') {
  const m = /^(\d{1,4})?([mhDWM])$/.exec(String(label))
  if (!m) return String(label)
  const n = m[1] ? +m[1] : 1
  const unit = m[2]
  if (unit === 'm') return n >= 60 && n % 60 === 0 ? `${n / 60}h` : String(n)
  if (unit === 'h') return `${n}h`
  return `${n}${unit}`
}

/** Where the candles come from — shown after the interval in the legend, as TradingView shows its exchange. */
export const dataSourceName = (spec) => (spec?.kind === 'crypto' ? 'Binance' : 'Dukascopy')