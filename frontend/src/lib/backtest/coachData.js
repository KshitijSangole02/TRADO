// ─────────────────────────────────────────────────────────────────────────
// AI Coach × Backtesting.
//
// Gives the Trado AI Coach real knowledge of the trader's backtesting: it loads every session
// and closed backtest trade, maps the trades into the journal shape the coach's chart builders
// already understand, and writes a deterministic fact sheet (sessions, results, best day / hour /
// forex session, discipline, improvement areas, progress over time). Gemini only narrates it.
//
// Time convention: a backtest replays HISTORICAL candles, so every time here is MARKET time (UTC) —
// the same convention as the weekday bars on a session's overview page. Weekdays and hours are
// therefore the market's, not "the day you happened to practise".
// ─────────────────────────────────────────────────────────────────────────
import * as api from './api'
import { getSpec } from './specs'
import { analyseSession } from './aiAnalysis'
import { buildTradeDigest, money } from '../coachDigest'
import { SESSIONS } from '../marketSessions'
import { isSessionOpen, CITIES } from '../forexHours'

const cityById = Object.fromEntries(CITIES.map(c => [c.id, c]))
const pct = (v, d = 0) => `${(Number(v) || 0).toFixed(d)}%`
const pfText = (v) => (v === Infinity ? 'infinite (no losing trades)' : Number.isFinite(v) ? v.toFixed(2) : 'n/a')

/** A Date whose LOCAL clock reads the UTC (market) clock of `sec`, so the coach's local-time weekday/hour logic yields market time. */
const marketDate = (sec) => {
  const d = new Date(sec * 1000)
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds())
}

/** Which of Sydney / Tokyo / London / New York were open at this instant (DST-correct, same model as Market Hours). */
export const openSessionsAt = (sec) => SESSIONS.filter(s => isSessionOpen(cityById[s.id], sec * 1000)).map(s => s.name)

/** The journal's three-way session key for a trade entered at `sec`: the latest-opening major session wins. */
function coachSessionKey(sec) {
  const open = openSessionsAt(sec)
  if (open.includes('New York')) return 'new_york'
  if (open.includes('London')) return 'london'
  if (open.includes('Tokyo') || open.includes('Sydney')) return 'asian'
  return 'off_hours'
}

/** Backtest trade → the journal trade shape the coach's charts and digest already work with. */
export function toCoachTrade(t, session) {
  return {
    id: `bt-${t.sessionId}-${t.id}`,
    status: 'closed',
    symbol: session?.symbol || '',
    side: t.side === 'sell' ? 'short' : 'long',
    pnl: t.pnl,
    strategy: session?.strategy || null,
    session: coachSessionKey(t.openedAt),
    backtest: session?.name || 'Backtest',
    opened_at: marketDate(t.openedAt).toISOString(),
    closed_at: marketDate(t.closedAt).toISOString(),
  }
}

/** Does this message talk about backtesting / replay practice? (English fast-path; the planner handles other languages.) */
export function mentionsBacktest(text = '') {
  return /back[\s-]?test|bt session|replay|paper[\s-]?trad|practice (session|trade)|simulat|manual test/i.test(text)
}

export async function loadBacktestForCoach(userId) {
  const [sessions, trades] = await Promise.all([api.listSessions(userId), api.listAllTrades(userId)])
  const byId = new Map(sessions.map(s => [s.id, s]))
  return {
    sessions, rawTrades: trades, loadedAt: Date.now(),
    trades: trades.map(t => toCoachTrade(t, byId.get(t.sessionId))).filter(t => t.symbol),
  }
}

const replayPct = (s) => {
  if (s.status === 'completed') return 100
  const a = new Date(s.start_at).getTime() / 1000, b = new Date(s.end_at).getTime() / 1000, c = Number(s.cursor_time)
  return c && b > a ? Math.max(0, Math.min(100, ((c - a) / (b - a)) * 100)) : 0
}
const range = (s) => `${String(s.start_at).slice(0, 10)} → ${String(s.end_at).slice(0, 10)}`

/**
 * The fact sheet for every backtest the trader has. Returns '' when there is nothing at all.
 * @param {{ sessions:Array, rawTrades:Array, trades:Array }} data  from loadBacktestForCoach
 */
export function buildBacktestDigest(data) {
  const { sessions = [], rawTrades = [], trades = [] } = data || {}
  if (!sessions.length) return ''
  const L = []
  const active = sessions.filter(s => s.status !== 'completed')
  const done = sessions.filter(s => s.status === 'completed')
  L.push(`SESSIONS: ${sessions.length} backtest session${sessions.length === 1 ? '' : 's'} — ${active.length} active (ongoing, not completed), ${done.length} completed. ${rawTrades.length} closed backtest trade${rawTrades.length === 1 ? '' : 's'} in total.`)
  L.push(active.length ? `ACTIVE / ONGOING NOW: ${active.map(s => `"${s.name}" (${s.symbol}, ${replayPct(s).toFixed(0)}% of its date range replayed)`).join('; ')}.` : 'ACTIVE / ONGOING NOW: none — every session is completed.')

  // ── per-session table with its own score ──
  const per = sessions.map(s => {
    const raw = rawTrades.filter(t => t.sessionId === s.id)
    const a = analyseSession({ trades: raw, startBalance: Number(s.start_balance) || 0, spec: getSpec(s.symbol), replayProgress: replayPct(s) / 100, openCount: 0 })
    return { s, raw, a }
  })
  L.push('PER SESSION (newest activity first):')
  per.slice(0, 14).forEach(({ s, raw, a }) => {
    const st = a.stats
    L.push(`  "${s.name}" — ${s.symbol}${s.strategy ? `, strategy "${s.strategy}"` : ''}, ${s.status === 'completed' ? 'completed' : 'active'}, ${range(s)}, start balance $${Number(s.start_balance).toLocaleString('en-US')}, leverage 1:${s.leverage}: ` +
      (raw.length
        ? `${raw.length} trades, net ${money(st.netPnl)} (${st.returnPct >= 0 ? '+' : ''}${st.returnPct.toFixed(1)}% return), win rate ${pct(st.winRate)}, PF ${pfText(st.profitFactor)}, max drawdown ${st.maxDrawdownPct.toFixed(1)}%` +
          (a.score ? `, AI score ${a.score.total}/100 (grade ${a.score.grade}: edge ${Math.round(a.score.parts.edge)}/25, risk control ${Math.round(a.score.parts.risk)}/25, discipline ${Math.round(a.score.parts.discipline)}/25, consistency ${Math.round(a.score.parts.consistency)}/25)` : ', too few trades to score') +
          (a.trend ? `, trend within the session: ${a.trend.direction}` : '')
        : 'no closed trades yet'))
  })
  if (per.length > 14) L.push(`  …and ${per.length - 14} older sessions not listed.`)

  if (!trades.length) { L.push('No closed backtest trades yet, so there are no results, best days or improvement areas to report.'); return L.join('\n') }

  // ── aggregated results across ALL backtest trades ──
  L.push('', 'ALL BACKTEST TRADES COMBINED (times are market time / UTC):')
  buildTradeDigest(trades, { timeNote: 'market time, UTC', sessionTitle: 'BY MARKET SESSION AT ENTRY (grouped like the journal: New York if it was open, else London if open, else Asian = Sydney/Tokyo, else off-hours)' }).forEach(l => L.push(l))

  // by exit reason + forex-session entry detail (DST-correct)
  const reasons = { tp: 'take profit', sl: 'stop loss', manual: 'closed manually', stopout: 'margin stop-out' }
  const rc = {}
  rawTrades.forEach(t => { const r = reasons[t.reason] ? t.reason : 'manual'; (rc[r] ||= { n: 0, pnl: 0 }); rc[r].n++; rc[r].pnl += t.pnl })
  L.push(`HOW TRADES ENDED: ${Object.entries(rc).map(([k, v]) => `${reasons[k]} ${v.n} (${money(v.pnl)})`).join('; ')}.`)

  const fx = {}
  rawTrades.forEach(t => openSessionsAt(t.openedAt).forEach(n => { (fx[n] ||= { n: 0, pnl: 0, w: 0 }); fx[n].n++; fx[n].pnl += t.pnl; if (t.pnl > 0) fx[n].w++ }))
  const none = rawTrades.filter(t => !openSessionsAt(t.openedAt).length)
  const fxLines = ['Sydney', 'Tokyo', 'London', 'New York'].filter(n => fx[n]).map(n => `${n} ${fx[n].n} trade${fx[n].n === 1 ? '' : 's'}, ${money(fx[n].pnl)}, win ${pct((fx[n].w / fx[n].n) * 100)}${fx[n].n < 5 ? ' (low sample)' : ''}`)
  if (none.length) fxLines.push(`outside all four sessions ${none.length} trade${none.length === 1 ? '' : 's'}, ${money(none.reduce((s, t) => s + t.pnl, 0))}`)
  L.push(`BY FOREX SESSION AT ENTRY (Sydney 7–16, Tokyo 9–18, London 8–17, New York 8–17 local time, daylight saving applied for each trade's date; sessions overlap so one trade can count in two): ${fxLines.join(' | ')}.`)

  // ── discipline & improvement areas (rule-based, same engine as the in-app AI Analysis card) ──
  const scored = per.filter(p => p.a.n >= 1)
  const sumN = scored.reduce((s, p) => s + p.a.n, 0)
  const wavg = (f) => (sumN ? scored.reduce((s, p) => s + (f(p.a) || 0) * p.a.n, 0) / sumN : 0)
  const rVals = scored.filter(p => p.a.discipline?.avgR != null)
  L.push(`DISCIPLINE: stop loss used on ${pct(wavg(a => a.discipline?.slUsePct))} of trades, take profit on ${pct(wavg(a => a.discipline?.tpUsePct))}, both set on ${pct(wavg(a => a.discipline?.plannedPct))}; ` +
    (rVals.length ? `average result ${(rVals.reduce((s, p) => s + p.a.discipline.avgR * p.a.n, 0) / rVals.reduce((s, p) => s + p.a.n, 0)).toFixed(2)}R on trades with a stop loss; ` : '') +
    `average largest-to-smallest position size ratio ${wavg(a => a.discipline?.sizeRatio).toFixed(1)}×.`)

  const flagMap = new Map()
  scored.forEach(p => p.a.flags.forEach(f => {
    if (f.severity === 'info') return
    const e = flagMap.get(f.id) || { f, sessions: [] }
    e.sessions.push(p.s.name); flagMap.set(f.id, e)
  }))
  const order = { high: 0, medium: 1, low: 2, positive: 3 }
  const flags = [...flagMap.values()].sort((a, b) => order[a.f.severity] - order[b.f.severity] || b.sessions.length - a.sessions.length)
  const improve = flags.filter(e => e.f.severity !== 'positive').slice(0, 6)
  const good = flags.filter(e => e.f.severity === 'positive').slice(0, 3)
  L.push(improve.length
    ? `IMPROVEMENT AREAS FOUND BY THE RULE ENGINE (severity — issue — evidence — sessions): ${improve.map(e => `[${e.f.severity}] ${e.f.title} — ${e.f.text} (${e.sessions.slice(0, 3).map(n => `"${n}"`).join(', ')}${e.sessions.length > 3 ? ' …' : ''})`).join(' || ')}`
    : 'IMPROVEMENT AREAS FOUND BY THE RULE ENGINE: none flagged yet.')
  if (good.length) L.push(`WHAT IS WORKING: ${good.map(e => `${e.f.title} — ${e.f.text}`).join(' || ')}`)

  // ── progress over time (sessions in the order they were started) ──
  const chrono = [...per].filter(p => p.a.n >= 3 && p.a.score).sort((x, y) => new Date(x.s.created_at) - new Date(y.s.created_at))
  if (chrono.length >= 2) {
    const mid = Math.floor(chrono.length / 2)
    const avg = (arr, f) => arr.reduce((s, p) => s + f(p), 0) / arr.length
    const a = chrono.slice(0, mid), b = chrono.slice(mid)
    const d = avg(b, p => p.a.score.total) - avg(a, p => p.a.score.total)
    L.push(`PROGRESS ACROSS SESSIONS (oldest → newest, AI score / win rate / PF): ${chrono.map(p => `"${p.s.name}" ${p.a.score.total} / ${pct(p.a.stats.winRate)} / ${pfText(p.a.stats.profitFactor)}`).join(' → ')}. Newer sessions average ${avg(b, p => p.a.score.total).toFixed(0)} vs ${avg(a, p => p.a.score.total).toFixed(0)} for older ones — ${d >= 5 ? 'improving' : d <= -5 ? 'declining' : 'roughly steady'}.`)
  } else {
    L.push('PROGRESS ACROSS SESSIONS: fewer than two sessions have 3+ closed trades, so there is nothing to compare across sessions yet (within-session trends are listed per session above).')
  }
  return L.join('\n')
}