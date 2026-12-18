import { useState, useMemo, useEffect, useRef, useCallback } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import toast from 'react-hot-toast'
import {
  DollarSign, BarChart3, TrendingUp, TrendingDown, CalendarDays,
  ChevronLeft, ChevronRight, Sparkles, Loader2, BookOpen,
} from 'lucide-react'
import PageWrapper from '../components/layout/PageWrapper'
import DayEntryModal from '../components/journal/DayEntryModal'
import DayReport from '../components/journal/DayReport'
import {
  WEEKDAYS, MONTH_NAMES, todayKey, tradeDayKey, groupTradesByDay, buildMonthGrid,
  monthStats, fmtCompact, fmtMoney, fmtLongDate,
} from '../components/journal/journalHelpers'
import { useAuth } from '../hooks/useAuth'
import { useTrades } from '../hooks/useTrades'
import { useTimeFormat } from '../hooks/useTimeFormat'
import { useJournalEntries } from '../hooks/useJournalEntries'
import { useWeeklyReports } from '../hooks/useWeeklyReports'
import { computeStats } from '../lib/utils'
import { splitRules } from '../lib/playbook'

// ── KPI card (Month P&L / Total Trades / Winning Days / Losing Days) ─────────
function KpiCard({ icon: Icon, tint, label, value, valueColor }) {
  return (
    <div className="flex items-center gap-2.5 sm:gap-3 rounded-xl px-3 sm:px-4 py-3 sm:py-3.5 min-w-0"
         style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}>
      <div className="hidden min-[400px]:flex w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl items-center justify-center flex-shrink-0"
           style={{ background: tint.bg }}>
        <Icon size={17} style={{ color: tint.fg }} />
      </div>
      <div className="min-w-0">
        <p className="text-[10px] font-semibold tracking-[0.1em] uppercase" style={{ color: 'var(--text-muted)' }}>{label}</p>
        <p className="text-base sm:text-xl font-bold leading-tight truncate" style={{ color: valueColor || 'var(--text-primary)' }}>{value}</p>
      </div>
    </div>
  )
}

// ── One calendar day ─────────────────────────────────────────────────────────
function DayCell({ cell, data, hasEntry, isToday, onOpen }) {
  const has = !!data
  const pnl = data?.pnl || 0
  const profit = has && pnl > 0
  const loss = has && pnl < 0

  let boxStyle = { border: '2px solid transparent' }
  if (profit) boxStyle = { background: 'rgba(72,200,78,0.20)', border: '1px solid rgba(72,200,78,0.32)' }
  else if (loss) boxStyle = { background: 'rgba(239,68,68,0.16)', border: '1px solid rgba(239,68,68,0.30)' }
  else if (has) boxStyle = { background: 'var(--bg-card-hover)', border: '1px solid var(--border-subtle)' }
  if (isToday) boxStyle = { ...boxStyle, border: '2px solid var(--accent-purple)' }

  return (
    <button
      type="button"
      onClick={() => onOpen(cell.key)}
      className="relative h-[62px] sm:h-[84px] lg:h-[104px] rounded-xl flex flex-col items-center justify-center transition-all duration-150 hover:scale-[1.04] hover:brightness-125 hover:z-10 focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-500/60"
      style={boxStyle}
      aria-label={`${fmtLongDate(cell.key)}${has ? `, ${data.count} trades, ${fmtCompact(pnl)}` : ''}`}
    >
      {hasEntry && (
        <BookOpen size={10} className="absolute top-1.5 right-1.5 sm:top-2 sm:right-2" style={{ color: 'var(--accent-purple-light)' }} />
      )}
      <span className="text-[13px] font-semibold leading-none" style={{ color: 'var(--text-primary)' }}>{cell.day}</span>
      {has && (
        <>
          <span className="text-[10px] sm:text-[11px] font-bold mt-1 sm:mt-1.5 leading-none"
                style={{ color: profit ? 'var(--positive-green)' : loss ? 'var(--negative-red)' : 'var(--text-secondary)' }}>
            {fmtCompact(pnl)}
          </span>
          <span className="hidden sm:block text-[9px] mt-1 leading-none" style={{ color: 'var(--text-muted)' }}>
            {data.count} {data.count === 1 ? 'trade' : 'trades'}
          </span>
        </>
      )}
    </button>
  )
}

export default function Journal() {
  const { user } = useAuth()
  const { fmtDateTime, fmtNumericDateTime } = useTimeFormat()
  const navigate = useNavigate()
  const location = useLocation()
  const { trades, account, syncing, syncTrades, isManualAccount } = useTrades(user?.id)
  const { entries, saveEntry, deleteEntry, tableMissing, rulesColumnsMissing } = useJournalEntries(user?.id)
  // fetchOnMount:false — this page only *generates* a weekly summary; it never
  // needs the saved-reports list, so it shouldn't pull it from Supabase.
  const { generateReport, generating } = useWeeklyReports(user?.id, { fetchOnMount: false })

  const now = new Date()
  const [view, setView] = useState({ year: now.getFullYear(), month: now.getMonth() })
  const [selected, setSelected] = useState(null)   // 'YYYY-MM-DD' | null
  const [saving, setSaving] = useState(false)
  const [printKey, setPrintKey] = useState(null)   // day currently rendered for the print report

  const closedTrades = useMemo(() => trades.filter(t => t.status === 'closed'), [trades])
  const dayMap = useMemo(() => groupTradesByDay(closedTrades), [closedTrades])
  const weeks = useMemo(() => buildMonthGrid(view.year, view.month), [view])
  const stats = useMemo(() => monthStats(dayMap, view.year, view.month), [dayMap, view])
  const today = todayKey()

  // ── Deep links from the rest of the app ────────────────────────────────────
  //   { tradeId } (Trades page "View in journal", Trade DNA) → that trade's day
  //   { tab: 'pending' } ("New Journal Entry" quick action / palette) → today
  const handledNav = useRef(false)
  useEffect(() => {
    if (handledNav.current) return
    const st = location.state || {}
    if (st.tab) {
      handledNav.current = true
      setSelected(todayKey())
      navigate(location.pathname, { replace: true, state: {} })
      return
    }
    if (st.tradeId) {
      if (!closedTrades.length) return          // wait for trades to load
      handledNav.current = true
      const t = closedTrades.find(x => x.id === st.tradeId)
      const key = t && tradeDayKey(t)
      if (key) {
        const [y, m] = key.split('-').map(Number)
        setView({ year: y, month: m - 1 })
        setSelected(key)
      }
      navigate(location.pathname, { replace: true, state: {} })
    }
  }, [closedTrades]) // eslint-disable-line react-hooks/exhaustive-deps

  const shiftMonth = delta => setView(v => {
    const d = new Date(v.year, v.month + delta, 1)
    return { year: d.getFullYear(), month: d.getMonth() }
  })
  const goToday = () => { const d = new Date(); setView({ year: d.getFullYear(), month: d.getMonth() }) }

  const closeModal = useCallback(() => setSelected(null), [])

  // ── Save / clear an entry ─────────────────────────────────────────────────
  async function handleSave(form) {
    if (!selected) return
    const hasContent = [form.title, form.emotions, form.lessons_learned, form.dos, form.donts].some(v => (v || '').trim())
    const existing = entries[selected]

    if (!hasContent) {
      if (!existing) { toast.error("Add a title, emotions, lessons or Do's & Don'ts first."); return }
      // Cleared every field of a saved entry → remove it.
      setSaving(true)
      const res = await deleteEntry(selected)
      setSaving(false)
      if (res.ok) { toast.success('Entry cleared'); setSelected(null) } else toast.error(res.message)
      return
    }

    setSaving(true)
    const res = await saveEntry(selected, form)
    setSaving(false)
    if (res.ok) { toast.success('Journal entry saved'); setSelected(null) } else toast.error(res.message)
  }

  // ── Header actions inside the modal ───────────────────────────────────────
  function handleReport() {
    if (!selected) return
    if (!entries[selected]) { toast.error('Save the entry first to generate a report.'); return }
    setPrintKey(selected)
    // Let React mount the hidden report before the print dialog opens.
    setTimeout(() => window.print(), 50)
  }

  function handleAnalytics() {
    const dayTrades = dayMap[selected]?.trades || []
    if (!dayTrades.length) { toast.error('No trades on this day to analyze.'); return }
    // Open Trade DNA on the day's most impactful trade (largest absolute P&L).
    const lead = dayTrades.reduce((a, b) => Math.abs(b.pnl || 0) > Math.abs(a.pnl || 0) ? b : a)
    navigate('/trade-dna', { state: { tradeId: lead.id } })
  }

  async function handleShare() {
    if (!selected) return
    const d = dayMap[selected]
    const e = entries[selected]
    const bullets = text => splitRules(text).map(r => `• ${r}`).join('\n')
    const lines = [
      `Trading journal — ${fmtLongDate(selected)}`,
      `${d?.count || 0} trade${d?.count === 1 ? '' : 's'} · P&L ${fmtMoney(d?.pnl || 0)}`,
      e?.title ? `\n${e.title}` : '',
      e?.lessons_learned ? `\nLessons: ${e.lessons_learned}` : '',
      e?.dos ? `\nDo's:\n${bullets(e.dos)}` : '',
      e?.donts ? `\nDon'ts:\n${bullets(e.donts)}` : '',
    ].filter(Boolean)
    const text = lines.join('\n')
    try {
      if (navigator.share) { await navigator.share({ title: 'Trado Journal', text }); return }
      await navigator.clipboard.writeText(text)
      toast.success('Day summary copied to clipboard')
    } catch (err) {
      if (err?.name !== 'AbortError') toast.error('Could not share — try again')
    }
  }

  // ── AI weekly summary (top-right button) ──────────────────────────────────
  async function handleWeekly() {
    const accountBalance = account?.balance != null
      ? parseFloat(account.balance)
      : account ? 10000 + computeStats(trades).totalPnl : 0
    const res = await generateReport({ trades, accountBalance, accountId: account?.id, weekOffset: 0 })
    if (res.ok) {
      toast.success('AI weekly summary generated!')
      // Straight to the finished report: Trado AI 2.0 → Weekly Summary, with the new report already open.
      navigate('/trado-ai-2', { state: { tab: 'weekly', report: res.report } })
    } else toast.error(res.message || 'Could not generate the weekly summary.')
  }

  const monthPnlColor = stats.pnl > 0 ? 'var(--positive-green)' : stats.pnl < 0 ? 'var(--negative-red)' : 'var(--text-primary)'

  return (
    <PageWrapper onSync={account && !isManualAccount ? syncTrades : undefined} syncing={syncing}>
      <style>{`
        .journal-report-print { display: none; }
        @media print {
          body * { visibility: hidden; }
          .journal-report-print { display: block !important; position: absolute; top: 0; left: 0; width: 100%; }
          .journal-report-print, .journal-report-print * { visibility: visible; }
        }
      `}</style>

      <div className="max-w-[1280px] mx-auto space-y-4">

        {/* ── Page header ── */}
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>Trade Journal</h1>
            <p className="text-sm mt-0.5" style={{ color: 'var(--text-muted)' }}>Document your thoughts and track your progress</p>
          </div>
          <button onClick={handleWeekly} disabled={generating} className="btn-primary text-sm px-4 py-2.5 disabled:opacity-60">
            {generating ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
            {generating ? 'Generating…' : 'AI Weekly Summary'}
          </button>
        </div>

        {tableMissing && (
          <div className="rounded-xl px-4 py-3 text-xs"
               style={{ background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.3)', color: 'var(--text-secondary)' }}>
            Journal entries can't be saved yet — run <code>004_journal_day_entries.sql</code> in the Supabase SQL editor.
          </div>
        )}

        {rulesColumnsMissing && (
          <div className="rounded-xl px-4 py-3 text-xs"
               style={{ background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.3)', color: 'var(--text-secondary)' }}>
            {"Do's & Don'ts can't be saved yet — run "}<code>005_journal_dos_donts.sql</code>{' in the Supabase SQL editor.'}
          </div>
        )}

        {/* ── KPI strip ── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <KpiCard icon={DollarSign}   tint={{ bg: 'rgba(34,197,94,0.12)',  fg: 'var(--positive-green)' }}
                   label="Month P&L" value={fmtMoney(stats.pnl)} valueColor={monthPnlColor} />
          <KpiCard icon={BarChart3}    tint={{ bg: 'rgba(139,92,246,0.14)', fg: 'var(--accent-purple-light)' }}
                   label="Total Trades" value={stats.trades} />
          <KpiCard icon={TrendingUp}   tint={{ bg: 'rgba(34,197,94,0.12)',  fg: 'var(--positive-green)' }}
                   label="Winning Days" value={stats.winDays} valueColor="var(--positive-green)" />
          <KpiCard icon={TrendingDown} tint={{ bg: 'rgba(244,63,94,0.12)',  fg: 'var(--negative-red)' }}
                   label="Losing Days" value={stats.loseDays} valueColor="var(--negative-red)" />
        </div>

        {/* ── Calendar ── */}
        <div className="rounded-2xl overflow-hidden" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}>
          <div className="flex items-center justify-between px-4 sm:px-5 py-4" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: 'rgba(139,92,246,0.14)' }}>
                <CalendarDays size={16} style={{ color: 'var(--accent-purple-light)' }} />
              </div>
              <h2 className="text-base sm:text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
                {MONTH_NAMES[view.month]} {view.year}
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <button onClick={() => shiftMonth(-1)} aria-label="Previous month"
                      className="w-8 h-8 rounded-lg flex items-center justify-center transition-colors hover:bg-white/[0.08]"
                      style={{ background: 'var(--bg-card-hover)', color: 'var(--text-primary)' }}>
                <ChevronLeft size={15} />
              </button>
              <button onClick={goToday}
                      className="h-8 px-4 rounded-lg text-xs font-semibold transition-colors hover:bg-white/[0.06]"
                      style={{ background: 'var(--bg-primary)', color: 'var(--text-primary)', border: '1px solid var(--border-subtle)' }}>
                Today
              </button>
              <button onClick={() => shiftMonth(1)} aria-label="Next month"
                      className="w-8 h-8 rounded-lg flex items-center justify-center transition-colors hover:bg-white/[0.08]"
                      style={{ background: 'var(--bg-card-hover)', color: 'var(--text-primary)' }}>
                <ChevronRight size={15} />
              </button>
            </div>
          </div>

          <div className="p-2 sm:p-4">
            <div className="grid grid-cols-7 gap-1.5 sm:gap-2 mb-2">
              {WEEKDAYS.map(d => (
                <div key={d} className="text-center text-[11px] sm:text-xs font-medium py-2" style={{ color: 'var(--text-muted)' }}>{d}</div>
              ))}
            </div>
            <div className="space-y-1.5 sm:space-y-2">
              {weeks.map((week, wi) => (
                <div key={wi} className="grid grid-cols-7 gap-1.5 sm:gap-2">
                  {week.map((cell, ci) => cell ? (
                    <DayCell key={cell.key} cell={cell} data={dayMap[cell.key]}
                             hasEntry={!!entries[cell.key]} isToday={cell.key === today}
                             onOpen={setSelected} />
                  ) : <div key={`b${wi}-${ci}`} />)}
                </div>
              ))}
            </div>
          </div>

          {/* Legend */}
          <div className="flex items-center justify-center gap-5 py-3 text-[11px]"
               style={{ borderTop: '1px solid var(--border-subtle)', color: 'var(--text-muted)' }}>
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full" style={{ background: 'var(--positive-green)' }} />Profit</span>
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full" style={{ background: 'var(--negative-red)' }} />Loss</span>
            <span className="flex items-center gap-1.5"><BookOpen size={11} style={{ color: 'var(--accent-purple-light)' }} />Has journal</span>
          </div>
        </div>
      </div>

      <DayEntryModal
        dateKey={selected}
        day={selected ? dayMap[selected] : null}
        entry={selected ? entries[selected] : null}
        saving={saving}
        onClose={closeModal}
        onSave={handleSave}
        onReport={handleReport}
        onAnalytics={handleAnalytics}
        onShare={handleShare}
      />

      {/* Hidden printable report — visible only via window.print() */}
      <DayReport
        dateKey={printKey}
        day={printKey ? dayMap[printKey] : null}
        entry={printKey ? entries[printKey] : null}
        userName={user?.user_metadata?.full_name || user?.email}
        fmtDateTime={fmtDateTime}
        fmtNumericDateTime={fmtNumericDateTime}
      />
    </PageWrapper>
  )
}