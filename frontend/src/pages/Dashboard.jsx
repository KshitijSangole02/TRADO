import { useMemo, useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { Sparkles } from 'lucide-react'
import { motion } from 'framer-motion'
import { LineChart, Line, BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, ReferenceLine, Tooltip, ResponsiveContainer } from 'recharts'
import PageWrapper from '../components/layout/PageWrapper'
import TradeScoreRadar, { computeTradeScore, TradeScoreGrid } from '../components/charts/TradeScoreRadar'
import TradoAiScoreCard from '../components/charts/TradoAiScoreCard'
import DashboardHero from '../components/dashboard/DashboardHero'
import DashboardStatRow from '../components/dashboard/DashboardStatRow'
import MonthShareModal from '../components/dashboard/MonthShareModal'
import RecentTradesSection from '../components/dashboard/RecentTradesSection'
import EquityCurveCard from '../components/dashboard/EquityCurveCard'
import ProfitDistributionCard from '../components/dashboard/ProfitDistributionCard'
import PerformanceByTimeCard from '../components/dashboard/PerformanceByTimeCard'
import SymbolPerformanceCard from '../components/dashboard/SymbolPerformanceCard'
import TradingHeatmap, { pickHeatmapYear } from '../components/charts/TradingHeatmap'
import { useAuth } from '../hooks/useAuth'
import { useTrades } from '../hooks/useTrades'
import { useTimeFormat } from '../hooks/useTimeFormat'
import { computeStats, buildEquityCurve, getTodayPnl, getMonthStats, formatPnl, pnlColor } from '../lib/utils'
import {
  computeTradoAiScore, computeSymbolBreakdown, computeEquityCurveStats,
  computeProfitDistribution, computeHourlyPerformance,
} from '../lib/analytics'
import { checkAndFireCoachAlerts } from '../lib/coachAlertRunner'
import { aiFetch } from '../lib/traderRules'

// ─── Weekday ordering helpers for the P&L by Day chart (trading week first) ──
const DOW_FULL   = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday']
const WEEK_ORDER = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday']
const DOW_SHORT  = { Sunday:'Sun', Monday:'Mon', Tuesday:'Tue', Wednesday:'Wed', Thursday:'Thu', Friday:'Fri', Saturday:'Sat' }

export default function Dashboard() {
  const { user, profile } = useAuth()
  const { trades, account, loading, syncing, syncTrades, isManualAccount } = useTrades(user?.id)
  const navigate = useNavigate()
  const [shareMonthOpen, setShareMonthOpen] = useState(false)

  const stats = computeStats(trades)
  const curve = buildEquityCurve(trades)
  const today = getTodayPnl(trades)
  const monthStats = getMonthStats(trades)
  const name  = profile?.full_name || user?.user_metadata?.full_name || 'Trader'

  const closedTrades = trades.filter(t => t.status === 'closed')
  const openCount    = trades.filter(t => t.status === 'open').length

  // Dashboard is the highest-traffic page after login, so the coach-rule
  // check runs here (once trades/account have actually loaded) instead of
  // only ever firing when someone happens to have the AI Alerts tab open.
  // Any alert this creates is picked up app-wide by NotificationsProvider's
  // realtime subscription — this effect only needs to create the row.
  useEffect(() => {
    if (loading || !user?.id) return
    checkAndFireCoachAlerts({
      userId: user.id,
      trades,
      coachSettings: profile?.coach_settings,
      accountBalance: account?.balance != null ? parseFloat(account.balance) : null,
      emailEnabled: !!profile?.notification_settings?.email,
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, user?.id])

  // ── Current balance: prefer the real broker-synced balance, fall back to a
  //    notional starting balance + cumulative P&L for brand-new manual
  //    accounts that don't carry a `balance` field — but show $0 when
  //    there's no connected account at all, rather than a fake estimate.
  const currentBalance = account?.balance != null
    ? parseFloat(account.balance)
    : account
      ? 10000 + stats.totalPnl
      : 0

  // ── Best day: group closed trades by date, find the highest total P&L day
  const bestDay = useMemo(() => {
    const map = {}
    closedTrades.forEach(t => {
      const key = t.closed_at?.slice(0, 10)
      if (!key) return
      map[key] = (map[key] || 0) + (t.pnl || 0)
    })
    const entries = Object.entries(map)
    if (!entries.length) return null
    const [date, pnl] = entries.reduce((best, cur) => cur[1] > best[1] ? cur : best)
    return { date, pnl }
  }, [closedTrades])

  // ── Trade Score (6-axis radar + overall score) ───────────────────────────
  const tradeScore = useMemo(() => computeTradeScore(trades, curve), [trades, curve])
  const tradoAiScore = useMemo(() => computeTradoAiScore(trades, curve), [trades, curve])

  // ── Data for the sections below the Trado AI card ─────────────────────────
  const symbolBreakdown = useMemo(() => computeSymbolBreakdown(closedTrades), [closedTrades])
  const equityStats = useMemo(() => computeEquityCurveStats(trades, currentBalance), [trades, currentBalance])
  const profitDistribution = useMemo(() => computeProfitDistribution(trades), [trades])
  const { timeFormat } = useTimeFormat()
  const hourlyPerformance = useMemo(() => computeHourlyPerformance(trades, timeFormat), [trades, timeFormat])
  const heatmapYear = useMemo(() => pickHeatmapYear(trades), [trades])
  const yearTradeCount = useMemo(() =>
    closedTrades.filter(t => new Date(t.closed_at).getFullYear() === heatmapYear).length,
  [closedTrades, heatmapYear])

  // ── Analytical Overview: P&L by symbol ────────────────────────────────────
  const bySymbol = useMemo(() => {
    const m = {}
    closedTrades.forEach(t => {
      if (!t.symbol) return
      if (!m[t.symbol]) m[t.symbol] = { symbol: t.symbol, pnl: 0 }
      m[t.symbol].pnl += t.pnl || 0
    })
    return Object.values(m).sort((a, b) => Math.abs(b.pnl) - Math.abs(a.pnl)).slice(0, 6)
  }, [closedTrades])
  const maxSymbolAbs = Math.max(1, ...bySymbol.map(s => Math.abs(s.pnl)))

  // ── Analytics Overview: P&L by day of week (trading-week order, only days
  //    that actually have trades — so an FX-only trader naturally shows
  //    Mon–Fri while a crypto trader also picks up weekends) ────────────────
  const byDayData = useMemo(() => {
    const map = {}
    closedTrades.forEach(t => {
      if (!t.closed_at) return
      const day = DOW_FULL[new Date(t.closed_at).getDay()]
      if (!map[day]) map[day] = { day, dayShort: DOW_SHORT[day], pnl: 0, count: 0 }
      map[day].pnl += t.pnl || 0
      map[day].count++
    })
    return WEEK_ORDER.filter(d => map[d]).map(d => map[d])
  }, [closedTrades])

  // ── Analytics Overview: win rate per symbol, most-traded first ───────────
  const winRateBySymbol = useMemo(() => {
    const m = {}
    closedTrades.forEach(t => {
      if (!t.symbol) return
      if (!m[t.symbol]) m[t.symbol] = { symbol: t.symbol, wins: 0, count: 0 }
      m[t.symbol].count++
      if (t.pnl > 0) m[t.symbol].wins++
    })
    return Object.values(m)
      .map(s => ({ ...s, winRate: s.count ? (s.wins / s.count) * 100 : 0 }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6)
  }, [closedTrades])

  // ── Analytics Overview: Avg RRR = avg win size ÷ avg loss size ───────────
  const avgRRR = stats.avgLoss !== 0 ? stats.avgWin / Math.abs(stats.avgLoss) : 0

  // ── Analytical Overview: equity curve, formatted for a labeled axis ──────
  const equityChartData = useMemo(() =>
    curve.map(pt => ({ ...pt, label: pt.date ? new Date(pt.date + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '' })),
  [curve])

  // ── AI take on the Trade Score — purely supplementary text, fetched in the
  //    background. The radar itself never waits on this: it's computed
  //    instantly and locally from real trade data above, so it renders the
  //    moment the page loads regardless of whether this call succeeds.
  const [aiTake, setAiTake] = useState('')
  const [aiTakeLoading, setAiTakeLoading] = useState(false)
  const backendUrl = import.meta.env.VITE_BACKEND_URL || 'http://localhost:4000'

  useEffect(() => {
    if (closedTrades.length === 0) { setAiTake(''); return }
    let cancelled = false
    setAiTakeLoading(true)
    const axesMap = Object.fromEntries(tradeScore.axes.map(a => [a.dimension, a.value]))

    aiFetch(`${backendUrl}/api/ai/insights`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        scope: 'trade_score_take',
        trades: closedTrades.slice(0, 20),
        axes: axesMap,
        overall: tradeScore.overall,
      }),
    })
      .then(res => res.json())
      .then(data => { if (!cancelled) setAiTake(data.content?.trim() || '') })
      .catch(() => { if (!cancelled) setAiTake('') })
      .finally(() => { if (!cancelled) setAiTakeLoading(false) })

    return () => { cancelled = true }
  }, [closedTrades.length, tradeScore.overall])

  if (loading) return (
    <PageWrapper>
      <div className="skeleton h-64 rounded-[28px] mb-4" />
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 mb-4">
        {[...Array(6)].map((_,i) => <div key={i} className="skeleton h-[88px] rounded-2xl" />)}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="skeleton h-96 rounded-[20px]" />
        <div className="skeleton h-96 rounded-[20px]" />
      </div>
    </PageWrapper>
  )

  return (
    <PageWrapper>
      {/* ── Hero: greeting + live Today's P&L (realized + open) + mini cards ── */}
      <DashboardHero
        name={name} today={today} stats={stats} currentBalance={currentBalance} bestDay={bestDay}
        account={account} isManualAccount={isManualAccount} syncing={syncing} onSync={syncTrades}
      />

      {/* ── No account CTA ────────────────────────────────────────────────── */}
      {!account && (
        <motion.div initial={{ opacity:0, y:4 }} animate={{ opacity:1, y:0 }}
                    className="glass-card p-5 mb-6 flex items-center justify-between">
          <div>
            <p className="font-semibold" style={{ color: 'var(--text-primary)' }}>Connect your MT5 account</p>
            <p className="text-sm mt-0.5" style={{ color: 'var(--text-muted)' }}>Link your account and sync trades automatically</p>
          </div>
        </motion.div>
      )}

      {/* ── Stat row: Win Rate · Total Trades · Biggest Win · Avg Win · Avg Loss · This Month ── */}
      <DashboardStatRow stats={stats} monthStats={monthStats} onShareMonth={() => setShareMonthOpen(true)} />

      {/* ── Row 3: Trade Score + Trading Activity — side by side ───────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">

        {/* Trade Score */}
        <div className="stat-tile p-5 md:p-6">
          <div className="flex items-start justify-between mb-2">
            <div>
              <h2 className="font-bold text-lg" style={{ color: 'var(--text-primary)' }}>Trade Score</h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>Your overall trading performance</p>
            </div>
            <div className="text-right">
              <p className="text-3xl font-bold leading-none" style={{ color: tradeScore.labelColor }}>{tradeScore.overall}</p>
              <p className="text-xs font-semibold mt-1" style={{ color: tradeScore.labelColor }}>{tradeScore.label}</p>
            </div>
          </div>

          <div className="max-w-lg mx-auto">
            <TradeScoreRadar axes={tradeScore.axes} height={260} />
          </div>

          <TradeScoreGrid axes={tradeScore.axes} />

          {/* AI take — supplementary only; radar above never waits on this */}
          {(aiTakeLoading || aiTake) && (
            <div className="flex items-start gap-2 mt-1 pt-3 px-1" style={{ borderTop: '1px solid var(--border-subtle)' }}>
              <Sparkles size={13} className="flex-shrink-0 mt-0.5" style={{ color: 'var(--accent-purple-light)' }} />
              {aiTakeLoading ? (
                <div className="h-3.5 rounded animate-pulse w-3/4" style={{ background: 'var(--border-subtle)' }} />
              ) : (
                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>{aiTake}</p>
              )}
            </div>
          )}
        </div>

        {/* Trading Activity */}
        <div className="stat-tile p-5 md:p-6">
          <div className="flex items-start justify-between mb-4">
            <div>
              <h2 className="font-bold text-lg" style={{ color: 'var(--text-primary)' }}>Trading Activity</h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                {yearTradeCount} trades in {heatmapYear}
              </p>
            </div>
            <div className="flex items-center gap-3 text-[10px] flex-shrink-0" style={{ color: 'var(--text-muted)' }}>
              <div className="flex items-center gap-1">
                <span>Loss</span>
                <div className="flex gap-0.5">
                  {['#4c1018','#9f1239','#dc2626','#ef4444','#f87171'].map((c,i) => (
                    <div key={i} style={{ width: 7, height: 7, borderRadius: '50%', background: c }} />
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-1">
                <span>Profit</span>
                <div className="flex gap-0.5">
                  {['#0f3d22','#15803d','#16a34a','#22c55e','#4ade80'].map((c,i) => (
                    <div key={i} style={{ width: 7, height: 7, borderRadius: '50%', background: c }} />
                  ))}
                </div>
              </div>
            </div>
          </div>
          <TradingHeatmap trades={trades} year={heatmapYear} compact />
        </div>
      </div>

      {/* ── Row 4: Analytics Overview — Equity Curve, P&L by Symbol, P&L by
             Day, Win Rate by Symbol, plus the Profit Factor / Avg Win /
             Avg Loss / Avg RRR summary row ─────────────────────────────── */}
      <div className="mt-4">
        <h2 className="text-lg font-bold mb-4" style={{ color: 'var(--text-primary)' }}>Analytics Overview</h2>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">

          {/* Equity Curve */}
          <div className="glass-card p-5">
            <h3 className="font-bold" style={{ color: 'var(--text-primary)' }}>Equity Curve</h3>
            <p className="text-xs mt-0.5 mb-4" style={{ color: 'var(--text-muted)' }}>Cumulative P&L over time</p>
            {equityChartData.length === 0 ? (
              <div className="flex items-center justify-center" style={{ height: 240 }}>
                <p className="text-sm" style={{ color: 'var(--text-muted)' }}>No trade data yet</p>
              </div>
            ) : (
              <div style={{ height: 240 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={equityChartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" vertical={false} />
                    <XAxis dataKey="label" tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                           axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={40} />
                    <YAxis tick={{ fill: 'var(--text-muted)', fontSize: 11 }} axisLine={false} tickLine={false}
                           tickFormatter={v => `$${v.toLocaleString('en-US')}`} width={64} />
                    <Tooltip content={({ active, payload, label }) => {
                      if (!active || !payload?.length) return null
                      const v = payload[0].value
                      return (
                        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-glow)', borderRadius: 8, padding: '8px 12px', fontSize: 12 }}>
                          <p style={{ color: 'var(--text-muted)', marginBottom: 4 }}>{label}</p>
                          <p style={{ color: v >= 0 ? 'var(--positive-green)' : 'var(--negative-red)', fontWeight: 700 }}>
                            {v >= 0 ? '+' : ''}${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </p>
                        </div>
                      )
                    }} cursor={{ stroke: 'var(--border-subtle)' }} />
                    <Line type="monotone" dataKey="pnl" stroke="#8B5CF6" strokeWidth={2}
                          dot={false} activeDot={{ r: 4, fill: '#8B5CF6', strokeWidth: 0 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* P&L by Symbol */}
          <div className="glass-card p-5">
            <h3 className="font-bold" style={{ color: 'var(--text-primary)' }}>P&L by Symbol</h3>
            <p className="text-xs mt-0.5 mb-4" style={{ color: 'var(--text-muted)' }}>Best & worst performing pairs</p>
            {bySymbol.length === 0 ? (
              <div className="flex items-center justify-center" style={{ height: 240 }}>
                <p className="text-sm" style={{ color: 'var(--text-muted)' }}>No trade data yet</p>
              </div>
            ) : (
              <div className="space-y-3.5" style={{ minHeight: 240 }}>
                {bySymbol.map(s => (
                  <div key={s.symbol} className="flex items-center gap-3">
                    <span className="text-sm font-semibold w-20 flex-shrink-0 truncate" style={{ color: 'var(--text-primary)' }}>
                      {s.symbol}
                    </span>
                    <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ background: 'var(--border-subtle)' }}>
                      <div style={{
                        width: `${Math.max(4, (Math.abs(s.pnl) / maxSymbolAbs) * 100)}%`, height: '100%',
                        background: s.pnl >= 0 ? 'linear-gradient(90deg,#16a34a,#4ade80)' : 'linear-gradient(90deg,#dc2626,#f87171)',
                        borderRadius: 999,
                      }} />
                    </div>
                    <span className="text-sm font-bold w-28 text-right flex-shrink-0" style={{ color: pnlColor(s.pnl) }}>
                      {formatPnl(s.pnl)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* P&L by Day */}
          <div className="glass-card p-5">
            <h3 className="font-bold" style={{ color: 'var(--text-primary)' }}>P&L by Day</h3>
            <p className="text-xs mt-0.5 mb-4" style={{ color: 'var(--text-muted)' }}>Which days of the week work for you</p>
            {byDayData.length === 0 ? (
              <div className="flex items-center justify-center" style={{ height: 240 }}>
                <p className="text-sm" style={{ color: 'var(--text-muted)' }}>No trade data yet</p>
              </div>
            ) : (
              <div style={{ height: 240 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={byDayData} layout="vertical" margin={{ top: 4, right: 16, left: 0, bottom: 0 }} barCategoryGap="30%">
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" horizontal={false} />
                    <XAxis type="number" tick={{ fill: 'var(--text-muted)', fontSize: 11 }} axisLine={false} tickLine={false}
                           tickFormatter={v => `$${(v / 1000).toFixed(0)}k`} />
                    <YAxis type="category" dataKey="dayShort" width={36}
                           tick={{ fill: 'var(--text-muted)', fontSize: 11, fontWeight: 600 }} axisLine={false} tickLine={false} />
                    <ReferenceLine x={0} stroke="var(--border-subtle)" />
                    <Tooltip content={({ active, payload }) => {
                      if (!active || !payload?.length) return null
                      const d = payload[0].payload
                      return (
                        <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-glow)', borderRadius: 8, padding: '8px 12px', fontSize: 12 }}>
                          <p style={{ color: 'var(--text-muted)', marginBottom: 4 }}>{d.day}</p>
                          <p style={{ color: pnlColor(d.pnl), fontWeight: 700 }}>P&L: {formatPnl(d.pnl)}</p>
                          <p style={{ color: 'var(--text-muted)', fontSize: 10, marginTop: 2 }}>{d.count} trade{d.count !== 1 ? 's' : ''}</p>
                        </div>
                      )
                    }} cursor={{ fill: 'rgba(255,255,255,0.04)' }} />
                    <Bar dataKey="pnl" radius={[4, 4, 4, 4]} maxBarSize={26}>
                      {byDayData.map((d, i) => (
                        <Cell key={i} fill={d.pnl >= 0 ? '#22c55e' : '#ef4444'} fillOpacity={0.85} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Win Rate by Symbol */}
          <div className="glass-card p-5">
            <h3 className="font-bold" style={{ color: 'var(--text-primary)' }}>Win Rate by Symbol</h3>
            <p className="text-xs mt-0.5 mb-4" style={{ color: 'var(--text-muted)' }}>Consistency across your most-traded pairs</p>
            {winRateBySymbol.length === 0 ? (
              <div className="flex items-center justify-center" style={{ height: 240 }}>
                <p className="text-sm" style={{ color: 'var(--text-muted)' }}>No trade data yet</p>
              </div>
            ) : (
              <div className="space-y-3.5" style={{ minHeight: 240 }}>
                {winRateBySymbol.map(s => (
                  <div key={s.symbol} className="flex items-center gap-3 group">
                    <span className="text-sm font-semibold w-20 flex-shrink-0 truncate" style={{ color: 'var(--text-primary)' }}>
                      {s.symbol}
                    </span>
                    <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ background: 'var(--border-subtle)' }}>
                      <div className="transition-[filter] duration-200 group-hover:brightness-125" style={{
                        width: `${Math.max(3, s.winRate)}%`, height: '100%',
                        background: s.winRate >= 50 ? 'linear-gradient(90deg,#16a34a,#4ade80)' : 'linear-gradient(90deg,#dc2626,#f87171)',
                        borderRadius: 999,
                      }} />
                    </div>
                    <span className="text-sm font-bold w-12 text-right flex-shrink-0" style={{ color: s.winRate >= 50 ? 'var(--positive-green)' : 'var(--negative-red)' }}>
                      {s.winRate.toFixed(0)}%
                    </span>
                    <span className="text-xs w-20 text-right flex-shrink-0" style={{ color: 'var(--text-muted)' }}>
                      ({s.count} trade{s.count !== 1 ? 's' : ''})
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

        </div>

        {/* Profit Factor · Avg Win · Avg Loss · Avg RRR ──────────────────── */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-4">
          <div className="stat-tile p-4 text-center">
            <p className="text-[11px] font-semibold uppercase tracking-wider mb-1.5" style={{ color: 'var(--text-muted)' }}>Profit Factor</p>
            <p className="text-xl font-bold" style={{ color: stats.profitFactor >= 1 ? 'var(--text-primary)' : 'var(--negative-red)' }}>
              {stats.tradeCount === 0 ? '—' : stats.profitFactor >= 999 ? '∞' : stats.profitFactor.toFixed(2)}
            </p>
          </div>
          <div className="stat-tile p-4 text-center">
            <p className="text-[11px] font-semibold uppercase tracking-wider mb-1.5" style={{ color: 'var(--text-muted)' }}>Avg Win</p>
            <p className="text-xl font-bold" style={{ color: 'var(--positive-green)' }}>
              {stats.tradeCount === 0 ? '—' : `+$${stats.avgWin.toFixed(2)}`}
            </p>
          </div>
          <div className="stat-tile p-4 text-center">
            <p className="text-[11px] font-semibold uppercase tracking-wider mb-1.5" style={{ color: 'var(--text-muted)' }}>Avg Loss</p>
            <p className="text-xl font-bold" style={{ color: 'var(--negative-red)' }}>
              {stats.tradeCount === 0 ? '—' : `-$${Math.abs(stats.avgLoss).toFixed(2)}`}
            </p>
          </div>
          <div className="stat-tile p-4 text-center">
            <p className="text-[11px] font-semibold uppercase tracking-wider mb-1.5" style={{ color: 'var(--text-muted)' }}>Avg RRR</p>
            <p className="text-xl font-bold" style={{ color: 'var(--text-primary)' }}>
              {stats.tradeCount === 0 ? '—' : `${avgRRR.toFixed(2)}:1`}
            </p>
          </div>
        </div>
      </div>

      {/* ── Row 5: Trado AI — full score breakdown + AI-generated tips ─────── */}
      <div className="mt-4">
        <TradoAiScoreCard score={tradoAiScore} trades={closedTrades} backendUrl={backendUrl} />
      </div>

      {/* ── Row 6: Recent Trades + Performance + AI Insights ───────────────── */}
      <div className="mt-4">
        <RecentTradesSection closedTrades={closedTrades} stats={stats} />
      </div>

      {/* ── Row 7: Equity Curve (balance-based, Peak/Max DD/Current/Return) ── */}
      <div className="mt-4">
        <EquityCurveCard equity={equityStats} />
      </div>

      {/* ── Row 8: Profit Distribution + Performance by Time ───────────────── */}
      <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ProfitDistributionCard distribution={profitDistribution} />
        <PerformanceByTimeCard hourly={hourlyPerformance} />
      </div>

      {/* ── Row 9: Symbol Performance ───────────────────────────────────────── */}
      <div className="mt-4">
        <SymbolPerformanceCard bySymbol={symbolBreakdown} />
      </div>

      <MonthShareModal
        open={shareMonthOpen} onClose={() => setShareMonthOpen(false)}
        trades={closedTrades} monthKey={new Date().toISOString().slice(0, 7)} userName={name}
      />

      {/* Floating help */}
      <button className="fixed bottom-6 right-6 w-10 h-10 rounded-full flex items-center justify-center text-white text-lg font-bold shadow-2xl z-50"
              style={{ background: 'var(--gradient-primary)', boxShadow: '0 4px 20px rgba(139,92,246,0.4)' }}>?</button>
    </PageWrapper>
  )
}