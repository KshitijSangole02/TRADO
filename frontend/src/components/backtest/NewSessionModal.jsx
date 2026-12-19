import { useEffect, useMemo, useRef, useState } from 'react'
import { X, Plus, BookOpen, ChevronDown, ChevronUp, ChevronsUpDown, Check, Pencil, Trash2, AlertCircle, Loader2 } from 'lucide-react'
import * as api from '../../lib/backtest/api'
import { BASE_TF, describeSource, sessionCoverage, searchSymbols } from '../../lib/backtest/data'
import { defaultSpread } from '../../lib/backtest/specs'
import { normaliseSymbol } from '../../lib/binanceDirect'

// ─────────────────────────────────────────────────────────────────────────
// New Backtest Session — built frame-by-frame from the reference recording.
// Neutral-black card, #181818 fields, blue primary button. Strategy / symbol / leverage / date are custom controls
// (no OS chrome), so they look the same in every browser. Spread is not asked for: the engine uses Dukascopy's typical
// spread for the symbol (see defaultSpread in specs.js).
// ─────────────────────────────────────────────────────────────────────────

const T = {
  bg: '#101010', surface: '#181818', line: '#181818', hl: '#161b25', hover: '#1c1c1c',
  label: '#888888', placeholder: '#505050', icon: '#4c4c4c', sub: '#878787', muted: '#8f8f8f',
  blue: '#0857f5', focus: '#1f4bc0', openBorder: '#383838', red: '#f43f5e',
}
const LEVERAGE = [1, 10, 25, 50, 100, 200, 300, 500]
const p2 = (n) => String(n).padStart(2, '0')
const isoOf = (y, m, d) => `${y}-${p2(m)}-${p2(d)}`
const today = () => { const d = new Date(); return isoOf(d.getFullYear(), d.getMonth() + 1, d.getDate()) }
const sortItems = (items) => [...items].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))

const fieldBase = 'w-full rounded-xl px-3.5 py-3 text-[13px] leading-normal text-white outline-none border border-transparent transition-colors placeholder:text-[#505050] focus:border-[#1f4bc0]'

function useOutside(ref, active, onOutside) {
  const cb = useRef(onOutside)
  cb.current = onOutside
  useEffect(() => {
    if (!active) return
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) cb.current() }
    // capture phase: the form stops pointerdown from bubbling (so it does not close the modal), which would hide in-form clicks from a bubbling listener
    window.addEventListener('pointerdown', h, true)
    return () => window.removeEventListener('pointerdown', h, true)
  }, [active, ref])
}

const Label = ({ children, required }) => (
  <label className="block mb-2 text-[11px] font-medium uppercase tracking-wider" style={{ color: T.label }}>{children}{required && ' *'}</label>
)

const Spinner = ({ className = '' }) => (
  <span className={`inline-block w-3.5 h-3.5 rounded-full border-2 animate-spin ${className}`} style={{ borderColor: 'rgba(8,87,245,0.25)', borderTopColor: T.blue }} />
)

// ── Strategy ─────────────────────────────────────────────────────────────
function InlineName({ draft, setDraft, onSave, onCancel, busy, placeholder }) {
  return (
    <div className="flex items-center gap-1.5">
      <input autoFocus value={draft} maxLength={60} placeholder={placeholder}
             onChange={(e) => setDraft(e.target.value)}
             onKeyDown={(e) => {
               if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); onSave() }
               if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCancel() }
             }}
             className="flex-1 min-w-0 rounded-lg px-3 py-2 text-[13px] text-white outline-none border placeholder:text-[#505050]"
             style={{ background: T.bg, borderColor: T.focus }} />
      <button type="button" onClick={onSave} disabled={busy} aria-label="Save strategy" className="w-8 h-8 rounded-lg flex items-center justify-center text-white disabled:opacity-60" style={{ background: T.blue }}>
        {busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={15} />}
      </button>
      <button type="button" onClick={onCancel} aria-label="Cancel" className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-white/5" style={{ color: T.sub }}><X size={15} /></button>
    </div>
  )
}

function StrategySelect({ value, items, canManage, onSelect, onCreate, onRename, onDelete }) {
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState(null)                 // { type: 'new' } | { type: 'edit' | 'delete', id }
  const [draft, setDraft] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const ref = useRef(null)
  const close = () => { setOpen(false); setMode(null); setErr('') }
  useOutside(ref, open, close)

  const startNew = () => { setMode({ type: 'new' }); setDraft(''); setErr('') }
  const startEdit = (it) => { setMode({ type: 'edit', id: it.id }); setDraft(it.name); setErr('') }
  const startDelete = (it) => { setMode({ type: 'delete', id: it.id }); setErr('') }
  const cancel = () => { setMode(null); setErr('') }

  const save = async () => {
    const name = draft.trim()
    if (!name) { setErr('Give the strategy a name.'); return }
    if (items.some(i => i.name.toLowerCase() === name.toLowerCase() && !(mode.type === 'edit' && i.id === mode.id))) { setErr('You already have a strategy with that name.'); return }
    setBusy(true)
    try {
      if (mode.type === 'new') { const row = await onCreate(name); onSelect(row.name); close() }
      else { await onRename(items.find(i => i.id === mode.id), name); setMode(null); setErr('') }
    } catch (e) { setErr(e.message || 'Something went wrong.') } finally { setBusy(false) }
  }
  const confirmDelete = async (it) => {
    setBusy(true)
    try { await onDelete(it); setMode(null); setErr('') } catch (e) { setErr(e.message || 'Could not delete the strategy.') } finally { setBusy(false) }
  }

  const rowCls = 'flex items-center h-10 px-3.5 text-[13px] text-white cursor-pointer'
  return (
    <div ref={ref} className="relative" onKeyDown={(e) => { if (open && e.key === 'Escape') { e.stopPropagation(); close() } }}>
      <button type="button" onClick={() => (open ? close() : setOpen(true))} aria-haspopup="listbox" aria-expanded={open}
              className="w-full flex items-center gap-2.5 rounded-xl px-3.5 py-3 text-[13px] leading-normal text-left text-white border transition-colors"
              style={{ background: T.surface, borderColor: open ? T.openBorder : 'transparent' }}>
        <BookOpen size={15} style={{ color: T.icon }} />
        <span className="flex-1 truncate">{value || 'No strategy'}</span>
        {open ? <ChevronUp size={15} style={{ color: T.icon }} /> : <ChevronDown size={15} style={{ color: T.icon }} />}
      </button>

      {open && (
        <div role="listbox" className="mt-1.5 rounded-xl overflow-hidden" style={{ background: T.surface }}>
          <div role="option" aria-selected={!value} onClick={() => { onSelect(''); close() }}
               className={`${rowCls} font-medium ${!value ? '' : 'hover:bg-[#1c1c1c]'}`} style={!value ? { background: T.hl } : undefined}>None</div>

          {items.map(it => {
            if (mode?.type === 'edit' && mode.id === it.id) {
              return <div key={it.id} className="px-2.5 py-1.5"><InlineName draft={draft} setDraft={setDraft} onSave={save} onCancel={cancel} busy={busy} placeholder="Strategy name" /></div>
            }
            if (mode?.type === 'delete' && mode.id === it.id) {
              return (
                <div key={it.id} className="flex items-center gap-2 h-10 px-3.5">
                  <span className="flex-1 truncate text-[12.5px]" style={{ color: '#c7c7c7' }}>Delete “{it.name}”?</span>
                  <button type="button" onClick={cancel} className="px-2.5 py-1 rounded-md text-[12px] hover:bg-white/5" style={{ color: T.sub }}>Keep</button>
                  <button type="button" disabled={busy} onClick={() => confirmDelete(it)} className="px-2.5 py-1 rounded-md text-[12px] font-medium disabled:opacity-60" style={{ color: T.red, background: 'rgba(244,63,94,0.1)' }}>{busy ? 'Deleting…' : 'Delete'}</button>
                </div>
              )
            }
            const sel = value === it.name
            return (
              <div key={it.id} role="option" aria-selected={sel} onClick={() => { onSelect(it.name); close() }}
                   className={`${rowCls} font-medium gap-2 ${sel ? '' : 'hover:bg-[#1c1c1c]'}`} style={sel ? { background: T.hl } : undefined}>
                <span className="flex-1 truncate">{it.name}</span>
                {canManage && (
                  <>
                    <button type="button" aria-label={`Rename ${it.name}`} onClick={(e) => { e.stopPropagation(); startEdit(it) }} className="p-1 rounded hover:text-white transition-colors" style={{ color: '#424242' }}><Pencil size={14} /></button>
                    <button type="button" aria-label={`Delete ${it.name}`} onClick={(e) => { e.stopPropagation(); startDelete(it) }} className="p-1 rounded hover:text-[#f87171] transition-colors" style={{ color: '#424242' }}><Trash2 size={14} /></button>
                  </>
                )}
              </div>
            )
          })}

          {err && <p className="px-3.5 py-2 text-[11.5px]" style={{ color: T.red }}>{err}</p>}

          {mode?.type === 'new' ? (
            <div className="px-2.5 py-2 border-t" style={{ borderColor: '#1f1f1f' }}>
              <InlineName draft={draft} setDraft={setDraft} onSave={save} onCancel={cancel} busy={busy} placeholder="e.g. Asia sweep" />
            </div>
          ) : items.length === 0 ? (
            <div className="border-t px-3 py-3 text-center" style={{ borderColor: '#1f1f1f' }}>
              <p className="text-[12px] mb-2.5" style={{ color: T.sub }}>No strategies yet.</p>
              <button type="button" onClick={startNew} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-[12.5px] font-medium transition-colors hover:brightness-125"
                      style={{ color: '#7fa8ff', background: 'rgba(8,87,245,0.1)', border: '1px solid rgba(8,87,245,0.45)' }}>
                <Plus size={14} /> Create your first strategy
              </button>
            </div>
          ) : (
            <button type="button" onClick={startNew} className="w-full flex items-center justify-center gap-1.5 h-9 border-t text-[12.5px] transition-colors hover:text-[#a3a3a3]" style={{ borderColor: '#1f1f1f', color: '#515151' }}>
              <Plus size={14} /> New Strategy
            </button>
          )}
        </div>
      )}
    </div>
  )
}

// ── Symbol ───────────────────────────────────────────────────────────────
function SymbolField({ value, onChange, checking, problem }) {
  const [open, setOpen] = useState(false)
  const [hi, setHi] = useState(0)
  const ref = useRef(null)
  useOutside(ref, open, () => setOpen(false))
  const list = useMemo(() => searchSymbols(value), [value])
  useEffect(() => { setHi(0) }, [value])
  const pick = (s) => { onChange(s); setOpen(false) }

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (!open) setOpen(true); else setHi(h => Math.min(list.length - 1, h + 1)) }
    else if (!open) return
    else if (e.key === 'ArrowUp') { e.preventDefault(); setHi(h => Math.max(0, h - 1)) }
    else if (e.key === 'Enter' && list[hi]) { e.preventDefault(); pick(list[hi].symbol) }
    else if (e.key === 'Escape') { e.stopPropagation(); setOpen(false) }
  }

  return (
    <div ref={ref} className="relative">
      <input value={value} autoComplete="off" spellCheck={false} placeholder="Search symbol (e.g. EURUSD, XAUUSD)"
             onChange={(e) => { onChange(e.target.value.toUpperCase()); setOpen(true) }} onFocus={() => setOpen(true)} onKeyDown={onKeyDown}
             className={fieldBase} style={{ background: T.surface, paddingRight: checking ? 40 : undefined }} />
      {checking && <Spinner className="absolute right-3.5 top-1/2 -translate-y-1/2" />}
      {open && (
        <div role="listbox" className="absolute z-50 left-0 right-0 mt-1.5 rounded-xl overflow-hidden py-1 max-h-[300px] overflow-y-auto" style={{ background: T.surface, boxShadow: '0 16px 48px rgba(0,0,0,0.6)' }}>
          {list.length === 0 ? (
            <p className="px-3.5 h-[46px] flex items-center text-[12.5px]" style={{ color: T.sub }}>No symbols match “{value.trim()}”.</p>
          ) : list.map((s, i) => (
            <div key={s.symbol} role="option" aria-selected={i === hi} onMouseEnter={() => setHi(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(s.symbol)}
                 className="flex items-center justify-between gap-3 px-3.5 h-[46px] cursor-pointer" style={{ background: i === hi ? T.hl : undefined }}>
              <span className="text-[13px] font-semibold text-white">{s.symbol}</span>
              <span className="text-[11.5px] truncate" style={{ color: '#575757' }}>{s.name}{s.via ? ` · ${s.via}` : ''}</span>
            </div>
          ))}
        </div>
      )}
      {problem && !open && (
        <p className="mt-1.5 text-[11.5px] flex items-start gap-1.5" style={{ color: T.red }}><AlertCircle size={12} className="mt-0.5 flex-shrink-0" />{problem}</p>
      )}
    </div>
  )
}

// ── Date (segmented field + calendar popover, like the reference) ────────
const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const SEG_LEN = { month: 2, day: 2, year: 4 }
const SEG_PLACEHOLDER = { month: 'mm', day: 'dd', year: 'yyyy' }
const daysIn = (y, m) => new Date(y, m, 0).getDate()                     // m is 1–12

/** Segment order follows the browser's locale, exactly like a native date input (en-US: M/D/Y, en-IN: D/M/Y). */
function localeOrder() {
  try {
    const parts = new Intl.DateTimeFormat(undefined, { year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(2026, 2, 10))
    const order = parts.map(p => p.type).filter(t => t === 'day' || t === 'month' || t === 'year')
    if (order.length === 3 && new Set(order).size === 3) return order
  } catch { /* fall through */ }
  return ['month', 'day', 'year']
}
const splitIso = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || ''); return m ? { year: m[1], month: m[2], day: m[3] } : { year: '', month: '', day: '' } }
function draftToIso(d) {
  if (d.year.length !== 4 || !d.month || !d.day) return ''
  const y = +d.year, m = +d.month, dd = +d.day
  if (m < 1 || m > 12 || dd < 1 || dd > daysIn(y, m)) return ''
  return isoOf(y, m, dd)
}

/** One typed digit into a segment → { val, done } (done = move on to the next segment). */
function typeInto(seg, buf, d) {
  const b = buf + d
  if (seg === 'year') return { val: b, done: b.length === 4 }
  if (seg === 'month') {
    if (b.length === 1) return +d >= 2 ? { val: `0${d}`, done: true } : { val: b, done: false }
    return +b >= 1 && +b <= 12 ? { val: b, done: true } : typeInto(seg, '', d)
  }
  if (b.length === 1) return +d >= 4 ? { val: `0${d}`, done: true } : { val: b, done: false }
  return +b >= 1 && +b <= 31 ? { val: b, done: true } : typeInto(seg, '', d)
}

function Calendar({ value, onPick, onClose }) {
  const sel = splitIso(value)
  const base = sel.year ? new Date(+sel.year, +sel.month - 1, 1) : new Date()
  const [view, setView] = useState({ y: base.getFullYear(), m: base.getMonth() })
  useEffect(() => { if (sel.year) setView({ y: +sel.year, m: +sel.month - 1 }) }, [value])   // eslint-disable-line react-hooks/exhaustive-deps
  const t = today()
  const first = new Date(view.y, view.m, 1)
  const lead = (first.getDay() + 6) % 7                                    // Monday first
  const cells = Array.from({ length: 42 }, (_, i) => {
    const d = new Date(view.y, view.m, 1 - lead + i)
    return { d, iso: isoOf(d.getFullYear(), d.getMonth() + 1, d.getDate()), inMonth: d.getMonth() === view.m }
  })
  const go = (delta) => setView(v => { const d = new Date(v.y, v.m + delta, 1); return { y: d.getFullYear(), m: d.getMonth() } })
  const nav = 'w-5 h-5 flex items-center justify-center rounded hover:bg-white/10'
  return (
    <div onMouseDown={(e) => e.preventDefault()} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }}
         className="absolute z-50 left-0 top-full mt-1.5 rounded-lg p-2" style={{ width: 172, background: '#1a1a1a', boxShadow: '0 14px 40px rgba(0,0,0,0.65)', border: '1px solid #232323' }}>
      <div className="flex items-center justify-between px-1 h-6">
        <span className="text-[12px] font-bold" style={{ color: '#e6e6e6' }}>{MONTHS[view.m]} {view.y}</span>
        <span className="flex items-center gap-0.5">
          <button type="button" aria-label="Previous month" onClick={() => go(-1)} className={nav} style={{ color: '#8a8a8a' }}><svg width="7" height="8" viewBox="0 0 7 8"><path d="M6 0.5v7L0.8 4z" fill="currentColor" /></svg></button>
          <button type="button" aria-label="This month" onClick={() => { const n = new Date(); setView({ y: n.getFullYear(), m: n.getMonth() }) }} className={nav} style={{ color: '#8a8a8a' }}><svg width="8" height="8" viewBox="0 0 8 8"><circle cx="4" cy="4" r="3.2" fill="currentColor" /></svg></button>
          <button type="button" aria-label="Next month" onClick={() => go(1)} className={nav} style={{ color: '#8a8a8a' }}><svg width="7" height="8" viewBox="0 0 7 8"><path d="M1 0.5v7L6.2 4z" fill="currentColor" /></svg></button>
        </span>
      </div>
      <div className="grid grid-cols-7 mt-1 pb-1 border-b" style={{ borderColor: '#2a2a2a' }}>
        {WEEKDAYS.map(w => <span key={w} className="text-center text-[10.5px] font-bold" style={{ color: '#8e8e8e' }}>{w}</span>)}
      </div>
      <div className="grid grid-cols-7 mt-1 gap-y-px">
        {cells.map(c => {
          const selected = c.iso === value, isToday = c.iso === t
          return (
            <button key={c.iso} type="button" onClick={() => onPick(c.iso)} aria-label={c.iso} aria-pressed={selected}
                    className="h-[22px] text-[11.5px] rounded-[5px] flex items-center justify-center transition-colors hover:bg-white/10"
                    style={{ color: selected ? '#fff' : isToday ? '#4d8dff' : c.inMonth ? '#e8e8e8' : '#4a4a4a', background: selected ? T.blue : undefined, fontWeight: selected ? 600 : 500 }}>
              {c.d.getDate()}
            </button>
          )
        })}
      </div>
    </div>
  )
}

function DateField({ value, onChange, touched, label }) {
  const order = useMemo(localeOrder, [])
  const [open, setOpen] = useState(false)
  const [act, setAct] = useState(null)
  const [buf, setBuf] = useState('')
  const [draft, setDraft] = useState(() => splitIso(value))
  const ref = useRef(null)
  const fieldRef = useRef(null)
  useOutside(ref, open || act != null, () => { setOpen(false); setAct(null); setBuf('') })

  useEffect(() => { if (value && value !== draftToIso(draft)) setDraft(splitIso(value)) }, [value])   // eslint-disable-line react-hooks/exhaustive-deps

  const commit = (next) => { setDraft(next); const v = draftToIso(next); if (v !== value) onChange(v, true) }
  const move = (seg, dir) => { const i = order.indexOf(seg) + dir; setBuf(''); if (i >= 0 && i < 3) setAct(order[i]) }

  const step = (seg, dir) => {
    const now = new Date()
    const y = +draft.year || now.getFullYear(), m = +draft.month || (now.getMonth() + 1)
    let v
    if (seg === 'year') v = String((draft.year ? +draft.year : now.getFullYear()) + dir).padStart(4, '0')
    else if (seg === 'month') { const c = draft.month ? +draft.month : (dir > 0 ? 0 : 13); v = p2(((c - 1 + dir + 12) % 12) + 1) }
    else { const max = daysIn(y, m), c = draft.day ? +draft.day : (dir > 0 ? 0 : max + 1); v = p2(((c - 1 + dir + max) % max) + 1) }
    commit({ ...draft, [seg]: v }); setBuf('')
  }

  const onKeyDown = (e) => {
    const seg = act || order[0]
    if (/^\d$/.test(e.key)) {
      e.preventDefault()
      const { val, done } = typeInto(seg, buf, e.key)
      commit({ ...draft, [seg]: val })
      if (done) { setBuf(''); const i = order.indexOf(seg); if (i < 2) setAct(order[i + 1]) } else setBuf(val)
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); step(seg, e.key === 'ArrowUp' ? 1 : -1) }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); move(seg, -1) }
    else if (e.key === 'ArrowRight') { e.preventDefault(); move(seg, 1) }
    else if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); commit({ ...draft, [seg]: '' }); setBuf('') }
    else if (e.key === 'Tab') {
      const i = order.indexOf(seg)
      if (!e.shiftKey && i < 2) { e.preventDefault(); move(seg, 1) } else if (e.shiftKey && i > 0) { e.preventDefault(); move(seg, -1) }
    } else if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false) }
    else if (e.key === 'Enter' || e.key === ' ') { if (e.key === ' ') e.preventDefault(); if (!open && e.key === ' ') setOpen(true) }
  }

  const activate = (seg) => { fieldRef.current?.focus(); setAct(seg); setBuf(''); setOpen(true) }
  const color = touched ? '#ffffff' : T.muted
  const focused = open || act != null

  return (
    <div ref={ref} className="relative">
      <div ref={fieldRef} tabIndex={0} role="group" aria-label={label} onKeyDown={onKeyDown}
           onFocus={() => { setAct(a => a || order[0]) }}
           onBlur={(e) => { if (!ref.current?.contains(e.relatedTarget)) { setAct(null); setBuf('') } }}
           onMouseDown={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); activate(order[0]) } }}
           className="flex items-center rounded-xl px-3.5 text-[13px] border outline-none select-none cursor-text transition-colors"
           style={{ height: 51, background: T.surface, borderColor: focused ? T.focus : 'transparent', color }}>
        {order.map((seg, i) => (
          <span key={seg} className="flex items-center">
            <span role="spinbutton" aria-label={seg} onMouseDown={(e) => { e.preventDefault(); activate(seg) }}
                  className="px-0.5 rounded-[3px] tabular-nums"
                  style={act === seg ? { background: '#0a64ff', color: '#e6efff' } : undefined}>
              {draft[seg]
                ? (seg === act && buf ? draft[seg] : seg === 'year' ? draft[seg] : draft[seg].padStart(2, '0'))
                : <span style={{ opacity: 0.55 }}>{SEG_PLACEHOLDER[seg]}</span>}
            </span>
            {i < 2 && <span className="px-[5px] font-medium" style={{ color: touched ? '#fff' : T.muted }}>/</span>}
          </span>
        ))}
      </div>
      {open && <Calendar value={value} onPick={(iso) => { onChange(iso, true); setDraft(splitIso(iso)); setOpen(false); setAct(null) }} onClose={() => setOpen(false)} />}
    </div>
  )
}

// ── Leverage ─────────────────────────────────────────────────────────────
function LeverageSelect({ value, onChange }) {
  const [open, setOpen] = useState(false)
  const [hi, setHi] = useState(null)
  const ref = useRef(null)
  useOutside(ref, open, () => setOpen(false))
  const onKeyDown = (e) => {
    const i = LEVERAGE.indexOf(value)
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = Math.max(0, Math.min(LEVERAGE.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1))); onChange(LEVERAGE[n]) }
    else if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false) }
  }
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen(o => !o)} onKeyDown={onKeyDown} aria-haspopup="listbox" aria-expanded={open}
              className={`${fieldBase} flex items-center justify-between text-left`} style={{ background: T.surface, borderColor: open ? T.focus : undefined }}>
        <span>1:{value}</span>
        <ChevronsUpDown size={14} style={{ color: '#cfcfcf' }} />
      </button>
      {open && (
        <div role="listbox" className="absolute z-50 left-0 right-0 bottom-full mb-1.5 rounded-[10px] p-1" style={{ background: '#232427', border: '1px solid #38393d', boxShadow: '0 14px 40px rgba(0,0,0,0.65)' }}>
          {LEVERAGE.map(l => (
            <div key={l} role="option" aria-selected={l === value} onMouseEnter={() => setHi(l)} onMouseLeave={() => setHi(null)}
                 onClick={() => { onChange(l); setOpen(false) }}
                 className="flex items-center h-[24px] pl-6 pr-2 rounded-[5px] text-[12.5px] cursor-default relative"
                 style={{ background: hi === l ? '#1a5fd0' : undefined, color: '#f2f2f3' }}>
              {l === value && <Check size={12} className="absolute left-2" />}
              1:{l}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ── Modal ────────────────────────────────────────────────────────────────
export default function NewSessionModal({ userId, strategies = [], onCreate, onClose }) {
  const [f, setF] = useState(() => ({ name: '', description: '', strategy: '', symbol: '', start: today(), end: today(), balance: '10000', leverage: 100 }))
  const [touched, setTouched] = useState({ start: false, end: false })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const set = (p) => { setF(s => ({ ...s, ...p })); setErr('') }

  // Strategies: stored per user (backtest_strategies). Until that migration is applied, fall back to the names already on sessions.
  const [strats, setStrats] = useState(() => ({ items: sortItems(strategies.map(n => ({ id: `local:${n}`, name: n }))), persisted: false }))
  useEffect(() => {
    if (!userId) return
    let live = true
    api.listStrategies(userId).then(rows => { if (live) setStrats({ items: sortItems(rows), persisted: true }) }).catch(() => { /* keep the fallback list */ })
    return () => { live = false }
  }, [userId])

  const createStrategy = async (name) => {
    const row = strats.persisted ? await api.createStrategy(userId, name) : { id: `local:${name}`, name }
    setStrats(s => ({ ...s, items: sortItems([...s.items, row]) }))
    return row
  }
  const renameStrategy = async (item, name) => {
    const row = strats.persisted ? await api.renameStrategy(userId, item.id, item.name, name) : { ...item, name }
    setStrats(s => ({ ...s, items: sortItems(s.items.map(i => (i.id === item.id ? row : i))) }))
    setF(s => (s.strategy === item.name ? { ...s, strategy: row.name } : s))
  }
  const deleteStrategy = async (item) => {
    if (strats.persisted) await api.deleteStrategy(item.id)
    setStrats(s => ({ ...s, items: s.items.filter(i => i.id !== item.id) }))
    setF(s => (s.strategy === item.name ? { ...s, strategy: '' } : s))
  }

  // Does the data feed really have this symbol? (the market-data store is checked, not assumed)
  const sym = normaliseSymbol(f.symbol)
  const src = sym ? describeSource(sym) : null
  const feedOk = !!src?.ok
  const [cov, setCov] = useState(null)
  useEffect(() => {
    setCov(null)
    if (!sym || !describeSource(sym)?.ok) return
    let live = true
    sessionCoverage(sym).then(c => { if (live) setCov(c) })
    return () => { live = false }
  }, [sym])
  const checking = feedOk && cov === null

  const startSec = f.start ? new Date(`${f.start}T00:00:00`).getTime() / 1000 : null
  const endSec = f.end ? new Date(`${f.end}T00:00:00`).getTime() / 1000 + 86400 : null
  const symbolProblem = !sym ? '' : !feedOk ? (src?.note || 'No verified data feed for this symbol.') : cov && !cov.ok ? cov.note : ''
  const dateProblem = (() => {
    if (!f.start || !f.end) return ''
    if (f.end < f.start) return 'The end date must be on or after the start date.'
    if (f.end >= today()) return 'Pick an end date before today.'
    if (cov?.ok && cov.first != null && startSec < cov.first + 86400) return `Verified ${sym} data starts ${new Date(cov.first * 1000).toISOString().slice(0, 10)}. Pick a start date at least a day later.`
    if (cov?.ok && cov.last != null && startSec >= cov.last) return `Verified ${sym} data ends ${new Date(cov.last * 1000).toISOString().slice(0, 10)}. Pick an earlier start date.`
    return ''
  })()
  const showDateProblem = dateProblem && (touched.start || touched.end)
  const canSubmit = !!f.name.trim() && feedOk && !!cov?.ok && !!f.start && !!f.end && !dateProblem && Number(f.balance) > 0

  useEffect(() => {
    const h = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])

  const submit = async (e) => {
    e.preventDefault()
    if (!canSubmit || busy) return
    setBusy(true)
    try {
      await onCreate({
        name: f.name, description: f.description, strategy: f.strategy, symbol: sym, baseTf: BASE_TF, chartTf: '15m',
        startAt: new Date(`${f.start}T00:00:00`).toISOString(),
        endAt: new Date(endSec * 1000).toISOString(),                    // end date is inclusive
        balance: Number(f.balance), leverage: f.leverage,
        spread: defaultSpread(sym),                                      // Dukascopy's typical spread for this symbol
      })
    } catch (ex) {
      setErr(ex.message || 'Could not create the session.')
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4 overflow-y-auto" style={{ background: 'rgba(0,0,0,0.72)', backdropFilter: 'blur(6px)' }} onPointerDown={onClose}>
      <form noValidate onSubmit={submit} onPointerDown={(e) => e.stopPropagation()} className="w-full max-w-[576px] rounded-2xl my-auto"
            style={{ background: T.bg, border: `1px solid ${T.line}`, boxShadow: '0 30px 100px rgba(0,0,0,0.75)' }}>
        <div className="flex items-center justify-between px-6 py-6 border-b" style={{ borderColor: T.line }}>
          <h2 className="text-[16px] font-semibold leading-6 text-white">New Backtest Session</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1 -mr-1 rounded-md hover:bg-white/10 transition-colors" style={{ color: '#838383' }}><X size={18} /></button>
        </div>

        <div className="px-6 py-6 space-y-5">
          <div>
            <Label required>Session name</Label>
            <input autoFocus value={f.name} maxLength={80} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. EURUSD Trend Following" className={fieldBase} style={{ background: T.surface }} />
          </div>
          <div>
            <Label>Description</Label>
            <textarea value={f.description} maxLength={500} onChange={(e) => set({ description: e.target.value })} placeholder="What are you testing?" className={`${fieldBase} resize-y`} style={{ background: T.surface, minHeight: 69, height: 69 }} />
          </div>
          <div>
            <Label>Strategy</Label>
            <StrategySelect value={f.strategy} items={strats.items} canManage={strats.persisted} onSelect={(name) => set({ strategy: name })}
                            onCreate={createStrategy} onRename={renameStrategy} onDelete={deleteStrategy} />
          </div>
          <div>
            <Label required>Symbol</Label>
            <SymbolField value={f.symbol} onChange={(v) => set({ symbol: v })} checking={checking} problem={symbolProblem} />
          </div>

          <div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label required>Start date</Label>
                <DateField label="Start date" value={f.start} touched={touched.start} onChange={(v) => { set({ start: v }); setTouched(t => ({ ...t, start: true })) }} />
              </div>
              <div>
                <Label required>End date</Label>
                <DateField label="End date" value={f.end} touched={touched.end} onChange={(v) => { set({ end: v }); setTouched(t => ({ ...t, end: true })) }} />
              </div>
            </div>
            {showDateProblem && <p className="mt-2 text-[11.5px] flex items-start gap-1.5" style={{ color: T.red }}><AlertCircle size={12} className="mt-0.5 flex-shrink-0" />{dateProblem}</p>}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label required>Starting balance</Label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[13px]" style={{ color: '#828282' }}>$</span>
                <input inputMode="decimal" value={f.balance} maxLength={12}
                       onChange={(e) => { const v = e.target.value.replace(/[^\d.]/g, '').replace(/^(\d*\.\d*).*$/, '$1'); set({ balance: v }) }}
                       className={fieldBase} style={{ background: T.surface, paddingLeft: 30 }} />
              </div>
            </div>
            <div>
              <Label>Leverage</Label>
              <LeverageSelect value={f.leverage} onChange={(l) => set({ leverage: l })} />
            </div>
          </div>

          {err && <p className="flex items-start gap-1.5 text-[12.5px] px-3 py-2 rounded-lg" style={{ background: 'rgba(244,63,94,0.1)', color: T.red }}><AlertCircle size={14} className="mt-0.5 flex-shrink-0" />{err}</p>}
        </div>

        <div className="flex justify-end gap-2.5 px-6 py-5 border-t" style={{ borderColor: T.line }}>
          <button type="button" onClick={onClose} className="px-5 h-[34px] rounded-lg text-[13px] font-medium border transition-colors hover:bg-white/5" style={{ color: T.sub, borderColor: T.line }}>Cancel</button>
          <button type="submit" disabled={!canSubmit || busy} className="px-5 h-[34px] rounded-lg text-[13px] font-medium text-white flex items-center gap-2 transition-all hover:brightness-110 disabled:hover:brightness-100"
                  style={{ background: T.blue, opacity: canSubmit || busy ? 1 : 0.45, cursor: canSubmit && !busy ? 'pointer' : 'not-allowed' }}>
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Create Session
          </button>
        </div>
      </form>
    </div>
  )
}