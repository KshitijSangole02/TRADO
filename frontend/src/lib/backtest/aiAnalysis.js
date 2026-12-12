// ─────────────────────────────────────────────────────────────────────────
// Backtesting — AI analysis facts (pure, no React, no network).
//
// Same principle as the rest of Trado: every number, score and flag here is computed
// deterministically from the session's closed trades. Gemini is only ever handed the
// finished facts (see POST /api/ai/backtest-analysis) and asked to put them into words —
// it never calculates, scores or decides anything.
//
// trade: { side, lots, entry, exit, sl, tp, openedAt, closedAt, pnl, reason }
// ─────────────────────────────────────────────────────────────────────────

import { computeStats } from './stats'
import { projectPnl } from './engine'

export const MIN_FOR_SCORE = 3          // below this there is nothing honest to score
export const MEANINGFUL_SAMPLE = 30     // the usual "statistically useful" milestone

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n))
const avg = (xs) => (xs.length ? xs.reduce((s, n) => s + n, 0) / xs.length : 0)
const round = (n, d = 2) => (Number.isFinite(n) ? Number(n.toFixed(d)) : 0)

export function sampleLabel(n) {
  if (n < 10) return { key: 'early', label: 'Too early to judge', color: '#F59E0B' }
  if (n < MEANINGFUL_SAMPLE) return { key: 'building', label: 'Building a sample', color: '#3B82F6' }
  if (n < 100) return { key: 'useful', label: 'Meaningful sample', color: '#22C55E' }
  return { key: 'solid', label: 'Solid sample', color: '#22C55E' }
}

/** Dollars risked on a trade = distance to its stop loss, priced by the engine. null when no stop loss was set. */
function riskUsd(spec, t) {
  if (t.sl == null || !(t.sl > 0)) return null
  const r = Math.abs(projectPnl(spec, { side: t.side, lots: t.lots, entry: t.entry }, t.sl))
  return r > 0 ? r : null
}

/** Enrich closed trades with risk, R-multiple and the balance they were opened with. */
function enrich(spec, trades, startBalance) {
  const sorted = [...trades].sort((a, b) => a.closedAt - b.closedAt)
  let bal = startBalance
  return sorted.map((t) => {
    const risk = riskUsd(spec, t)
    const out = { ...t, risk, r: risk ? t.pnl / risk : null, riskPct: risk && bal > 0 ? (risk / bal) * 100 : null }
    bal += t.pnl
    return out
  })
}

function sizing(list) {
  const lots = list.map(t => t.lots).filter(n => n > 0)
  if (lots.length < 2) return { ratio: 1, afterLoss: null, afterWin: null }
  const ratio = Math.max(...lots) / Math.min(...lots)
  // average size of a trade that came straight after a loss / after a win
  const afterLoss = [], afterWin = []
  for (let i = 1; i < list.length; i++) (list[i - 1].pnl < 0 ? afterLoss : list[i - 1].pnl > 0 ? afterWin : []).push(list[i].lots)
  return { ratio, afterLoss: afterLoss.length >= 3 ? avg(afterLoss) : null, afterWin: afterWin.length >= 3 ? avg(afterWin) : null }
}

/** The four score components, each 0–25. Pure function of the (prefix of) trades. */
function scoreOf(list, stats) {
  const n = list.length
  const withSl = list.filter(t => t.sl != null)
  const slUse = n ? withSl.length / n : 0
  const pf = stats.profitFactor === Infinity ? 3 : stats.profitFactor

  // Edge — is the strategy making money after losses are counted?
  const edgePf = pf >= 2 ? 17 : pf >= 1.5 ? 14 : pf >= 1.2 ? 11 : pf >= 1 ? 7 : clamp(pf * 6, 0, 6)
  const edgeExp = stats.expectancy > 0 ? 8 : stats.expectancy === 0 ? 3 : 0
  const edge = edgePf + edgeExp

  // Risk control — stops used, losses contained
  const dd = stats.maxDrawdownPct
  const ddPts = dd <= 5 ? 9 : dd <= 10 ? 7 : dd <= 20 ? 4 : dd <= 30 ? 2 : 0
  const risk = clamp(slUse * 16 + ddPts, 0, 25)

  // Discipline — plan before entry (TP + SL both set), no chasing size after a loss
  const planned = n ? list.filter(t => t.sl != null && t.tp != null).length / n : 0
  const sz = sizing(list)
  const chase = sz.afterLoss != null && sz.afterWin != null && sz.afterLoss >= sz.afterWin * 1.5
  const discipline = clamp(planned * 15 + (chase ? 0 : 10), 0, 25)

  // Consistency — same size every time, no long losing runs, steady curve
  const sizePts = sz.ratio <= 1.5 ? 10 : sz.ratio <= 2.5 ? 7 : sz.ratio <= 4 ? 4 : 1
  const streakPts = stats.streaks.worstLoss <= 3 ? 7 : stats.streaks.worstLoss <= 5 ? 4 : 1
  const curve = stats.netPnl > 0 && stats.maxDrawdown > 0 ? clamp(stats.netPnl / (stats.netPnl + stats.maxDrawdown), 0, 1) : stats.netPnl > 0 ? 1 : 0
  const consistency = clamp(sizePts + streakPts + curve * 8, 0, 25)

  const parts = { edge, risk, discipline, consistency }
  const total = Math.round(edge + risk + discipline + consistency)
  return { total, parts: Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, round(v, 1)])) }
}

export const gradeOf = (s) => (s >= 85 ? 'A' : s >= 70 ? 'B' : s >= 55 ? 'C' : s >= 40 ? 'D' : 'F')
export const gradeColor = (g) => (g === 'A' ? '#22C55E' : g === 'B' ? '#3B82F6' : g === 'C' ? '#F59E0B' : '#F43F5E')

/**
 * Build every fact the AI panel shows (and the backend narrates).
 * @param {{ trades:Array, startBalance:number, spec:object, replayProgress:number, openCount:number }} p
 */
export function analyseSession({ trades = [], startBalance = 0, spec, replayProgress = 0, openCount = 0 }) {
  const list = enrich(spec, trades, startBalance)
  const n = list.length
  const stats = computeStats(list, startBalance)
  const sample = sampleLabel(n)

  const base = {
    n, sample, openCount,
    progress: { replay: clamp(replayProgress, 0, 1), toMilestone: clamp(n / MEANINGFUL_SAMPLE, 0, 1), milestone: MEANINGFUL_SAMPLE },
    stats, flags: [], score: null, timeline: [], trend: null, form: [], exits: null, discipline: null,
  }
  if (!n) return base

  const withSl = list.filter(t => t.sl != null)
  const withTp = list.filter(t => t.tp != null)
  const both = list.filter(t => t.sl != null && t.tp != null)
  const rs = list.map(t => t.r).filter(r => r != null)
  const plannedRR = avg(both.map(t => {
    const risk = t.risk
    const reward = Math.abs(projectPnl(spec, { side: t.side, lots: t.lots, entry: t.entry }, t.tp))
    return risk ? reward / risk : null
  }).filter(v => v != null))
  const sz = sizing(list)
  const riskPcts = list.map(t => t.riskPct).filter(v => v != null)

  const exits = { tp: 0, sl: 0, manual: 0, stopout: 0 }
  for (const t of list) exits[t.reason] = (exits[t.reason] || 0) + 1
  const manual = list.filter(t => t.reason === 'manual')
  const manualWins = manual.filter(t => t.pnl > 0), manualLoss = manual.filter(t => t.pnl < 0)

  const discipline = {
    slUsePct: (withSl.length / n) * 100,
    tpUsePct: (withTp.length / n) * 100,
    plannedPct: (both.length / n) * 100,
    plannedRR: both.length ? round(plannedRR) : null,
    avgR: rs.length ? round(avg(rs)) : null,
    avgRiskPct: riskPcts.length ? round(avg(riskPcts)) : null,
    maxRiskPct: riskPcts.length ? round(Math.max(...riskPcts)) : null,
    sizeRatio: round(sz.ratio, 1),
    lotsAfterLoss: sz.afterLoss != null ? round(sz.afterLoss, 2) : null,
    lotsAfterWin: sz.afterWin != null ? round(sz.afterWin, 2) : null,
  }

  // ── flags: only things the numbers actually show, worst first ──────────
  const flags = []
  const add = (severity, id, title, text) => flags.push({ severity, id, title, text })
  const noSl = n - withSl.length
  if (noSl > 0 && noSl / n >= 0.25) add(noSl / n >= 0.5 ? 'high' : 'medium', 'no_stop', 'Trades without a stop loss', `${noSl} of ${n} closed trades had no stop loss when they closed, so their risk can’t be measured.`)
  if (riskPcts.length && discipline.maxRiskPct >= 3) add(discipline.maxRiskPct >= 5 ? 'high' : 'medium', 'big_risk', 'Large single-trade risk', `Your biggest trade risked ${discipline.maxRiskPct.toFixed(1)}% of the account (average ${discipline.avgRiskPct.toFixed(1)}%).`)
  if (sz.afterLoss != null && sz.afterWin != null && sz.afterLoss >= sz.afterWin * 1.5) add('high', 'size_up', 'Sizing up after losses', `After a loss you average ${discipline.lotsAfterLoss} lots versus ${discipline.lotsAfterWin} after a win — a classic recovery-mode pattern.`)
  if (sz.ratio >= 3 && n >= 5) add('medium', 'size_swing', 'Position size swings widely', `Your largest trade is ${discipline.sizeRatio}× your smallest, which makes results hard to compare.`)
  if (stats.streaks.worstLoss >= 4) add('medium', 'loss_run', 'Long losing run', `Your worst streak is ${stats.streaks.worstLoss} losses in a row — check whether you kept the same rules through it.`)
  if (stats.maxDrawdownPct >= 15) add(stats.maxDrawdownPct >= 25 ? 'high' : 'medium', 'drawdown', 'Deep drawdown', `Peak-to-trough the account fell ${stats.maxDrawdownPct.toFixed(1)}% (${Math.abs(stats.maxDrawdown).toFixed(0)} USD).`)
  if (manualLoss.length >= 3 && manualLoss.length / n >= 0.3) add('medium', 'manual_losses', 'Losses closed by hand', `${manualLoss.length} losing trades were closed manually instead of at a stop — are you giving trades more room than planned?`)
  if (manualWins.length >= 3 && both.length >= 3 && manualWins.length / Math.max(1, stats.wins) >= 0.6) add('low', 'cut_winners', 'Winners closed early by hand', `${manualWins.length} of ${stats.wins} wins were closed manually before the take profit — you may be cutting winners short.`)
  if (stats.long.trades >= 5 && stats.short.trades >= 5 && Math.abs(stats.long.winRate - stats.short.winRate) >= 25) {
    const better = stats.long.winRate > stats.short.winRate ? 'Longs' : 'Shorts'
    add('low', 'side_bias', `${better} are carrying you`, `Long win rate ${stats.long.winRate.toFixed(0)}% vs short ${stats.short.winRate.toFixed(0)}% — the two sides behave differently for you.`)
  }
  if (n < 10) add('info', 'small_sample', 'Small sample', `${n} closed trade${n === 1 ? '' : 's'} is too few to trust any win rate yet — aim for ${MEANINGFUL_SAMPLE}+ before judging the strategy.`)
  if (n >= 10 && stats.profitFactor >= 1.5 && stats.winRate >= 40 && discipline.slUsePct >= 90) add('positive', 'solid', 'Edge with discipline', `Profit factor ${stats.profitFactor === Infinity ? '∞' : stats.profitFactor.toFixed(2)} with a stop loss on ${discipline.slUsePct.toFixed(0)}% of trades.`)
  else if (discipline.plannedPct >= 90 && n >= 5) add('positive', 'planned', 'Trades are planned', `${discipline.plannedPct.toFixed(0)}% of trades had both a stop loss and a take profit.`)
  if (stats.long.trades + stats.short.trades > 0 && stats.expectancy > 0 && n >= 10 && !flags.some(f => f.severity === 'positive')) add('positive', 'positive_exp', 'Positive expectancy', `Each trade is worth ${stats.expectancy >= 0 ? '+' : '-'}$${Math.abs(stats.expectancy).toFixed(2)} on average.`)
  const order = { high: 0, medium: 1, low: 2, info: 3, positive: 4 }
  flags.sort((a, b) => order[a.severity] - order[b.severity])

  // ── progress over the session: score after each trade, then first-half vs latest-half ──
  const timeline = []
  if (n >= MIN_FOR_SCORE) {
    for (let i = MIN_FOR_SCORE; i <= n; i++) {
      const slice = list.slice(0, i)
      timeline.push({ n: i, score: scoreOf(slice, computeStats(slice, startBalance)).total, pnl: round(slice.reduce((s, t) => s + t.pnl, 0)) })
    }
  }
  let trend = null
  if (n >= 8) {
    const mid = Math.floor(n / 2)
    const a = list.slice(0, mid), b = list.slice(mid)
    const sa = computeStats(a, startBalance), sb = computeStats(b, startBalance)
    const pf = (s) => (s.profitFactor === Infinity ? 3 : s.profitFactor)
    const dScore = scoreOf(b, sb).total - scoreOf(a, sa).total
    trend = {
      firstHalf: { trades: a.length, winRate: round(sa.winRate, 1), profitFactor: round(pf(sa)), pnl: round(sa.netPnl) },
      latestHalf: { trades: b.length, winRate: round(sb.winRate, 1), profitFactor: round(pf(sb)), pnl: round(sb.netPnl) },
      direction: dScore >= 6 ? 'improving' : dScore <= -6 ? 'declining' : 'steady',
      scoreChange: dScore,
    }
  }
  const form = list.slice(-10).map(t => (t.pnl > 0 ? 'W' : t.pnl < 0 ? 'L' : 'B'))

  const score = n >= MIN_FOR_SCORE ? (() => { const s = scoreOf(list, stats); return { ...s, grade: gradeOf(s.total) } })() : null
  return { ...base, stats, flags, score, timeline, trend, form, exits, discipline }
}

/** The compact, number-only fact sheet sent to the backend for narration. */
export function factsForAI(a, { symbol, strategy, sessionName }) {
  const s = a.stats
  return {
    symbol, strategy: strategy || null, sessionName: sessionName || null,
    trades: a.n, sample: a.sample.label, replayProgressPct: round(a.progress.replay * 100, 0),
    openPositions: a.openCount,
    score: a.score ? { total: a.score.total, grade: a.score.grade, ...a.score.parts } : null,
    results: {
      netPnl: round(s.netPnl), returnPct: round(s.returnPct), winRate: round(s.winRate, 1), profitFactor: s.profitFactor === Infinity ? 'infinite' : round(s.profitFactor),
      expectancy: round(s.expectancy), avgWin: round(s.avgWin), avgLoss: round(s.avgLoss), maxDrawdownPct: round(s.maxDrawdownPct, 1),
      worstLossStreak: s.streaks.worstLoss, bestWinStreak: s.streaks.bestWin,
      longTrades: s.long.trades, longWinRate: round(s.long.winRate, 0), shortTrades: s.short.trades, shortWinRate: round(s.short.winRate, 0),
    },
    discipline: a.discipline,
    exits: a.exits,
    trend: a.trend,
    last10: a.form.join(''),
    flags: a.flags.filter(f => f.severity !== 'info').map(f => ({ id: f.id, severity: f.severity, title: f.title, detail: f.text })),
  }
}