// ─────────────────────────────────────────────────────────────────────────
// AI Coach — data digest (pure, no React, no network).
//
// The coach used to see only "N trades, win rate X, top pairs …" plus whatever chart the
// planner happened to draw, so a plain question like "which day is my best day?" had nothing
// to be answered from. This turns a trader's closed trades into a compact, fully deterministic
// fact sheet — totals, weekday / hour / session / symbol / strategy / direction breakdowns,
// streaks, monthly results and the latest trades — that is handed to Gemini alongside the
// question. Gemini only puts it into words; every number below is computed here.
//
// Works on the journal trade shape ({ status:'closed', pnl, opened_at, closed_at, symbol,
// side, strategy, session }). Backtesting trades are mapped into that shape first
// (lib/backtest/coachData.js), so one digest builder serves both.
// ─────────────────────────────────────────────────────────────────────────
import { sessionLabel } from './analytics'

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const LOW_SAMPLE = 5   // a bucket with fewer trades than this is flagged, so a 2-trade "best day" isn't oversold

export const money = (v) => {
  const n = Number(v) || 0
  const s = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return n < 0 ? `-$${s}` : `+$${s}`
}
const pct = (v, d = 0) => `${(Number(v) || 0).toFixed(d)}%`
const pf = (gp, gl) => (gl > 0 ? (gp / gl).toFixed(2) : gp > 0 ? 'infinite (no losing trades)' : 'n/a')
const dayStr = (d) => `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`

function agg(list) {
  let pnl = 0, gp = 0, gl = 0, wins = 0
  for (const t of list) {
    const p = Number(t.pnl) || 0
    pnl += p
    if (p > 0) { gp += p; wins++ } else if (p < 0) gl += -p
  }
  const n = list.length
  return { n, pnl, gp, gl, wins, losses: list.filter(t => (Number(t.pnl) || 0) < 0).length, winRate: n ? (wins / n) * 100 : 0 }
}

function group(list, keyFn) {
  const m = new Map()
  for (const t of list) {
    const k = keyFn(t)
    if (k == null) continue
    if (!m.has(k)) m.set(k, [])
    m.get(k).push(t)
  }
  return m
}

const row = (label, a) =>
  `${label}: ${a.n} trade${a.n === 1 ? '' : 's'}, P&L ${money(a.pnl)}, win rate ${pct(a.winRate)}, PF ${pf(a.gp, a.gl)}${a.n < LOW_SAMPLE ? ' (low sample)' : ''}`

/**
 * @param {Array} trades   journal-shaped closed trades
 * @param {{ timeNote?: string }} opts
 * @returns {string[]} lines
 */
export function buildTradeDigest(trades = [], { timeNote = '', sessionTitle = 'BY MARKET SESSION' } = {}) {
  const closed = trades
    .filter(t => t && t.pnl != null && t.closed_at && !isNaN(new Date(t.closed_at)))
    .sort((a, b) => new Date(a.closed_at) - new Date(b.closed_at))
  if (!closed.length) return ['No closed trades.']

  const out = []
  const total = agg(closed)
  const wins = closed.filter(t => t.pnl > 0), losses = closed.filter(t => t.pnl < 0)
  const avgWin = wins.length ? total.gp / wins.length : 0
  const avgLoss = losses.length ? total.gl / losses.length : 0
  const first = new Date(closed[0].closed_at), last = new Date(closed[closed.length - 1].closed_at)

  // streaks
  let best = 0, worst = 0, cur = 0
  for (const t of closed) {
    if (t.pnl > 0) cur = cur > 0 ? cur + 1 : 1
    else if (t.pnl < 0) cur = cur < 0 ? cur - 1 : -1
    else cur = 0
    best = Math.max(best, cur); worst = Math.min(worst, cur)
  }
  const bestT = closed.reduce((a, b) => (b.pnl > a.pnl ? b : a))
  const worstT = closed.reduce((a, b) => (b.pnl < a.pnl ? b : a))
  const holds = closed.map(t => (t.opened_at ? (new Date(t.closed_at) - new Date(t.opened_at)) / 60000 : null)).filter(v => v != null && v >= 0)

  out.push(`OVERALL: ${total.n} closed trades from ${dayStr(first)} to ${dayStr(last)}. Net P&L ${money(total.pnl)}, win rate ${pct(total.winRate, 1)} (${wins.length}W / ${losses.length}L), profit factor ${pf(total.gp, total.gl)}, expectancy ${money(total.pnl / total.n)} per trade, average win ${money(avgWin)}, average loss ${money(-avgLoss)}${avgLoss > 0 ? ` (payoff ratio ${(avgWin / avgLoss).toFixed(2)})` : ''}.`)
  out.push(`EXTREMES: best trade ${money(bestT.pnl)} (${bestT.symbol || '?'}, ${dayStr(new Date(bestT.closed_at))}); worst trade ${money(worstT.pnl)} (${worstT.symbol || '?'}, ${dayStr(new Date(worstT.closed_at))}); longest win streak ${best}; longest loss streak ${Math.abs(worst)}; currently on a ${cur > 0 ? `${cur}-trade win streak` : cur < 0 ? `${Math.abs(cur)}-trade losing streak` : 'neutral streak'}${holds.length ? `; average hold ${holds.reduce((s, n) => s + n, 0) / holds.length < 90 ? `${Math.round(holds.reduce((s, n) => s + n, 0) / holds.length)} min` : `${(holds.reduce((s, n) => s + n, 0) / holds.length / 60).toFixed(1)} h`}` : ''}.`)

  // weekday
  const byDay = group(closed, t => new Date(t.closed_at).getDay())
  const dayRows = [1, 2, 3, 4, 5, 6, 0].filter(d => byDay.has(d)).map(d => ({ d, a: agg(byDay.get(d)) }))
  if (dayRows.length) {
    out.push(`BY WEEKDAY (day the trade closed${timeNote ? `, ${timeNote}` : ''}):`)
    dayRows.forEach(({ d, a }) => out.push(`  ${row(WEEKDAYS[d], a)}`))
    const ranked = [...dayRows].sort((x, y) => y.a.pnl - x.a.pnl)
    if (ranked.length > 1) out.push(`  → Best weekday by P&L: ${WEEKDAYS[ranked[0].d]} (${money(ranked[0].a.pnl)}); worst: ${WEEKDAYS[ranked[ranked.length - 1].d]} (${money(ranked[ranked.length - 1].a.pnl)}).`)
    const byWr = [...dayRows].filter(r => r.a.n >= 3).sort((x, y) => y.a.winRate - x.a.winRate)
    if (byWr.length > 1) out.push(`  → Best weekday by win rate (min 3 trades): ${WEEKDAYS[byWr[0].d]} (${pct(byWr[0].a.winRate)}); worst: ${WEEKDAYS[byWr[byWr.length - 1].d]} (${pct(byWr[byWr.length - 1].a.winRate)}).`)
    const missing = [1, 2, 3, 4, 5].filter(d => !byDay.has(d)).map(d => WEEKDAYS[d])
    if (missing.length) out.push(`  → No trades closed on: ${missing.join(', ')}.`)
  }

  // hour of day
  const byHour = group(closed, t => new Date(t.closed_at).getHours())
  const hourRows = [...byHour.entries()].map(([h, l]) => ({ h, a: agg(l) })).filter(r => r.a.n >= 2).sort((x, y) => y.a.pnl - x.a.pnl)
  if (hourRows.length >= 2) {
    const hr = ({ h, a }) => row(`${String(h).padStart(2, '0')}:00–${String(h).padStart(2, '0')}:59`, a)
    const bestH = hourRows.slice(0, 3)
    const worstH = hourRows.slice(3).slice(-3).reverse()   // never repeats an hour already listed as best
    out.push(`BY HOUR OF DAY (hour the trade closed${timeNote ? `, ${timeNote}` : ''}; hours with 2+ trades): best ${bestH.map(hr).join(' | ')}${worstH.length ? `; worst ${worstH.map(hr).join(' | ')}` : ''}.`)
  }

  // session / symbol / strategy / direction
  const dimBlock = (title, map, limit = 8) => {
    const rows = [...map.entries()].map(([k, l]) => ({ k, a: agg(l) })).sort((x, y) => y.a.n - x.a.n).slice(0, limit)
    if (!rows.length) return
    out.push(`${title}:`)
    rows.forEach(r => out.push(`  ${row(r.k, r.a)}`))
  }
  dimBlock(sessionTitle, group(closed, t => (t.session ? sessionLabel(t.session) : null)))
  dimBlock('BY SYMBOL', group(closed, t => t.symbol || null))
  dimBlock('BY STRATEGY', group(closed, t => (t.strategy && String(t.strategy).trim()) || null))
  dimBlock('BY DIRECTION', group(closed, t => (String(t.side || '').toLowerCase().match(/short|sell/) ? 'Short' : 'Long')))

  // months
  const byMonth = group(closed, t => { const d = new Date(t.closed_at); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` })
  const months = [...byMonth.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-6)
  if (months.length) out.push(`MONTHLY: ${months.map(([k, l]) => { const a = agg(l); const [y, m] = k.split('-'); return `${MONTHS[+m - 1]} ${y} ${money(a.pnl)} (${a.n} trades, ${pct(a.winRate)} win)` }).join('; ')}.`)

  // latest trades
  out.push(`LATEST ${Math.min(8, closed.length)} TRADES (newest first): ${closed.slice(-8).reverse().map(t => `${dayStr(new Date(t.closed_at)).replace(/, \d{4}/, '')} ${t.symbol || '?'} ${String(t.side || '').toLowerCase().match(/short|sell/) ? 'short' : 'long'} ${money(t.pnl)}`).join('; ')}.`)
  return out
}