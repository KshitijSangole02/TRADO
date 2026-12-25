import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, Link } from 'react-router-dom'
import toast, { Toaster } from 'react-hot-toast'
import {
  ArrowLeft, Undo2, Redo2, Camera, Maximize2, Minimize2, Settings, Activity, RotateCcw, AlertTriangle,
  Copy, ClipboardPaste, TrendingUp, TrendingDown, PlusSquare, Table, ListTree, Lock, Unlock, Trash2, Layers, Crosshair,
  Pause, CheckCircle2, ChevronDown, ArrowLeftRight, BarChart3, History, Globe, SkipBack, SkipForward, Rewind, Eye, EyeOff, FileClock,
} from 'lucide-react'
import PageWrapper from '../../components/layout/PageWrapper'
import PairIcon from '../../components/ui/PairIcon'
import BacktestChart from '../../components/backtest/BacktestChart'
import DrawingOverlay from '../../components/backtest/DrawingOverlay'
import DrawingToolbar from '../../components/backtest/DrawingToolbar'
import FavoritesBar from '../../components/backtest/FavoritesBar'
import Splitter from '../../components/backtest/Splitter'
import DrawingStyleBar, { DrawingSettingsDialog } from '../../components/backtest/DrawingStyleBar'
import IndicatorsDialog from '../../components/backtest/IndicatorsDialog'
import LayoutMenu from '../../components/backtest/LayoutMenu'
import OrderPanel from '../../components/backtest/OrderPanel'
import PositionsPanel from '../../components/backtest/PositionsPanel'
import AccountBar from '../../components/backtest/AccountBar'
import Popover from '../../components/backtest/Popover'
import { sessionRows } from '../../lib/backtest/sessionJump'
import ReplayBar from '../../components/backtest/ReplayBar'
import TimeframeMenu from '../../components/backtest/TimeframeMenu'
import StatusLine, { isMarketOpen } from '../../components/backtest/StatusLine'
import ChartSettingsDialog from '../../components/backtest/ChartSettingsDialog'
import ChartContextMenu from '../../components/backtest/ChartContextMenu'
import TableView from '../../components/backtest/TableView'
import ObjectTree from '../../components/backtest/ObjectTree'
import { useAuth } from '../../hooks/useAuth'
import { formatShortDateTime, useTimeFormat } from '../../hooks/useTimeFormat'
import * as api from '../../lib/backtest/api'
import * as E from '../../lib/backtest/engine'
import { getSpec, priceDigits, marginUsd } from '../../lib/backtest/specs'
import { computeStats, fmtUsd } from '../../lib/backtest/stats'
import {
  tfSecs as tfSecsOf, tfLabel, isValidTf, BASE_TF, BASE_SECS, anchorFor, DEFAULT_FAVORITE_TFS, loadSessionData, buildTfIndex, candlesToNextBar, firstIndexAtOrAfter, planWindow, plannedCandles, MAX_BASE_CANDLES, WINDOW_CANDLES,
} from '../../lib/backtest/data'
import { DEFAULT_RECENT_EMOJI } from '../../lib/backtest/emojiData'
import { mergeSettings, clone, symbolDescription } from '../../lib/backtest/chartSettings'
import { makeTimeFormatter } from '../../lib/backtest/timefmt'
import { TOOLS, cloneDrawing, defaultStyleFor, makeDrawing, reorderDrawing } from '../../lib/backtest/drawings'
import { PREFS_EVENT, hydratePrefs, readPref, rememberStyle, writePref } from '../../lib/backtest/prefs'
import DefaultToast from '../../components/notifications/DefaultToast'

/**
 * useState that survives reloads (preferences only — never anything about trades). The chart customisations are also
 * mirrored to the user's account (see lib/backtest/prefs) so they are kept for good, on every device; they re-read
 * themselves when the account's copy arrives and when they are reset (MT5 account disconnected).
 */
function useStored(key, initial) {
  const [v, setV] = useState(() => readPref(key, initial))
  const set = useCallback((next) => { setV(next); writePref(key, next) }, [key])
  useEffect(() => {
    const reread = () => setV(readPref(key, initial))
    window.addEventListener(PREFS_EVENT, reread)
    return () => window.removeEventListener(PREFS_EVENT, reread)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return [v, set]
}
const clr = (n) => (n > 0 ? 'var(--positive-green)' : n < 0 ? 'var(--negative-red)' : 'var(--text-primary)')
const isTyping = () => ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)

function TopBtn({ title, onClick, children, active, disabled }) {
  return (
    <button title={title} onClick={onClick} disabled={disabled}
            className="h-8 min-w-8 px-2 flex items-center justify-center gap-1.5 rounded-md text-[12.5px] font-medium transition-colors hover:bg-white/10 disabled:opacity-35 disabled:hover:bg-transparent"
            style={{ color: active ? 'var(--accent-purple-light)' : 'var(--text-secondary)', background: active ? 'rgba(139,92,246,0.15)' : undefined }}>
      {children}
    </button>
  )
}

/** Confirms a backward jump that would undo trades. */
function RewindConfirm({ clock, summary: u, onCancel, onConfirm }) {
  const lines = []
  const n = (c, w) => `${c} ${w}${c === 1 ? '' : 's'}`
  if (u.reopened) lines.push(`${n(u.reopened, 'trade')} that ${u.reopened === 1 ? 'was' : 'were'} open at that moment will be re-opened.`)
  if (u.undone) lines.push(`${n(u.undone, 'trade')} opened after that moment will be removed from the session.`)
  if (u.cancelledPositions) lines.push(`${n(u.cancelledPositions, 'open position')} opened after that moment will be cancelled.`)
  if (u.ordersRemoved) lines.push(`${n(u.ordersRemoved, 'pending order')} placed after that moment will be removed.`)
  if (u.ordersRestored) lines.push(`${n(u.ordersRestored, 'pending order')} will be pending again.`)
  if (u.pnlRemoved) lines.push(`Their profit and loss (${fmtUsd(u.pnlRemoved, { sign: true })}) is removed from your balance.`)
  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.6)' }} onPointerDown={onCancel}>
      <div className="w-full max-w-[440px] rounded-2xl p-6" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', boxShadow: '0 30px 100px rgba(0,0,0,0.7)' }} onPointerDown={(e) => e.stopPropagation()}>
        <h3 className="text-[17px] font-bold mb-1" style={{ color: 'var(--text-primary)' }}>Go back to {clock}?</h3>
        <p className="text-[13px] mb-3" style={{ color: 'var(--text-muted)' }}>Your account will be restored to how it was at that moment:</p>
        <ul className="space-y-1.5 mb-5">
          {lines.map(l => <li key={l} className="text-[13px] flex gap-2" style={{ color: 'var(--text-secondary)' }}><span style={{ color: 'var(--accent-purple-light)' }}>•</span>{l}</li>)}
        </ul>
        <p className="text-[12px] mb-5" style={{ color: 'var(--text-muted)' }}>Replaying forward from there plays the same candles again — you can trade them differently.</p>
        <div className="flex justify-end gap-2.5">
          <button type="button" onClick={onCancel} className="px-4 py-2 rounded-lg text-[13px] font-semibold hover:bg-white/5" style={{ color: 'var(--text-secondary)', border: '1px solid var(--border-subtle)' }}>Cancel</button>
          <button type="button" onClick={onConfirm} className="btn-primary px-5 py-2 rounded-lg text-[13px] font-semibold text-white">Go back</button>
        </div>
      </div>
    </div>
  )
}

/** A one-field name prompt. */
function NameDialog({ title, placeholder, onSubmit, onClose }) {
  const [v, setV] = useState('')
  const go = () => { const n = v.trim(); if (n) { onSubmit(n); onClose() } }
  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.6)' }} onPointerDown={onClose}>
      <div className="w-full max-w-[380px] rounded-2xl p-5" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }} onPointerDown={(e) => e.stopPropagation()}>
        <h3 className="text-[15px] font-bold mb-3" style={{ color: 'var(--text-primary)' }}>{title}</h3>
        <input autoFocus value={v} onChange={(e) => setV(e.target.value)} maxLength={40} placeholder={placeholder} onKeyDown={(e) => { if (e.key === 'Enter') go(); if (e.key === 'Escape') onClose(); e.stopPropagation() }}
               className="w-full h-10 rounded-lg px-3 text-[13px] outline-none mb-4" style={{ border: '1px solid var(--border-subtle)', background: 'var(--bg-primary)', color: 'var(--text-primary)' }} />
        <div className="flex justify-end gap-2.5">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-[13px] font-semibold hover:bg-white/5" style={{ color: 'var(--text-secondary)', border: '1px solid var(--border-subtle)' }}>Cancel</button>
          <button type="button" onClick={go} className="btn-primary px-5 py-2 rounded-lg text-[13px] font-semibold text-white">Save</button>
        </div>
      </div>
    </div>
  )
}

/** A yes / no confirmation. */
function ConfirmDialog({ title, children, confirmLabel, busy, onConfirm, onClose }) {
  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.6)' }} onPointerDown={onClose}>
      <div className="w-full max-w-[420px] rounded-2xl p-6" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', boxShadow: '0 30px 100px rgba(0,0,0,0.7)' }} onPointerDown={(e) => e.stopPropagation()}>
        <h3 className="text-[17px] font-bold mb-2" style={{ color: 'var(--text-primary)' }}>{title}</h3>
        <div className="text-[13px] leading-relaxed mb-5" style={{ color: 'var(--text-muted)' }}>{children}</div>
        <div className="flex justify-end gap-2.5">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-[13px] font-semibold hover:bg-white/5" style={{ color: 'var(--text-secondary)', border: '1px solid var(--border-subtle)' }}>Cancel</button>
          <button type="button" onClick={onConfirm} disabled={busy} className="btn-primary px-5 py-2 rounded-lg text-[13px] font-semibold text-white disabled:opacity-50">{confirmLabel}</button>
        </div>
      </div>
    </div>
  )
}

const Chip = ({ children, color, bg, border, title }) => (
  <span title={title} className="px-2 h-[22px] inline-flex items-center rounded-md text-[11px] font-semibold whitespace-nowrap flex-shrink-0"
        style={{ color: color || 'var(--text-secondary)', background: bg || 'rgba(255,255,255,0.06)', border: border ? `1px solid ${border}` : undefined }}>{children}</span>
)

/**
 * "Sessions" dropdown in the top bar — the four forex market sessions (Sydney, Tokyo, London, New York).
 * Each shows whether it is open at the REPLAY clock (not today's), its local hours with the right daylight-saving
 * zone for that date, and jumps the replay straight to its previous / next open.
 */
function MarketSessionsMenu({ now, startSec, endSec, tzFmt, is24h, onJump }) {
  const [open, setOpen] = useState(false)
  const anchor = useRef(null)
  const rows = useMemo(() => (now ? sessionRows(now, is24h) : []), [now, is24h])
  const inRange = (t) => t != null && t >= startSec && t < endSec
  const Jump = ({ t, label, icon: Icon, color }) => {
    const ok = inRange(t)
    return (
      <button type="button" disabled={!ok} onClick={() => { setOpen(false); onJump(t) }}
              title={ok ? undefined : t == null ? 'Not available' : t < startSec ? 'Before the start of this backtest' : 'After the end of this backtest'}
              className="flex-1 min-w-0 rounded-lg px-2.5 py-1.5 text-left transition-colors hover:bg-white/10 disabled:opacity-35 disabled:hover:bg-transparent"
              style={{ border: '1px solid var(--border-subtle)' }}>
        <span className="flex items-center gap-1 text-[10.5px] font-semibold" style={{ color }}><Icon size={11} />{label}</span>
        <span className="block text-[11px] mt-0.5 truncate tabular-nums" style={{ color: 'var(--text-secondary)' }}>{t != null ? tzFmt.clock(t) : '—'}</span>
      </button>
    )
  }
  return (
    <>
      <div ref={anchor}>
        <TopBtn title="Forex market sessions — jump the replay to a session open" onClick={() => setOpen(o => !o)} active={open} disabled={!now}>
          <Globe size={14} /> Sessions <ChevronDown size={13} />
        </TopBtn>
      </div>
      <Popover anchorRef={anchor} open={open} onClose={() => setOpen(false)} align="left" style={{ width: 352 }}>
        <div className="px-3.5 pt-3 pb-1">
          <p className="text-[12.5px] font-bold" style={{ color: 'var(--text-primary)' }}>Market sessions</p>
          <p className="text-[10.5px] mt-0.5" style={{ color: 'var(--text-muted)' }}>Jump the replay to a session open. Shown for the replay date, in chart time.</p>
        </div>
        <div className="p-2 space-y-2 max-h-[440px] overflow-y-auto">
          {rows.map(r => (
            <div key={r.id} className="rounded-xl p-2.5" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.05)' }}>
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: r.color, boxShadow: r.open ? `0 0 8px ${r.color}` : 'none', opacity: r.open ? 1 : 0.45 }} />
                <span className="text-[13px] font-semibold" style={{ color: 'var(--text-primary)' }}>{r.name} Session</span>
                <span className="ml-auto text-[10px] font-semibold px-1.5 py-0.5 rounded" style={r.open ? { color: '#22C55E', background: 'rgba(34,197,94,0.14)' } : { color: 'var(--text-muted)', background: 'rgba(255,255,255,0.06)' }}>{r.open ? 'OPEN' : 'CLOSED'}</span>
              </div>
              <p className="text-[11px] mt-1 ml-4" style={{ color: 'var(--text-muted)' }}>{r.hours} · {r.statusText}</p>
              <div className="flex gap-1.5 mt-2">
                <Jump t={r.prevOpen} label="Previous open" icon={SkipBack} color="var(--text-muted)" />
                <Jump t={r.nextOpen} label="Next open" icon={SkipForward} color={r.color} />
              </div>
            </div>
          ))}
        </div>
        <p className="px-3.5 py-2.5 text-[10px] leading-snug" style={{ color: 'var(--text-muted)', borderTop: '1px solid var(--border-subtle)' }}>
          Local hours Mon–Fri with daylight saving applied for the replay date — same model as Tools → Market Hours. Holidays aren’t modelled.
        </p>
      </Popover>
    </>
  )
}

export default function BacktestWorkspace() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  useEffect(() => { if (user?.id) hydratePrefs(user.id) }, [user?.id])      // the chart customisations saved on the account

  // ── load state ─────────────────────────────────────────────────────────
  const [session, setSession] = useState(null)
  const [phase, setPhase] = useState('loading')           // loading | ready | error
  const [error, setError] = useState('')
  const [progress, setProgress] = useState(null)
  const [data, setData] = useState(null)                   // { base, baseSecs }
  const [attempt, setAttempt] = useState(0)

  // ── replay / account ───────────────────────────────────────────────────
  const [count, setCount] = useState(0)
  const [engine, setEngine] = useState(null)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [selecting, setSelecting] = useState(false)
  const [tf, setTf] = useState('15m')

  // ── chart UI ───────────────────────────────────────────────────────────
  const [drawings, setDrawings] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [extraIds, setExtraIds] = useState([])            // more drawings picked with Ctrl / Cmd + click (selectedId is the first)
  const [tool, setTool] = useState('cursor')
  const [magnet, setMagnet] = useState(false)
  const [stay, setStay] = useState(false)
  const [lockAll, setLockAll] = useState(false)
  const [hideAll, setHideAll] = useState(false)
  const [emoji, setEmoji] = useStored('trado_bt_emoji', '🚀')
  const [recentEmoji, setRecentEmoji] = useStored('trado_bt_recent_emoji', DEFAULT_RECENT_EMOJI)
  const [favTfs, setFavTfs] = useStored('trado_bt_fav_tfs', DEFAULT_FAVORITE_TFS)
  const [favTools, setFavTools] = useStored('trado_bt_fav_tools', [])          // starred drawing tools
  const [favBarOpen, setFavBarOpen] = useStored('trado_bt_fav_bar', true)
  const [customTfs, setCustomTfs] = useStored('trado_bt_custom_tfs', [])
  const [indicators, setIndicators] = useState([])
  const [showIndicators, setShowIndicators] = useState(false)
  const [settingsFor, setSettingsFor] = useState(null)
  // chart settings (the Settings dialog) — saved per browser; `preview` shows unsaved edits while the dialog is open
  const [savedSettings, setSavedSettings] = useStored('trado_bt_settings', null)
  const settings = useMemo(() => mergeSettings(savedSettings), [savedSettings])
  const [preview, setPreview] = useState(null)
  const cs = preview || settings
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsTemplates, setSettingsTemplates] = useStored('trado_bt_settings_templates', [])
  const [chartTemplates, setChartTemplates] = useStored('trado_bt_chart_templates', [])
  const [scaleMode, setScaleMode] = useState({ auto: true, log: false, pct: false })
  const [ctx, setCtx] = useState(null)                     // right-click menu { x, y, price, time, drawingId, mini }
  const [tableOpen, setTableOpen] = useState(false)
  const [treeOpen, setTreeOpen] = useState(false)
  const [lockedTime, setLockedTime] = useState(null)
  const [rewindAsk, setRewindAsk] = useState(null)         // { T, result } while waiting for the user to confirm a rewind
  const [nameDialog, setNameDialog] = useState(null)
  const { timeFormat } = useTimeFormat()
  const [ticket, setTicket] = useState(null)
  const [layouts, setLayouts] = useState([])
  const [activeLayoutId, setActiveLayoutId] = useState(null)
  const [fullscreen, setFullscreen] = useState(false)
  const [replayOpen, setReplayOpen] = useStored('trado_bt_replay_open', true)
  const [manualDone, setManualDone] = useState(false)       // the user pressed Complete
  const [completeAsk, setCompleteAsk] = useState(false)
  const [finishing, setFinishing] = useState(false)
  const [rail, setRail] = useState('trade')
  const doneRef = useRef(false), doneAt = useRef({ count: -1, engine: null })
  const [, bump] = useState(0)

  // ── refs ───────────────────────────────────────────────────────────────
  const chartRef = useRef(null)
  const svgRef = useRef(null)
  const boxRef = useRef(null)
  const rootRef = useRef(null)
  const countRef = useRef(0)
  const engineRef = useRef(null)
  const idxCache = useRef(new Map())
  const history = useRef({ past: [], future: [], committed: [] })
  const dirty = useRef(false)
  const timer = useRef(null)
  const spent = useRef(0)
  const latest = useRef({})
  const orderRef = useRef(null)
  const clipRef = useRef(null)
  const pointerRef = useRef({ time: null, price: null })
  const csRef = useRef(cs)
  const drawingsLive = useRef([])
  const changeDrawingsRef = useRef(() => {})
  csRef.current = cs
  drawingsLive.current = drawings

  const spec = useMemo(() => getSpec(session?.symbol || ''), [session?.symbol])
  const base = data?.base
  // Every session replays on 1-minute candles; each chart timeframe is built from them (so timeframes can never disagree).
  const baseSecs = BASE_SECS
  const baseTf = BASE_TF
  const anchor = useMemo(() => anchorFor(session?.symbol || ''), [session?.symbol])   // where daily / weekly candles start
  // ── resizable panels: the order panel (width) and the positions panel (height); remembered per browser ──
  const ORDER_W = 268
  const [layout, setLayout] = useState(() => {
    try { const v = JSON.parse(localStorage.getItem('trado_bt_layout') || 'null'); return { orderW: Number(v?.orderW) || ORDER_W, posH: Number(v?.posH) || null, orderOpen: v?.orderOpen !== false } } catch { return { orderW: ORDER_W, posH: null, orderOpen: true } }
  })
  useEffect(() => { try { localStorage.setItem('trado_bt_layout', JSON.stringify(layout)) } catch { /* private mode */ } }, [layout])
  const bodyRef = useRef(null), posRef = useRef(null), dragFrom = useRef(0)
  const clampN = (n, lo, hi) => Math.max(lo, Math.min(hi, n))
  const moreRef = useRef(null)                 // set while the loaded candles stop short of the session end (fine timeframes load in windows)
  moreRef.current = data?.more || null
  const spread = Number(session?.spread) || 0

  const endCount = useMemo(() => {
    if (!base || !session) return 0
    return Math.min(base.length, firstIndexAtOrAfter(base, baseSecs, Math.floor(new Date(session.end_at).getTime() / 1000) + baseSecs))
  }, [base, baseSecs, session])

  const initialCount = useMemo(
    () => (base && session ? firstIndexAtOrAfter(base, baseSecs, Math.floor(new Date(session.start_at).getTime() / 1000) + baseSecs) : 0),
    [base, baseSecs, session])
  const candle = base && count > 0 ? base[count - 1] : null
  const now = candle ? candle.time + baseSecs : 0
  const atEnd = !!base && count >= endCount && !data?.more
  const baseDigits = priceDigits(spec, candle?.close)
  const digits = cs.symbol.precision === 'default' ? baseDigits : cs.symbol.precision
  const tzFmt = useMemo(() => makeTimeFormatter({ scales: cs.scales, timezone: cs.symbol.timezone, appHour12: timeFormat !== '24h' }),
    [cs.scales, cs.symbol.timezone, timeFormat])
  const description = symbolDescription(session?.symbol || '')
  const quote = candle ? { bid: candle.close, ask: candle.close + spread } : { bid: 0, ask: 0 }

  // ── persistence ────────────────────────────────────────────────────────
  latest.current = {
    cursor_time: candle ? now : null,
    state: { positions: engine?.positions || [], orders: engine?.orders || [] },
    drawings, indicators, chart_tf: tf, base_tf: baseTf,
    status: (atEnd && base) || doneRef.current ? 'completed' : 'active',
  }

  const flush = useCallback(async () => {
    if (!dirty.current || !session) return
    dirty.current = false
    try {
      await api.updateSession(id, { ...latest.current, time_spent_secs: (session.time_spent_secs || 0) + Math.round(spent.current) })
    } catch (e) {
      dirty.current = true
      toast.error(e.message || 'Could not save progress')
    }
  }, [id, session])

  const flushRef = useRef(flush)
  flushRef.current = flush
  const schedule = useCallback(() => {
    dirty.current = true
    clearTimeout(timer.current)
    timer.current = setTimeout(() => flushRef.current(), 1800)
  }, [])

  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') flushRef.current() }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', onHide)
    const tick = setInterval(() => { if (document.visibilityState === 'visible') spent.current += 1 }, 1000)
    return () => {
      document.removeEventListener('visibilitychange', onHide); window.removeEventListener('pagehide', onHide)
      clearInterval(tick); clearTimeout(timer.current)
      dirty.current = true; flushRef.current()            // leaving the page saves immediately
    }
  }, [])

  // ── load session + candles ─────────────────────────────────────────────
  useEffect(() => {
    if (!user) return
    const ctl = new AbortController()
    let cancelled = false
    setPhase('loading'); setError(''); setProgress(null)

    ;(async () => {
      try {
        const row = await api.getSession(id)
        if (!row) throw Object.assign(new Error('This backtest session was not found.'), { fatal: true })
        const trades = await api.listTrades(id)
        const startSec = Math.floor(new Date(row.start_at).getTime() / 1000)
        const endSec = Math.floor(new Date(row.end_at).getTime() / 1000)
        const onProgress = (p) => !cancelled && setProgress(p)
        // a range too long to hold at this candle size (e.g. a 1m session over months) opens as a window around where the replay is
        let more = null, d
        if (plannedCandles(startSec, endSec) > MAX_BASE_CANDLES) {
          const w = planWindow(row.cursor_time ? Number(row.cursor_time) : startSec, endSec)
          d = await loadSessionData({ symbol: row.symbol, fromSec: w.fromSec, toSec: w.toSec, signal: ctl.signal, onProgress })
          if (w.more) more = { endSec }
        } else {
          d = await loadSessionData({ symbol: row.symbol, startSec, endSec, signal: ctl.signal, onProgress })
        }
        if (cancelled) return

        const step = d.baseSecs
        const initial = row.cursor_time
          ? firstIndexAtOrAfter(d.base, step, Number(row.cursor_time) + 1)
          : firstIndexAtOrAfter(d.base, step, startSec + step)
        if (initial < 40) throw new Error(`There isn't enough verified price history before ${new Date(row.start_at).toLocaleDateString()} for ${row.symbol} (the data starts ${formatShortDateTime(d.base[0].time * 1000)}). Create a session with a later start date.`)

        const st0 = E.createState({ balance: Number(row.start_balance), leverage: row.leverage, spread: Number(row.spread) || 0 })
        const st = E.hydrateState(st0, { positions: row.state?.positions || [], orders: row.state?.orders || [], closed: trades })

        idxCache.current = new Map()
        engineRef.current = st; countRef.current = initial
        history.current = { past: [], future: [], committed: (row.drawings || []).filter(d => d.type !== 'alert') }
        doneRef.current = row.status === 'completed'; doneAt.current = { count: initial, engine: st }; setManualDone(doneRef.current)
        setSession({ ...row, base_tf: BASE_TF }); setData({ ...d, more }); setEngine(st); setCount(initial)
        setDrawings((row.drawings || []).filter(d => d.type !== 'alert')); setIndicators(row.indicators || [])
        setTf(isValidTf(row.chart_tf) ? row.chart_tf : '15m')
        setPhase('ready')

        const lastBar = d.base[d.base.length - 1]
        if (!more && lastBar.time + step < endSec - step * 3 && endSec < Date.now() / 1000) {
          toast(`Market data for ${row.symbol} ends ${formatShortDateTime(lastBar.time * 1000)} — the replay stops there.`, { icon: 'ℹ️', duration: 6000 })
        }
      } catch (e) {
        if (cancelled || e.name === 'AbortError') return
        setError(e.message || 'Could not load this session.'); setPhase('error')
      }
    })()

    api.listLayouts(user.id).then(l => !cancelled && setLayouts(l)).catch(() => {})
    return () => { cancelled = true; ctl.abort() }
  }, [id, user, attempt])

  // a session marked Complete by hand becomes active again as soon as the replay moves or an order changes
  useEffect(() => {
    if (!doneRef.current) return
    if (doneAt.current.count !== count || doneAt.current.engine !== engine) { doneRef.current = false; setManualDone(false) }
  }, [count, engine])

  // ── timeframe index (cached) ───────────────────────────────────────────
  const idx = useMemo(() => {
    if (!base) return null
    const key = `${tf}`
    if (!idxCache.current.has(key)) idxCache.current.set(key, buildTfIndex(base, tf, { anchor, hist: data?.hist }))
    return idxCache.current.get(key)
  }, [base, tf, anchor, data?.hist])
  const view = useMemo(() => (base && idx ? { base, idx, count } : null), [base, idx, count])

  // ── windowed candles: fetch the next stretch shortly before the replay reaches the end of what is loaded ──
  const extending = useRef(false)
  const extendRetryAt = useRef(0)
  useEffect(() => {
    const more = data?.more
    if (!more || !base || !session || extending.current || Date.now() < extendRetryAt.current) return
    if (count < base.length - Math.min(400, Math.floor(base.length * 0.1))) return
    extending.current = true
    ;(async () => {
      try {
        const step = baseSecs
        const fromSec = base[base.length - 1].time + step
        const toSec = Math.min(more.endSec, fromSec + WINDOW_CANDLES * step)
        const d = await loadSessionData({ symbol: session.symbol, fromSec, toSec, history: false })
        const lastT = base[base.length - 1].time
        const fresh = d.base.filter(c => c.time > lastT)
        idxCache.current = new Map()
        setData(prev => (prev && prev.base === base ? { ...prev, base: base.concat(fresh), more: toSec < more.endSec ? more : null } : prev))
        if (!fresh.length) { setData(prev => (prev ? { ...prev, more: null } : prev)); toast(`Market data for ${session.symbol} ends here — the replay stops.`, { icon: 'ℹ️', duration: 6000 }) }
      } catch (e) {
        if (e?.code === 'NO_DATA') { setData(prev => (prev ? { ...prev, more: null } : prev)); toast(`Market data for ${session.symbol} ends here — the replay stops.`, { icon: 'ℹ️', duration: 6000 }) }
        else { extendRetryAt.current = Date.now() + 15000; toast.error(e?.message || 'Could not load the next candles — will retry.') }
      } finally {
        extending.current = false
      }
    })()
  }, [count, data, base, baseSecs, session])
  const tfSecs = tfSecsOf(tf)

  // ── trading helpers ────────────────────────────────────────────────────
  const commit = useCallback((next) => { engineRef.current = next; setEngine(next); schedule() }, [schedule])

  const persistTrades = useCallback((trades) => {
    if (!trades.length || !user) return
    api.saveTrades(user.id, id, trades).catch(() => toast.error('A closed trade could not be synced — it will retry on the next save.'))
  }, [id, user])


  const announce = useCallback((events) => {
    const closed = []
    for (const ev of events) {
      if (ev.type === 'closed') {
        closed.push(ev.trade)
        const t = ev.trade
        const label = t.reason === 'tp' ? 'Take profit hit' : t.reason === 'sl' ? 'Stop loss hit' : t.reason === 'stopout' ? 'Stop-out' : 'Closed'
        ;(t.pnl >= 0 ? toast.success : toast.error)(`${label}: ${t.side === 'buy' ? 'Buy' : 'Sell'} ${t.lots} · ${fmtUsd(t.pnl, { sign: true })}`)
      } else if (ev.type === 'filled') {
        toast.success(`${ev.position.side === 'buy' ? 'Buy' : 'Sell'} order filled @ ${ev.position.entry}`)
      } else if (ev.type === 'rejected') {
        toast.error('A pending order was cancelled — not enough margin.')
      }
    }
    persistTrades(closed)
  }, [persistTrades])

  /** Step the replay forward n base candles, running every one through the engine. */
  const advance = useCallback((n) => {
    if (!base) return 0
    const cur = countRef.current
    const target = Math.min(endCount, cur + n)
    if (target <= cur) return 0
    let s = engineRef.current
    const events = []
    for (let i = cur; i < target; i++) {
      const c = base[i]
      const r = E.processCandle(s, spec, c, c.time + baseSecs)
      s = r.state
      if (r.events.length) events.push(...r.events)
    }
    countRef.current = target
    engineRef.current = s
    setCount(target); setEngine(s)
    schedule()
    if (events.length) announce(events)

    if (target >= endCount) {
      setPlaying(false)
      if (moreRef.current) toast('Loading the next candles… press play again in a moment.', { icon: '⏳' })
      else toast('You reached the end of the session range.', { icon: '🏁' })
    }
    return target - cur
  }, [base, endCount, spec, baseSecs, schedule, announce])

  const next = useCallback(() => {
    if (!idx) return
    advance(candlesToNextBar(idx, countRef.current, base.length))
  }, [advance, idx, base])

  // play loop
  useEffect(() => {
    if (!playing) return
    const t = setInterval(() => advance(1), Math.max(45, 1000 / speed))      // `speed` = updates per second, like TradingView
    return () => clearInterval(t)
  }, [playing, speed, advance])

  /** Put the replay clock back to market time T: re-open / undo trades, restore the balance, move the cursor. */
  const applyRewind = useCallback((T, result) => {
    setPlaying(false)
    const target = Math.max(initialCount, firstIndexAtOrAfter(base, baseSecs, T + 1))
    engineRef.current = result.state
    countRef.current = target
    setEngine(result.state); setCount(target)
    schedule()
    if (result.removedKeys.length) api.deleteTradesByKeys(id, result.removedKeys).catch(() => toast.error('Could not remove the undone trades from your saved session.'))
    const u = result.summary
    if (E.rewindAffectsAccount(u)) toast.success('Went back in time — your account was restored to that moment.')
  }, [initialCount, base, baseSecs, schedule, id])

  /** Jump the replay to market time T — forward replays candle by candle, backward rewinds (asking first if it changes trades). */
  const seekTo = useCallback((T) => {
    if (!base || !countRef.current) return
    const clockNow = base[countRef.current - 1].time + baseSecs
    const minClock = base[Math.max(0, initialCount - 1)].time + baseSecs
    setPlaying(false)
    if (T > clockNow) {
      const target = Math.min(endCount, firstIndexAtOrAfter(base, baseSecs, Math.floor(T) + 1))
      if (target > countRef.current) advance(target - countRef.current)
      return
    }
    if (T === clockNow) return
    let target = T
    if (T < minClock) { toast('That’s before the session start — going back to the start.', { icon: 'ℹ️' }); target = minClock }
    if (target >= clockNow) return
    const result = E.rewindState(engineRef.current, target)
    if (E.rewindAffectsAccount(result.summary)) setRewindAsk({ T: target, result })
    else applyRewind(target, result)
  }, [base, baseSecs, initialCount, endCount, advance, applyRewind])

  // Ctrl / ⌘ + wheel (and trackpad pinch) never zooms the browser tab on this screen; over anything on the chart —
  // drawings, position boxes, labels, legend, floating bars — the wheel zooms the chart, as on the bare chart.
  useEffect(() => {
    const onWheel = (e) => {
      if (e.ctrlKey || e.metaKey) e.preventDefault()
      const box = boxRef.current, t = e.target
      if (!box || !(t instanceof Element) || !box.contains(t)) return
      if (t.closest('.tv-lightweight-charts')) return          // the chart handles its own canvas
      if (t.closest('[data-bt-popover]')) return
      for (let el = t; el && el !== box; el = el.parentElement) {   // lists and panels keep their own scrolling
        if (el.scrollHeight > el.clientHeight + 1 && /(auto|scroll)/.test(window.getComputedStyle(el).overflowY)) return
      }
      e.preventDefault()
      chartRef.current?.wheel(e)
    }
    window.addEventListener('wheel', onWheel, { passive: false, capture: true })
    return () => window.removeEventListener('wheel', onWheel, { capture: true })
  }, [])

  // select-bar: the next click on the chart jumps to the end of that bar (forward or back)
  const onBoxPointerDown = (e) => {
    if (!selecting) { if (tool === 'cursor') setSelectedId(null); return }
    const proj = chartRef.current?.projector()
    const rect = boxRef.current?.getBoundingClientRect()
    if (!proj || !rect) return
    const t = proj.xToTime(e.clientX - rect.left - (chartRef.current?.pane().x || 0))
    setSelecting(false)
    if (t == null) return
    seekTo(Math.floor(t / tfSecs) * tfSecs + tfSecs)
  }

  // chart crosshair feed for the status line, the "+" button and the keyboard shortcuts
  const crossHook = useCallback((cb) => chartRef.current?.onCrosshair(cb) ?? (() => {}), [])
  useEffect(() => {
    if (phase !== 'ready') return
    return chartRef.current?.onCrosshair((info) => { if (info.price != null) pointerRef.current = { time: info.time, price: info.price } })
  }, [phase])

  const pnlOf = useCallback((pos) => (candle ? E.positionPnl(spec, pos, candle, spread) : 0), [candle, spec, spread])
  const projectPnl = useCallback((pos, price) => E.projectPnl(spec, pos, price), [spec])
  const acct = useMemo(() => (engine ? E.account(engine, spec, candle) : { balance: 0, floating: 0, equity: 0, margin: 0, freeMargin: 0 }), [engine, spec, candle])
  const stats = useMemo(() => computeStats(engine?.closed || [], Number(session?.start_balance) || 0), [engine?.closed, session?.start_balance])

  const avgRange = () => {
    const bars = (chartRef.current?.bars() || []).slice(-20)
    return bars.length ? bars.reduce((s, b) => s + (b.high - b.low), 0) / bars.length : (candle?.close || 1) * 0.002
  }
  const suggest = (side, entry) => {
    const d = avgRange() * 1.5
    const r = (n) => Number(n.toFixed(digits))
    return side === 'buy' ? { sl: r(entry - d), tp: r(entry + d * 2) } : { sl: r(entry + d), tp: r(entry - d * 2) }
  }

  /** Place an order. Used by the order ticket, the chart's Buy/Sell buttons and the right-click menu. */
  const placeOrder = (o) => {
    if (!candle) return false
    if (!(o.lots > 0)) { toast.error('Enter a volume first.'); return false }
    const base0 = { side: o.side, lots: o.lots, sl: o.sl ?? null, tp: o.tp ?? null }
    const r = o.orderType === 'market' || !o.orderType
      ? E.openMarket(engineRef.current, spec, base0, candle, now)
      : E.placePending(engineRef.current, spec, { ...base0, type: o.orderType, price: o.price }, candle, now)
    if (r.error) { toast.error(r.error); return false }
    commit(r.state)
    toast.success(o.orderType === 'market' || !o.orderType
      ? `${o.side === 'buy' ? 'Bought' : 'Sold'} ${r.position.lots} @ ${r.position.entry}`
      : `${o.orderType} order placed @ ${r.order.price}`)
    return true
  }
  const confirmTicket = () => { if (ticket && placeOrder(ticket)) setTicket(null) }

  /** Buy / Sell from the chart opens the order ticket. */
  const quickTrade = (side, { orderType, price } = {}) => {
    if (!orderRef.current) return
    setLayout(l => (l.orderOpen ? l : { ...l, orderOpen: true }))          // the ticket lives in the order panel — show it
    orderRef.current.startTicket(side, { orderType, price })
  }

  const modifyPosition = (pid, patch) => {
    const r = E.modifyPosition(engineRef.current, pid, patch)
    if (r.error) toast.error(r.error); else commit(r.state)
  }
  const modifyOrder = (oid, patch) => {
    const r = E.modifyOrder(engineRef.current, oid, patch)
    if (r.error) toast.error(r.error); else commit(r.state)
  }
  const quickLevel = (pid, key) => {
    const pos = engineRef.current.positions.find(p => p.id === pid)
    if (!pos) return
    const d = avgRange() * 1.5
    const up = (pos.side === 'buy') === (key === 'tp')
    const price = Number((pos.entry + (up ? d * (key === 'tp' ? 2 : 1) : -d * (key === 'tp' ? 2 : 1))).toFixed(digits))
    modifyPosition(pid, { [key]: price })
  }
  const closePosition = (pid) => {
    if (!candle) return
    const r = E.closePosition(engineRef.current, spec, pid, candle, now, 'manual')
    commit(r.state)
    if (r.trade) announce([{ type: 'closed', trade: r.trade }])
  }
  const closeAllPositions = () => {
    if (!candle) return
    const r = E.closeAll(engineRef.current, spec, candle, now, 'manual')
    commit(r.state)
    announce(r.trades.map(trade => ({ type: 'closed', trade })))
  }
  const cancelOrder = (oid) => commit(E.cancelOrder(engineRef.current, oid))
  /** Close a position at market and open the opposite one of the same size. */
  const reversePosition = (pid) => {
    if (!candle) return
    const pos = engineRef.current.positions.find(p => p.id === pid)
    if (!pos) return
    const closed = E.closePosition(engineRef.current, spec, pid, candle, now, 'manual')
    const opened = E.openMarket(closed.state, spec, { side: pos.side === 'buy' ? 'sell' : 'buy', lots: pos.lots }, candle, now)
    if (opened.error) { toast.error(`Couldn’t reverse: ${opened.error}`); return }
    commit(opened.state)
    if (closed.trade) announce([{ type: 'closed', trade: closed.trade }])
  }
  const markPrice = (pos) => (candle ? (pos.side === 'buy' ? candle.close : candle.close + spread) : pos.entry)

  // levels the chart must keep in view: open positions, pending orders and the order ticket
  const extraPrices = useMemo(() => {
    const out = []
    const add = (n) => { if (Number.isFinite(n) && n > 0) out.push(n) }
    for (const p of engine?.positions || []) { add(p.entry); add(p.sl); add(p.tp) }
    for (const o of engine?.orders || []) { add(o.price); add(o.sl); add(o.tp) }
    if (ticket) { add(ticket.sl); add(ticket.tp); if (ticket.orderType && ticket.orderType !== 'market') add(ticket.price) }
    return out
  }, [engine?.positions, engine?.orders, ticket?.sl, ticket?.tp, ticket?.price, ticket?.orderType])  // eslint-disable-line react-hooks/exhaustive-deps

  const trading = useMemo(() => ({
    positions: engine?.positions || [], orders: engine?.orders || [], pnlOf, projectPnl,
    projectTicketPnl: (t, price) => E.projectPnl(spec, { side: t.side, lots: t.lots, entry: t.orderType === 'market' ? t.entry : t.price }, price),
    onModifyPosition: modifyPosition, onModifyOrder: modifyOrder, onClosePosition: closePosition,
    onCancelOrder: cancelOrder, onQuickLevel: quickLevel, onReverse: reversePosition, markPrice,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [engine, pnlOf, projectPnl, spec, candle, digits])

  // ── drawings + history ─────────────────────────────────────────────────
  const changeDrawings = useCallback((nextList, committed) => {
    setDrawings(nextList)
    if (!committed) return
    const h = history.current
    if (nextList === h.committed) return
    h.past = [...h.past.slice(-49), h.committed]; h.future = []; h.committed = nextList
    schedule(); bump(n => n + 1)
  }, [schedule])

  changeDrawingsRef.current = changeDrawings

  const undo = () => {
    const h = history.current
    if (!h.past.length) return
    h.future = [h.committed, ...h.future]
    h.committed = h.past[h.past.length - 1]; h.past = h.past.slice(0, -1)
    setDrawings(h.committed); setSelectedId(null); schedule(); bump(n => n + 1)
  }
  const redo = () => {
    const h = history.current
    if (!h.future.length) return
    h.past = [...h.past, h.committed]
    h.committed = h.future[0]; h.future = h.future.slice(1)
    setDrawings(h.committed); setSelectedId(null); schedule(); bump(n => n + 1)
  }

  const selected = drawings.find(d => d.id === selectedId) || null
  const selectedSet = useMemo(() => new Set([selectedId, ...extraIds].filter(Boolean)), [selectedId, extraIds])
  const multi = selectedSet.size > 1
  const selectOne = useCallback((id) => { setSelectedId(id); setExtraIds([]) }, [])
  const toggleSelect = useCallback((id) => {
    if (id === selectedId) { setSelectedId(extraIds[0] ?? null); setExtraIds(e => e.slice(1)) }
    else if (extraIds.includes(id)) setExtraIds(e => e.filter(x => x !== id))
    else if (!selectedId) setSelectedId(id)
    else setExtraIds(e => [...e, id])
  }, [selectedId, extraIds])
  useEffect(() => { if (!selectedId && extraIds.length) setExtraIds([]) }, [selectedId, extraIds.length])
  const updateDrawing = (d) => {
    // the next drawing of this tool starts with the look the user just gave this one (TradingView does the same)
    const before = drawings.find(x => x.id === d.id)
    if (before && JSON.stringify(before.style) !== JSON.stringify(d.style)) rememberStyle(d.type, d.style)
    changeDrawings(drawings.map(x => (x.id === d.id ? d : x)), true)
  }
  const deleteSelected = () => {
    if (!selected) return
    const ids = multi ? selectedSet : new Set([selected.id])
    changeDrawings(drawings.filter(d => !ids.has(d.id) || d.locked), true); setSelectedId(null); setExtraIds([])
  }
  const duplicateSelected = () => {
    if (!selected) return
    const src = multi ? drawings.filter(d => selectedSet.has(d.id)) : [selected]
    const copies = src.map(d => cloneDrawing(d, tfSecs * 3, 0))
    changeDrawings([...drawings, ...copies], true); setSelectedId(copies[0].id); setExtraIds(copies.slice(1).map(c => c.id))
  }
  const clearAll = () => {
    if (!drawings.length) return
    if (window.confirm('Remove all drawings from this chart?')) { changeDrawings([], true); setSelectedId(null) }
  }

  /** Switch the chart timeframe. Every timeframe is built from the loaded 1m candles, so this is instant and never reloads data. */
  const changeTf = (k) => {
    if (!isValidTf(k) || k === tf) return
    setTf(k); schedule()
  }
  const pickTool = (t) => { setTool(t); setSelecting(false); if (t !== 'cursor') setSelectedId(null) }
  const toggleFavTool = (t) => {
    const has = favTools.includes(t)
    setFavTools(has ? favTools.filter(x => x !== t) : [...favTools, t])
    if (!has) setFavBarOpen(true)
  }
  const pickEmoji = (e) => {
    setEmoji(e)
    setRecentEmoji([e, ...recentEmoji.filter(x => x !== e)].slice(0, 18))
  }
  const changeIndicators = (list) => { setIndicators(list); schedule() }

  // ── layouts ────────────────────────────────────────────────────────────
  // ── chart extras: levels, execution marks ───────────────────────────────
  const barEnd = idx && count ? (idx.bars[idx.bucketOf[count - 1] + 1]?.time ?? idx.bars[idx.bucketOf[count - 1]].time + tfSecs) : null
  const levels = candle ? { lastClose: candle.close, countdownSecs: barEnd != null ? barEnd - now : null } : null
  const marks = useMemo(() => {
    const out = []
    const label = (side, kind, lots, price, pnl) => (kind === 'entry' ? `${side === 'buy' ? 'Buy' : 'Sell'} ${lots} @ ${price}` : `Close ${pnl >= 0 ? '+' : ''}${pnl}`)
    for (const t of engine?.closed || []) {
      out.push({ time: t.openedAt, side: t.side, kind: 'entry', text: label(t.side, 'entry', t.lots, t.entry) })
      out.push({ time: t.closedAt, side: t.side, kind: 'exit', pnl: t.pnl, text: label(t.side, 'exit', t.lots, t.exit, t.pnl) })
    }
    for (const p of engine?.positions || []) out.push({ time: p.openedAt, side: p.side, kind: 'entry', text: label(p.side, 'entry', p.lots, p.entry) })
    return out
  }, [engine?.closed, engine?.positions])

  // ── right-click menu actions ────────────────────────────────────────────
  const fmtPx = (n) => Number(n).toFixed(digits)
  const copyPrice = async (price) => {
    try { await navigator.clipboard.writeText(fmtPx(price)); toast.success(`Copied ${fmtPx(price)}`) } catch { toast.error('Couldn’t copy — the browser blocked clipboard access.') }
  }
  const copyDrawing = () => { if (selected) { clipRef.current = JSON.parse(JSON.stringify(selected)); toast.success('Drawing copied', { duration: 1500 }) } }
  const pasteDrawing = (at) => {
    const src = clipRef.current
    if (!src) return
    const p0 = src.points[0]
    const copy = cloneDrawing(src, at?.time != null ? at.time - p0.time : tfSecs * 3, at?.price != null ? at.price - p0.price : 0)
    changeDrawings([...drawings, copy], true); setSelectedId(copy.id)
  }
  const orderKind = (side, price) => (side === 'buy' ? (price < quote.ask ? 'limit' : 'stop') : (price > quote.bid ? 'limit' : 'stop'))
  const tradeAt = (side, price) => quickTrade(side, { orderType: orderKind(side, price), price: Number(fmtPx(price)) })
  const addOrderAt = (price) => { const side = price < quote.ask ? 'buy' : 'sell'; tradeAt(side, price) }

  const saveChartTemplate = (name) => {
    setChartTemplates([...chartTemplates.filter(t => t.name !== name), { name, settings: cs, indicators }])
    toast.success(`Chart template “${name}” saved`)
  }
  const applyChartTemplate = (t) => {
    setSavedSettings(mergeSettings(t.settings)); changeIndicators((t.indicators || []).map(i => ({ ...i })))
    toast.success(`Applied “${t.name}”`, { duration: 1800 })
  }

  /** The same four commands as TradingView's "Visual order"; the candles are one of the layers. */
  const moveOrder = (id, mode) => {
    const next = reorderDrawing(drawings, id, mode)
    if (next !== drawings) changeDrawings(next, true)
  }
  const patchDrawing = (d, patch) => changeDrawings(drawings.map(x => (x.id === d.id ? { ...x, ...patch } : x)), true)
  /** Long ⇄ Short: the same entry and width, target and stop mirrored around the entry. */
  const reverseDrawing = (d) => {
    const [e, t, sl] = d.points
    const mirror = (p) => ({ ...p, price: 2 * e.price - p.price })
    changeDrawings(drawings.map(x => (x.id === d.id ? { ...x, type: d.type === 'long' ? 'short' : 'long', points: [e, mirror(t), mirror(sl)] } : x)), true)
  }
  const TPL_KEY = 'trado_bt_drawing_templates'
  const drawingMenu = (d, m) => {
    const spec = TOOLS[d.type] || {}
    const name = (spec.label || d.type).toLowerCase()
    const isPos = d.type === 'long' || d.type === 'short'
    const entryPrice = d.points?.[0]?.price ?? m.price
    const items = []
    items.push(
      { label: 'Settings…', icon: Settings, onClick: () => setSettingsFor(d) },
      {
        label: 'Template',
        children: [
          { label: 'Save as default', onClick: () => { const all = readPref(TPL_KEY, {}) || {}; all[d.type] = { ...d.style }; writePref(TPL_KEY, all); toast.success(`Saved as the default ${name}`, { duration: 1500 }) } },
          { label: 'Apply default', onClick: () => { const saved = (readPref(TPL_KEY, {}) || {})[d.type]; patchDrawing(d, { style: { ...defaultStyleFor(d.type), ...(saved || {}) } }) } },
          { label: 'Reset settings', onClick: () => patchDrawing(d, { style: defaultStyleFor(d.type) }) },
        ],
      },
      {
        label: 'Visual order', icon: Layers,
        children: [
          { label: 'Bring to front', onClick: () => moveOrder(d.id, 'front') },
          { label: 'Bring forward', onClick: () => moveOrder(d.id, 'forward') },
          { label: 'Send backward', onClick: () => moveOrder(d.id, 'backward') },
          { label: 'Send to back', onClick: () => moveOrder(d.id, 'back') },
        ],
      },
      { label: 'Visibility on intervals', icon: FileClock, onClick: () => setSettingsFor(d) },
      { label: 'Object tree', icon: ListTree, onClick: () => setTreeOpen(true) },
      { type: 'sep' },
    )
    if (isPos) items.push({ label: `Create limit order…`, icon: PlusSquare, onClick: () => addOrderAt(entryPrice) }, { type: 'sep' })
    items.push(
      { label: 'Clone', shortcut: 'Ctrl + Drag', icon: Copy, onClick: duplicateSelected },
      { label: 'Copy', shortcut: 'Ctrl + C', icon: ClipboardPaste, onClick: copyDrawing },
    )
    if (isPos) items.push({ label: 'Reverse', icon: ArrowLeftRight, onClick: () => reverseDrawing(d) })
    items.push(
      { type: 'sep' },
      { label: d.locked ? 'Unlock' : 'Lock', icon: d.locked ? Unlock : Lock, onClick: () => patchDrawing(d, { locked: !d.locked }) },
      { label: 'Hide', icon: EyeOff, onClick: () => { patchDrawing(d, { visible: false }); setSelectedId(null) } },
      { label: 'Remove', shortcut: 'Del', icon: Trash2, danger: true, onClick: () => { changeDrawings(drawings.filter(x => x.id !== d.id), true); setSelectedId(null) } },
    )
    return items
  }

  const buildMenu = (m) => {
    const lots = orderRef.current?.getLots()
    const lot = lots ? `${lots} ` : ''
    const buyType = orderKind('buy', m.price), sellType = orderKind('sell', m.price)
    const trade = [
      { label: `Buy ${lot}${session.symbol} @ ${fmtPx(m.price)} ${buyType}`, shortcut: 'Alt + Shift + B', icon: TrendingUp, onClick: () => tradeAt('buy', m.price) },
      { label: `Sell ${lot}${session.symbol} @ ${fmtPx(m.price)} ${sellType}`, shortcut: 'Alt + Shift + S', icon: TrendingDown, onClick: () => tradeAt('sell', m.price) },
      { label: `Add order on ${session.symbol} at ${fmtPx(m.price)}…`, shortcut: 'Shift + T', icon: PlusSquare, onClick: () => addOrderAt(m.price) },
    ]
    if (m.mini) return trade
    if (m.drawingId) {
      const d = drawings.find(x => x.id === m.drawingId)
      if (d) return drawingMenu(d, m)
    }
    const nDraw = drawings.length
    const items = []
    items.push(
      { label: 'Reset chart view', shortcut: 'Alt + R', icon: RotateCcw, onClick: () => chartRef.current?.fit() },
      { type: 'sep' },
      { label: `Copy price ${fmtPx(m.price)}`, onClick: () => copyPrice(m.price) },
      { label: 'Paste', shortcut: 'Ctrl + V', disabled: !clipRef.current, onClick: () => pasteDrawing(m) },
      { type: 'sep' }, ...trade, { type: 'sep' },
      { label: lockedTime != null ? 'Unlock vertical cursor line' : 'Lock vertical cursor line by time', icon: lockedTime != null ? Unlock : Lock, onClick: () => setLockedTime(lockedTime != null ? null : m.time) },
      { type: 'sep' },
      { label: 'Table view', icon: Table, onClick: () => setTableOpen(true) },
      { label: 'Object tree', icon: ListTree, onClick: () => setTreeOpen(true) },
      {
        label: 'Chart template', icon: Layers,
        children: [
          { label: 'Save chart template…', onClick: () => setNameDialog({ title: 'Save chart template', placeholder: 'Template name', onSubmit: saveChartTemplate }) },
          ...(chartTemplates.length ? [{ type: 'sep' }, ...chartTemplates.map(t => ({ label: t.name, onClick: () => applyChartTemplate(t) })), { type: 'sep' }, { label: 'Delete all templates', danger: true, onClick: () => setChartTemplates([]) }] : []),
        ],
      },
      { type: 'sep' },
    )
    if (nDraw) items.push({ label: `Remove ${nDraw} drawing${nDraw === 1 ? '' : 's'}`, onClick: clearAll })
    if (indicators.length) items.push({ label: `Remove ${indicators.length} indicator${indicators.length === 1 ? '' : 's'}`, onClick: () => changeIndicators([]) })
    if (nDraw || indicators.length) items.push({ type: 'sep' })
    items.push({ label: 'Settings…', icon: Settings, onClick: () => setSettingsOpen(true) })
    return items
  }

  const onContextMenu = (e) => {
    e.preventDefault()
    const proj = chartRef.current?.projector(), rect = svgRef.current?.getBoundingClientRect() || boxRef.current?.getBoundingClientRect()
    if (!proj || !rect || !candle) { setCtx(null); return }
    const x = e.clientX - rect.left, y = e.clientY - rect.top
    const m = proj.toMarket({ x, y }, {})
    const price = m?.price ?? candle.close
    const dEl = e.target.closest?.('[data-draw-id]')
    const drawingId = dEl?.getAttribute('data-draw-id') || null
    if (drawingId) setSelectedId(drawingId)
    setCtx({ x: e.clientX, y: e.clientY, price, time: m?.time ?? now, drawingId })
  }

  const layoutData = () => ({ tf, drawings, indicators, settings })
  const saveLayoutAs = async (name) => {
    try {
      const row = await api.saveLayout(user.id, name, layoutData())
      setLayouts(ls => [...ls.filter(l => l.id !== row.id && l.name !== row.name), row].sort((a, b) => a.name.localeCompare(b.name)))
      setActiveLayoutId(row.id); toast.success(`Layout “${name}” saved`)
    } catch (e) { toast.error(e.message) }
  }
  const updateLayout = (l) => saveLayoutAs(l.name)
  const loadLayout = (l) => {
    const d = l.data || {}
    if (d.tf && tfSecsOf(d.tf) >= baseSecs) setTf(d.tf)
    changeDrawings((d.drawings || []).filter(x => x.type !== 'alert'), true); setSelectedId(null)
    setIndicators(d.indicators || []); if (d.settings) setSavedSettings(mergeSettings(d.settings))
    setActiveLayoutId(l.id); schedule()
  }
  const renameLayout = async (lid, name) => {
    try { await api.renameLayout(lid, name); setLayouts(ls => ls.map(l => (l.id === lid ? { ...l, name } : l))) } catch (e) { toast.error(e.message) }
  }
  const deleteLayout = async (l) => {
    try { await api.deleteLayout(l.id); setLayouts(ls => ls.filter(x => x.id !== l.id)); if (activeLayoutId === l.id) setActiveLayoutId(null) } catch (e) { toast.error(e.message) }
  }

  // ── screenshot / fullscreen ────────────────────────────────────────────
  const screenshot = async () => {
    const canvas = await chartRef.current?.screenshot(svgRef.current)
    if (!canvas) return
    canvas.toBlob((blob) => {
      if (!blob) return
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `${session.symbol}-${tf}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.png`
      a.click(); URL.revokeObjectURL(a.href)
    })
  }
  useEffect(() => {
    const h = () => setFullscreen(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', h)
    return () => document.removeEventListener('fullscreenchange', h)
  }, [])
  /** TradingView's Replay button: opening it starts "Select bar" (trim the chart at a candle); pressing it again closes replay. */
  const closeReplay = () => { setPlaying(false); setSelecting(false); setReplayOpen(false) }
  const toggleReplay = () => {
    if (replayOpen) { closeReplay(); return }
    setReplayOpen(true); setPlaying(false); setSelecting(true)
  }
  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen()
    else rootRef.current?.requestFullscreen?.()
  }

  // ── keyboard ───────────────────────────────────────────────────────────
  useEffect(() => {
    const onKey = (e) => {
      if (phase !== 'ready') return
      if (isTyping()) return
      const k = e.key
      if (e.shiftKey && k === 'ArrowRight') { e.preventDefault(); setPlaying(false); next(); return }
      if (e.shiftKey && k === 'ArrowDown') { e.preventDefault(); if (!atEnd) setPlaying(p => !p); return }
      if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return }
      if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'y') { e.preventDefault(); redo(); return }
      if (k === 'Delete' || k === 'Backspace') { if (selected && !selected.locked) { e.preventDefault(); deleteSelected() } return }
      if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'c') { if (selected) { e.preventDefault(); copyDrawing() } return }
      if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'v') { if (clipRef.current) { e.preventDefault(); pasteDrawing(pointerRef.current) } return }
      if (k === 'Escape') { setTool('cursor'); setSelectedId(null); setSelecting(false); setTicket(null); setCtx(null); return }
      if (e.altKey) {
        const code = (e.code || '').replace('Key', '')
        const px = pointerRef.current.price
        if (!e.shiftKey && code === 'R') { e.preventDefault(); chartRef.current?.fit(); return }
        if (e.shiftKey && code === 'B') { e.preventDefault(); tradeAt('buy', px ?? candle?.close); return }
        if (e.shiftKey && code === 'S') { e.preventDefault(); tradeAt('sell', px ?? candle?.close); return }
        const combo = `${e.shiftKey ? 'shift+' : ''}${code}`.toLowerCase()
        const hit = Object.entries(TOOLS).find(([, t]) => t.key && t.key.toLowerCase() === combo)
        if (hit) { e.preventDefault(); setTool(hit[0]) }
      }
      if (e.shiftKey && !e.altKey && !e.ctrlKey && k.toLowerCase() === 't') { e.preventDefault(); addOrderAt(pointerRef.current.price ?? candle?.close); return }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // ── render ─────────────────────────────────────────────────────────────
  const clock = candle ? tzFmt.clock(now) : ''
  const startSec = session ? Math.floor(new Date(session.start_at).getTime() / 1000) : 0
  const endSec = session ? Math.floor(new Date(session.end_at).getTime() / 1000) : 0
  const prog = data?.more || data?.windowed
    ? Math.max(0, Math.min(1, (now - startSec) / Math.max(1, endSec - startSec)))
    : endCount > initialCount ? (count - initialCount) / (endCount - initialCount) : 0
  const toInput = (s) => { const d = new Date(s * 1000), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}` }

  /** Drag / click on the replay timeline: 0 = session start, 1 = session end. */
  const seekFrac = (f) => { if (base && session && endSec > startSec) seekTo(Math.floor(startSec + f * (endSec - startSec))) }

  /** Pause: stop the replay, save everything and go back to the session overview. */
  const pauseSession = async () => {
    setPlaying(false)
    dirty.current = true
    await flushRef.current()
    navigate(`/backtesting/${id}`)
  }
  /** Complete: mark the session finished (open positions are left as they are) and show the overview. */
  const finishSession = async () => {
    if (finishing) return
    setFinishing(true); setPlaying(false)
    doneRef.current = true; doneAt.current = { count: countRef.current, engine: engineRef.current }; setManualDone(true)
    try {
      await api.updateSession(id, { ...latest.current, status: 'completed', time_spent_secs: (session.time_spent_secs || 0) + Math.round(spent.current) })
      dirty.current = false
      toast.success('Session completed')
      navigate(`/backtesting/${id}`)
    } catch (e) {
      toast.error(e.message || 'Could not complete the session')
      setFinishing(false); setCompleteAsk(false)
    }
  }
  /** Right-hand icon rail: open the panel and bring one of its sections into view. */
  const openRail = (section) => {
    setRail(section)
    setLayout(l => (l.orderOpen ? l : { ...l, orderOpen: true }))
    setTimeout(() => orderRef.current?.scrollTo(section), 60)
  }
  const isDone = (atEnd && !!base) || manualDone

  if (phase === 'error') {
    return (
      <PageWrapper flush>
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="glass-card max-w-md w-full p-8 text-center">
            <AlertTriangle size={28} className="mx-auto mb-3" style={{ color: '#F59E0B' }} />
            <h2 className="text-lg font-bold mb-1.5" style={{ color: 'var(--text-primary)' }}>Couldn’t open this session</h2>
            <p className="text-[13px] mb-5" style={{ color: 'var(--text-muted)' }}>{error}</p>
            <div className="flex gap-2 justify-center">
              <Link to={`/backtesting/${id}`} className="px-4 py-2 rounded-lg text-[13px] font-semibold" style={{ border: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}>Back</Link>
              <button onClick={() => setAttempt(a => a + 1)} className="btn-primary px-4 py-2 rounded-lg text-[13px] font-semibold text-white flex items-center gap-1.5"><RotateCcw size={14} /> Try again</button>
            </div>
          </div>
        </div>
      </PageWrapper>
    )
  }

  const loadingMsg = phase === 'loading'
    ? (progress ? `Loading ${session?.symbol || ''} 1m candles… ${Math.round((progress.loaded / Math.max(1, progress.total)) * 100)}%` : 'Opening session…')
    : null

  return (
    <PageWrapper flush>
      <div ref={rootRef} className="flex-1 min-h-0 flex flex-col" style={{ background: 'var(--bg-primary)' }}>
        {/* ── session bar ── symbol · status · balance / P&L · replay · sessions · pause · complete.
             Every dropdown renders through <Popover> (a portal), so nothing is clipped and no scrollbar can appear. */}
        <div className="flex-shrink-0 flex items-center gap-2 px-2 h-11" style={{ background: 'var(--bg-card)', borderBottom: '1px solid var(--border-subtle)' }}>
          <div className="flex items-center gap-2 min-w-0 flex-shrink-0">
            <TopBtn title="Back to session overview" onClick={() => navigate(`/backtesting/${id}`)}><ArrowLeft size={16} /></TopBtn>
            {session && (<>
              <PairIcon symbol={session.symbol} size={20} />
              <span className="text-[14px] font-bold whitespace-nowrap" style={{ color: 'var(--text-primary)' }} title={session.name}>{session.symbol}</span>
              <span className="hidden sm:inline-flex"><Chip>{session.symbol} {tfLabel(tf)}</Chip></span>
              <Chip color={isDone ? 'var(--accent-purple-light)' : '#22C55E'} bg={isDone ? 'rgba(139,92,246,0.14)' : 'rgba(34,197,94,0.12)'}>{isDone ? 'Completed' : 'Active'}</Chip>
              <span className="hidden md:inline-flex"><Chip title="Leverage">1:{session.leverage}</Chip></span>
            </>)}
          </div>

          <div className="flex-1 min-w-0 flex items-center justify-center gap-5">
            <div className="hidden lg:flex items-center gap-5 text-[12.5px] whitespace-nowrap">
              <span style={{ color: 'var(--text-muted)' }}>Balance <b className="tabular-nums ml-1" style={{ color: 'var(--text-primary)' }}>{fmtUsd(acct.balance, { sign: true })}</b></span>
              <span style={{ color: 'var(--text-muted)' }}>P&L <b className="tabular-nums ml-1" style={{ color: clr(acct.equity - (Number(session?.start_balance) || 0)) }}>{fmtUsd(acct.equity - (Number(session?.start_balance) || 0), { sign: true })}</b></span>
            </div>
            <div className="flex items-center gap-1">
              <TopBtn title="Show / hide the replay controls" onClick={toggleReplay} active={replayOpen}><History size={14} /> Replay</TopBtn>
              <MarketSessionsMenu now={now} startSec={startSec} endSec={endSec} tzFmt={tzFmt} is24h={timeFormat === '24h'} onJump={seekTo} />
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-shrink-0">
            <button type="button" onClick={pauseSession} disabled={phase !== 'ready'} title="Save your progress and go back to the session overview"
                    className="h-8 px-3 rounded-md text-[12.5px] font-semibold flex items-center gap-1.5 hover:bg-white/10 disabled:opacity-40" style={{ color: 'var(--text-secondary)', border: '1px solid var(--border-subtle)' }}>
              <Pause size={13} /> <span className="hidden sm:inline">Pause</span>
            </button>
            <button type="button" onClick={() => setCompleteAsk(true)} disabled={phase !== 'ready' || isDone} title="Finish this session"
                    className="h-8 px-3 rounded-md text-[12.5px] font-semibold flex items-center gap-1.5 hover:bg-white/5 disabled:opacity-40" style={{ color: 'var(--accent-purple-light)', border: '1px solid rgba(139,92,246,0.55)' }}>
              <CheckCircle2 size={14} /> <span className="hidden sm:inline">Complete</span>
            </button>
          </div>
        </div>

        {/* ── chart toolbar ── timeframes · indicators · undo / redo · layouts · settings · screenshot · fullscreen */}
        <div className="flex-shrink-0 flex items-center gap-1 px-2 h-10" style={{ background: 'var(--bg-card)', borderBottom: '1px solid var(--border-subtle)' }}>
          <div className="flex items-center gap-1 min-w-0 flex-1 overflow-x-auto [&::-webkit-scrollbar]:hidden" style={{ scrollbarWidth: 'none' }}>
            <TimeframeMenu value={tf} onChange={changeTf} baseTf={baseTf} favorites={favTfs} onFavorites={setFavTfs} recentCustom={customTfs} onRecentCustom={setCustomTfs} />
            <div className="w-px h-5 mx-1 flex-shrink-0" style={{ background: 'var(--border-subtle)' }} />
            <TopBtn onClick={() => setShowIndicators(true)} active={indicators.length > 0}><Activity size={15} /> Indicators{indicators.length ? ` (${indicators.length})` : ''}</TopBtn>
            <TopBtn title={replayOpen ? 'Close replay' : 'Replay — pick a bar to trim the chart, then play'} onClick={toggleReplay} active={replayOpen}><Rewind size={15} /> Replay</TopBtn>
            <TopBtn title="Undo (Ctrl+Z)" onClick={undo} disabled={!history.current.past.length}><Undo2 size={15} /></TopBtn>
            <TopBtn title="Redo (Ctrl+Y)" onClick={redo} disabled={!history.current.future.length}><Redo2 size={15} /></TopBtn>
          </div>

          <div className="flex items-center gap-1 flex-shrink-0">
            <LayoutMenu layouts={layouts} activeId={activeLayoutId} onSave={saveLayoutAs} onUpdate={updateLayout} onLoad={loadLayout} onRename={renameLayout} onDelete={deleteLayout} />
            <TopBtn title="Settings" onClick={() => setSettingsOpen(true)} active={settingsOpen}><Settings size={15} /></TopBtn>
            <TopBtn title="Fullscreen" onClick={toggleFullscreen}>{fullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}</TopBtn>
            <TopBtn title="Save a screenshot" onClick={screenshot}><Camera size={15} /></TopBtn>
          </div>
        </div>

        {/* ── body ── */}
        <div ref={bodyRef} className="flex-1 min-h-0 flex">
          <DrawingToolbar tool={tool} onTool={pickTool} favorites={favTools} onToggleFavorite={toggleFavTool} favBarOpen={favBarOpen} onToggleFavBar={() => setFavBarOpen(!favBarOpen)}
                          magnet={magnet} onMagnet={() => setMagnet(m => !m)} stay={stay} onStay={() => setStay(s => !s)}
                          lockAll={lockAll} onLock={() => setLockAll(l => !l)} hideAll={hideAll} onHide={() => setHideAll(h => !h)}
                          onClear={clearAll} emoji={emoji} onEmoji={pickEmoji} recentEmoji={recentEmoji} hasDrawings={drawings.length > 0} />

          <div className="flex-1 min-w-0 flex flex-col">
            <div ref={boxRef} className="flex-1 min-h-0 relative" onPointerDown={onBoxPointerDown} onContextMenu={onContextMenu} style={{ cursor: selecting ? 'crosshair' : undefined }}>
              <BacktestChart ref={chartRef} view={view} tf={tf} tfName={tfLabel(tf)} digits={digits} indicators={indicators} cs={cs} tzFmt={tzFmt}
                             symbol={session?.symbol || ''} description={description} scaleMode={scaleMode} onScaleMode={setScaleMode} marks={marks}
                             loading={loadingMsg} extraPrices={extraPrices} onClosePane={(ids) => changeIndicators(indicators.filter(i => !ids.includes(i.id)))}>
                {(capi) => (<>
                  <DrawingOverlay api={capi} getPane={() => chartRef.current?.pane() || { w: 0, h: 0, x: 0 }} tfSecs={tfSecs} tfKey={tf} digits={digits}
                                  drawings={drawings} onDrawingsChange={changeDrawings} selectedId={selectedId} onSelect={selectOne} selectedIds={selectedSet} onToggleSelect={toggleSelect}
                                  tool={tool} onToolChange={setTool} stayInDrawing={stay} magnet={magnet} lockAll={lockAll} hideAll={hideAll} emoji={emoji}
                                  onZoom={(r) => chartRef.current?.zoomTo(r)} trading={trading}
                                  ticket={ticket} onTicketChange={(p) => setTicket(t => (t ? { ...t, ...p } : t))}
                                  svgRef={svgRef}
                                  cs={cs} levels={levels} tzFmt={tzFmt} spec={spec} lockedTime={lockedTime}
                                  selecting={selecting} onCrosshair={crossHook} onPlus={(x, y, price) => setCtx({ x, y, price, time: now, mini: true })} />
                  <StatusLine cs={cs} symbol={session?.symbol || ''} description={description} tfLabel={tfLabel(tf)} spec={spec} digits={digits}
                              getBars={capi.getBars} version={capi.version} onCrosshair={crossHook} quote={candle ? quote : null}
                              marketOpen={candle ? isMarketOpen(spec, now) : true} clockSecs={now}
                              onSell={() => quickTrade('sell')} onBuy={() => quickTrade('buy')}
                              indicators={indicators} indicatorValues={() => chartRef.current?.indicatorValues()} onSettings={() => setShowIndicators(true)}
                              onToggle={(iid) => changeIndicators(indicators.map(i => (i.id === iid ? { ...i, visible: i.visible === false } : i)))}
                              onRemove={(iid) => changeIndicators(indicators.filter(i => i.id !== iid))} />
                </>)}
              </BacktestChart>

              {favBarOpen && favTools.length > 0 && <FavoritesBar tools={favTools} tool={tool} onTool={pickTool} />}

              {tableOpen && <TableView getBars={() => chartRef.current?.bars() || []} version={count} tzFmt={tzFmt} digits={digits} tfSecs={tfSecs} symbol={session?.symbol || ''} tfLabel={tfLabel(tf)} onClose={() => setTableOpen(false)} />}
              {treeOpen && (
                <ObjectTree drawings={drawings} indicators={indicators} selectedId={selectedId} digits={digits} onSelect={selectOne}
                            onChangeDrawing={updateDrawing} onDeleteDrawing={(did) => { changeDrawings(drawings.filter(d => d.id !== did), true); if (selectedId === did) setSelectedId(null) }}
                            onToggleIndicator={(iid) => changeIndicators(indicators.map(i => (i.id === iid ? { ...i, visible: i.visible === false } : i)))}
                            onRemoveIndicator={(iid) => changeIndicators(indicators.filter(i => i.id !== iid))} onIndicatorSettings={() => setShowIndicators(true)} onClose={() => setTreeOpen(false)} />
              )}

              {tool === 'cursor' && selected && !multi && !hideAll && (
                <DrawingStyleBar drawing={selected} onChange={updateDrawing} onDelete={deleteSelected} onDuplicate={duplicateSelected} onSettings={() => setSettingsFor(selected)} />
              )}

              {selecting && (
                <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 px-3.5 py-2 rounded-lg text-[12.5px] font-medium"
                     style={{ background: 'rgba(139,92,246,0.95)', color: '#fff', boxShadow: '0 8px 30px rgba(0,0,0,0.4)' }}>
                  Click any candle to jump to it — forward or back · Esc to cancel
                </div>
              )}
              {tool !== 'cursor' && tool !== 'zoom' && (
                <div className="absolute bottom-3 left-3 z-20 px-2.5 py-1 rounded-md text-[11.5px]" style={{ background: 'rgba(17,17,22,0.85)', color: 'var(--text-secondary)' }}>
                  {TOOLS[tool]?.label}{TOOLS[tool]?.points > 1 ? ' — click or drag to place' : ' — click to place'} · Esc to stop
                </div>
              )}
            </div>

            {replayOpen && (
              <ReplayBar clock={clock} playing={playing} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onNext={() => { setPlaying(false); next() }}
                         speed={speed} onSpeed={setSpeed} selecting={selecting} onSelectBar={() => { setPlaying(false); setSelecting(s => !s) }}
                         onClose={closeReplay}
                         onJump={(v) => seekTo(new Date(v).getTime() / 1000)} onSeekFrac={seekFrac} progress={prog} atEnd={atEnd}
                         minDate={candle ? toInput(now) : undefined} maxDate={endSec ? toInput(endSec) : undefined} />
            )}

            <Splitter orientation="horizontal" title="Drag to resize · double-click to reset"
                      onDragStart={() => { dragFrom.current = layout.posH ?? Math.max(60, (posRef.current?.offsetHeight || 0) - 38) }}
                      onDrag={(dy) => setLayout(l => ({ ...l, posH: clampN(dragFrom.current - dy, 60, Math.min(720, (bodyRef.current?.clientHeight || 800) * 0.65)) }))}
                      onReset={() => setLayout(l => ({ ...l, posH: null }))} />
            <div ref={posRef}>
              <PositionsPanel fmtTime={tzFmt.dateTime} positions={engine?.positions || []} orders={engine?.orders || []} closed={engine?.closed || []} digits={digits}
                              pnlOf={pnlOf} onClose={closePosition} onCloseAll={closeAllPositions} onCancelOrder={cancelOrder} contentHeight={layout.posH} />
            </div>
          </div>

          <div className="hidden md:flex flex-shrink-0">
            <Splitter orientation="vertical" title="Drag to resize · double-click to reset" collapsed={!layout.orderOpen}
                      onToggle={() => setLayout(l => ({ ...l, orderOpen: !l.orderOpen }))}
                      onDragStart={() => { dragFrom.current = layout.orderW }}
                      onDrag={(dx) => setLayout(l => ({ ...l, orderW: clampN(dragFrom.current - dx, 240, Math.min(560, (bodyRef.current?.clientWidth || 1200) - 420)) }))}
                      onReset={() => setLayout(l => ({ ...l, orderW: ORDER_W }))} />
          </div>
          <div className="hidden md:block flex-shrink-0" style={{ width: layout.orderOpen ? layout.orderW : 0, overflow: layout.orderOpen ? undefined : 'hidden' }}>
            <OrderPanel ref={orderRef} symbol={session?.symbol || ''} spec={spec} digits={digits} quote={quote} ready={!!candle && phase === 'ready'}
                        ticket={ticket} onTicket={setTicket} suggest={suggest} projectTicketPnl={trading.projectTicketPnl}
                        ticketMargin={(t) => marginUsd(spec, t.lots, t.entry || candle?.close || 0, session?.leverage || 100)}
                        onConfirm={confirmTicket} stats={stats} account={acct} openCount={engine?.positions?.length || 0} />
          </div>

          {/* icon rail — jump to a section of the side panel */}
          <div className="hidden md:flex flex-col items-center gap-1 py-2 flex-shrink-0 w-10" style={{ background: 'var(--bg-card)', borderLeft: '1px solid var(--border-subtle)' }}>
            {[['trade', ArrowLeftRight, 'Trade'], ['stats', BarChart3, 'Session stats']].map(([k, Icon, label]) => (
              <button key={k} type="button" title={label} onClick={() => openRail(k)}
                      className="w-8 h-8 rounded-md flex items-center justify-center transition-colors hover:bg-white/10"
                      style={{ color: layout.orderOpen && rail === k ? 'var(--accent-purple-light)' : 'var(--text-muted)', background: layout.orderOpen && rail === k ? 'rgba(139,92,246,0.15)' : undefined }}>
                <Icon size={16} />
              </button>
            ))}
          </div>
        </div>

        <AccountBar equity={acct.equity} balance={acct.balance} unrealized={acct.floating} netPnl={stats.netPnl} />

      {/* Everything below is rendered INSIDE the workspace root: while the chart is fullscreen the browser shows only that
          element, so a dialog placed outside it (as these were) simply never appeared. */}
      {fullscreen && (
        <Toaster position="top-right" toastOptions={{ duration: 3000 }}>{(t) => <DefaultToast t={t} />}</Toaster>
      )}
      {settingsOpen && (
        <ChartSettingsDialog settings={settings} appHour12={timeFormat !== '24h'} templates={settingsTemplates}
                             onPreview={(d) => setPreview(d)}
                             onApply={(d) => { setSavedSettings(d); setPreview(null); setSettingsOpen(false) }}
                             onCancel={() => { setPreview(null); setSettingsOpen(false) }}
                             onSaveTemplate={(name, d) => setSettingsTemplates([...settingsTemplates.filter(t => t.name !== name), { name, settings: clone(d) }])}
                             onDeleteTemplate={(name) => setSettingsTemplates(settingsTemplates.filter(t => t.name !== name))} />
      )}
      {ctx && <ChartContextMenu x={ctx.x} y={ctx.y} items={buildMenu(ctx)} onClose={() => setCtx(null)} />}
      {rewindAsk && <RewindConfirm clock={tzFmt.clock(rewindAsk.T)} summary={rewindAsk.result.summary}
                                   onCancel={() => setRewindAsk(null)} onConfirm={() => { applyRewind(rewindAsk.T, rewindAsk.result); setRewindAsk(null) }} />}
      {nameDialog && <NameDialog {...nameDialog} onClose={() => setNameDialog(null)} />}
      {completeAsk && (
        <ConfirmDialog title="Complete this session?" confirmLabel={finishing ? 'Completing…' : 'Complete session'} busy={finishing} onConfirm={finishSession} onClose={() => !finishing && setCompleteAsk(false)}>
          <p>{stats.trades} closed trade{stats.trades === 1 ? '' : 's'} · net {fmtUsd(stats.netPnl, { sign: true })}. Your progress is saved and you’ll see the session overview.</p>
          {(engine?.positions?.length || 0) > 0 && <p className="mt-2" style={{ color: '#F59E0B' }}>{engine.positions.length} position{engine.positions.length === 1 ? ' is' : 's are'} still open and will stay open. Close {engine.positions.length === 1 ? 'it' : 'them'} first if you want {engine.positions.length === 1 ? 'it' : 'them'} counted.</p>}
          <p className="mt-2">You can reopen the session any time — moving the replay or placing an order makes it active again.</p>
        </ConfirmDialog>
      )}
      {showIndicators && <IndicatorsDialog indicators={indicators} onChange={changeIndicators} onClose={() => setShowIndicators(false)} />}
      {settingsFor && (
        <DrawingSettingsDialog drawing={settingsFor} digits={digits} onClose={() => setSettingsFor(null)}
                               onApply={(d) => { updateDrawing(d); setSettingsFor(null) }} />
      )}
      </div>
    </PageWrapper>
  )
}