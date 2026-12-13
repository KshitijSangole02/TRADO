// ─────────────────────────────────────────────────────────────────────────
// Forex market sessions for the backtest workspace — "jump to a session".
//
// Uses exactly the same session model as Tools → Forex Market Hours and the News page
// (lib/marketSessions.js + lib/forexHours.js): each session runs in its own city's local
// business hours, Mon–Fri by that city's own calendar, and the browser's IANA time-zone database
// applies daylight saving for the date being asked about. Because a backtest replays HISTORY, every
// time here is worked out for the replay clock's date, never today's — so a January replay uses
// Sydney's summer time (AEDT) and London's winter time (GMT), a July replay the opposite.
// Public holidays and individual broker hours are not modelled.
// ─────────────────────────────────────────────────────────────────────────
import { SESSIONS, zonedParts, zonedWallTimeToUtc } from '../marketSessions'
import { zoneAbbr, clockText } from '../forexHours'

const DAY_MS = 86400000

/** All session windows (real UTC instants, ms) whose local date is within the given range of days around `ts`. */
function windowsAround(city, tsMs, back = 4, fwd = 6) {
  const p = zonedParts(tsMs, city.tz)
  const out = []
  for (let off = -back; off <= fwd; off++) {
    const dt = new Date(Date.UTC(p.year, p.month - 1, p.day + off))
    const wd = dt.getUTCDay()
    if (wd === 0 || wd === 6) continue
    const y = dt.getUTCFullYear(), m = dt.getUTCMonth(), d = dt.getUTCDate()
    out.push({
      open: zonedWallTimeToUtc(y, m, d, city.open, 0, city.tz).getTime(),
      close: zonedWallTimeToUtc(y, m, d, city.close, 0, city.tz).getTime(),
    })
  }
  return out.sort((a, b) => a.open - b.open)
}

/** "3h 20m" / "45m" */
function span(ms) {
  const mins = Math.max(0, Math.round(ms / 60000))
  const h = Math.floor(mins / 60), m = mins % 60
  return h ? `${h}h${m ? ` ${m}m` : ''}` : `${m}m`
}

/**
 * One row per session, evaluated at the replay clock `nowSec` (UTC seconds).
 *  - open / statusText   : is it open at that moment, and when it closes / next opens
 *  - hours               : the session's local hours for that date, with the real zone name (AEDT, BST, EST…)
 *  - prevOpen / nextOpen : the open instants (UTC seconds) just before / after the replay clock — the jump targets
 */
export function sessionRows(nowSec, is24h) {
  const nowMs = nowSec * 1000
  return SESSIONS.map(city => {
    const wins = windowsAround(city, nowMs)
    const current = wins.find(w => w.open <= nowMs && nowMs < w.close) || null
    const next = wins.find(w => w.open > nowMs) || null
    const prev = [...wins].reverse().find(w => w.open < nowMs) || null
    const shown = current || next || prev
    return {
      id: city.id, name: city.name, color: city.color, tz: city.tz,
      open: !!current,
      statusText: current
        ? `Open · closes in ${span(current.close - nowMs)}`
        : next ? `Closed · opens in ${span(next.open - nowMs)}` : 'Closed',
      hours: shown
        ? `${clockText(shown.open, city.tz, is24h)} – ${clockText(shown.close, city.tz, is24h)} ${zoneAbbr(shown.open, city.tz)}`
        : '',
      prevOpen: prev ? Math.floor(prev.open / 1000) : null,
      nextOpen: next ? Math.floor(next.open / 1000) : null,
    }
  })
}