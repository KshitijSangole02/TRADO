import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { X, Share2, FileText, BarChart3, Smile, Meh, Frown, BookOpen, CheckCircle2, XCircle, Sparkles } from 'lucide-react'
import PairIcon from '../ui/PairIcon'
import { fmtLongDate, fmtMoney, lotsLabel } from './journalHelpers'

// ── Motion: backdrop dims + blurs, card scales/fades in (~150ms) ─────────────
const backdropVariants = {
  hidden:  { opacity: 0 },
  visible: { opacity: 1, transition: { duration: 0.15, ease: 'easeOut' } },
  exit:    { opacity: 0, transition: { duration: 0.12, ease: 'easeIn' } },
}
const cardVariants = {
  hidden:  { opacity: 0, scale: 0.95, y: 10 },
  visible: { opacity: 1, scale: 1, y: 0, transition: { type: 'spring', damping: 26, stiffness: 380 } },
  exit:    { opacity: 0, scale: 0.97, y: 6, transition: { duration: 0.12, ease: 'easeIn' } },
}

const EMPTY_FORM = { title: '', emotions: '', lessons_learned: '', dos: '', donts: '', rating: 5 }

// Generous cap per field; Trado AI only ever reads the 12 strongest rules per list.
const RULES_MAX_CHARS = 1500

function formFromEntry(entry) {
  if (!entry) return EMPTY_FORM
  return {
    title: entry.title || '',
    emotions: entry.emotions || '',
    lessons_learned: entry.lessons_learned || '',
    dos: entry.dos || '',
    donts: entry.donts || '',
    rating: entry.rating ?? 5,
  }
}

function FieldLabel({ children, right }) {
  return (
    <div className="flex items-center justify-between mb-2">
      <span className="text-[11px] font-semibold tracking-[0.08em] uppercase" style={{ color: 'var(--text-muted)' }}>
        {children}
      </span>
      {right}
    </div>
  )
}

function HeaderBtn({ onClick, title, children, label }) {
  return (
    <button
      onClick={onClick}
      title={title}
      className="h-8 rounded-lg flex items-center justify-center gap-1.5 transition-colors hover:bg-white/[0.07] flex-shrink-0"
      style={{
        color: 'var(--text-secondary)',
        padding: label ? '0 10px' : 0,
        width: label ? undefined : 32,
      }}
    >
      {children}
      {label && <span className="hidden sm:inline text-xs font-semibold">{label}</span>}
    </button>
  )
}

function MoodFace({ rating }) {
  if (rating <= 3) return <Frown size={14} style={{ color: '#ef4444' }} />
  if (rating <= 6) return <Meh size={14} style={{ color: '#eab308' }} />
  return <Smile size={14} style={{ color: '#22c55e' }} />
}

/**
 * Day entry dialog — opens when a calendar day is clicked.
 * dateKey: 'YYYY-MM-DD' | null (null = closed)
 */
export default function DayEntryModal({
  dateKey, day, entry, saving,
  onClose, onSave, onReport, onAnalytics, onShare,
}) {
  const [form, setForm] = useState(EMPTY_FORM)

  // Fresh form each time a day opens (or its saved entry changes under us).
  useEffect(() => { setForm(formFromEntry(entry)) }, [dateKey, entry?.id, entry?.rating]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!dateKey) return
    const onKey = e => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dateKey, onClose])

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))
  const trades = day?.trades || []
  const pnl = day?.pnl || 0
  const isNew = !entry

  return createPortal(
    <AnimatePresence>
      {dateKey && (
        <motion.div
          key="journal-backdrop"
          variants={backdropVariants} initial="hidden" animate="visible" exit="exit"
          className="fixed inset-0 z-[110] flex items-center justify-center p-3 sm:p-4"
          style={{ background: 'rgba(0,0,0,0.72)', backdropFilter: 'blur(6px)' }}
          onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}
        >
          <style>{`
            .mood-slider{-webkit-appearance:none;appearance:none;width:100%;height:6px;border-radius:999px;outline:none;cursor:pointer;
              background:linear-gradient(90deg,#ef4444 0%,#f97316 25%,#eab308 50%,#84cc16 75%,#22c55e 100%)}
            .mood-slider::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:16px;height:16px;border-radius:50%;background:#fff;border:none;box-shadow:0 1px 5px rgba(0,0,0,.55)}
            .mood-slider::-moz-range-thumb{width:16px;height:16px;border-radius:50%;background:#fff;border:none;box-shadow:0 1px 5px rgba(0,0,0,.55)}
            .mood-slider::-moz-range-track{height:6px;border-radius:999px;background:linear-gradient(90deg,#ef4444,#f97316,#eab308,#84cc16,#22c55e)}
            .journal-modal-scroll::-webkit-scrollbar{width:4px}
            .journal-modal-scroll::-webkit-scrollbar-thumb{background:rgba(255,255,255,.12);border-radius:999px}
          `}</style>

          <motion.div
            variants={cardVariants} initial="hidden" animate="visible" exit="exit"
            role="dialog" aria-modal="true"
            className="w-full max-w-[500px] max-h-[92vh] flex flex-col rounded-2xl overflow-hidden"
            style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
              boxShadow: '0 24px 70px rgba(0,0,0,0.6)',
            }}
          >
            {/* ── Header ── */}
            <div className="flex items-start justify-between gap-2 px-5 pt-4 pb-3 flex-shrink-0"
                 style={{ borderBottom: '1px solid var(--border-subtle)' }}>
              <div className="min-w-0 pt-0.5">
                <h2 className="text-[15px] font-bold leading-tight truncate" style={{ color: 'var(--text-primary)' }}>
                  {dateKey ? fmtLongDate(dateKey) : ''}
                </h2>
                <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  {isNew ? 'Add a new entry' : 'Edit entry'}
                </p>
              </div>
              <div className="flex items-center gap-0.5 flex-shrink-0">
                <HeaderBtn onClick={onReport} title="Print / save a report for this day" label="Report">
                  <FileText size={14} />
                </HeaderBtn>
                <HeaderBtn onClick={onAnalytics} title="Open this day's trade analytics" label="Analytics">
                  <BarChart3 size={14} />
                </HeaderBtn>
                <HeaderBtn onClick={onShare} title="Share this day"><Share2 size={14} /></HeaderBtn>
                <HeaderBtn onClick={onClose} title="Close"><X size={15} /></HeaderBtn>
              </div>
            </div>

            {/* ── Scrollable body ── */}
            <div className="journal-modal-scroll flex-1 overflow-y-auto px-5 py-4 space-y-5 min-h-0">
              {/* Stat cards */}
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl px-4 py-3" style={{ background: 'var(--bg-card-hover)', border: '1px solid var(--border-subtle)' }}>
                  <p className="text-[10px] font-semibold tracking-[0.08em] uppercase" style={{ color: 'var(--text-muted)' }}>Trades</p>
                  <p className="text-base sm:text-xl font-bold mt-1" style={{ color: 'var(--text-primary)' }}>{trades.length}</p>
                </div>
                <div className="rounded-xl px-4 py-3" style={{ background: 'var(--bg-card-hover)', border: '1px solid var(--border-subtle)' }}>
                  <p className="text-[10px] font-semibold tracking-[0.08em] uppercase" style={{ color: 'var(--text-muted)' }}>P&amp;L</p>
                  <p className="text-base sm:text-xl font-bold mt-1 sm:mt-1 truncate"
                     style={{ color: pnl > 0 ? 'var(--positive-green)' : pnl < 0 ? 'var(--negative-red)' : 'var(--text-primary)' }}>
                    {fmtMoney(pnl)}
                  </p>
                </div>
              </div>

              {/* Trades list */}
              <div>
                <FieldLabel>Trades</FieldLabel>
                {trades.length === 0 ? (
                  <div className="rounded-xl py-6 flex flex-col items-center gap-1.5"
                       style={{ background: 'var(--bg-card-hover)', border: '1px solid var(--border-subtle)' }}>
                    <BookOpen size={18} style={{ color: 'var(--text-muted)', opacity: 0.6 }} />
                    <p className="text-xs" style={{ color: 'var(--text-muted)' }}>No trades on this day</p>
                  </div>
                ) : (
                  <div className="journal-modal-scroll max-h-[222px] overflow-y-auto space-y-2 pr-1">
                    {trades.map(t => {
                      const long = (t.side || '').toLowerCase() === 'long' || t.side === 'BUY'
                      const tp = t.pnl || 0
                      return (
                        <div key={t.id} className="flex items-center gap-3 rounded-xl pl-3 pr-4 py-3"
                             style={{ background: 'var(--bg-card-hover)' }}>
                          <span className="w-[3px] self-stretch rounded-full flex-shrink-0"
                                style={{ background: long ? 'var(--positive-green)' : 'var(--negative-red)' }} />
                          <PairIcon symbol={t.symbol} size={26} />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>{t.symbol}</span>
                              <span className="text-[9px] font-bold tracking-wide px-1.5 py-0.5 rounded"
                                    style={long
                                      ? { background: 'rgba(34,197,94,0.14)', color: 'var(--positive-green)', border: '1px solid rgba(34,197,94,0.25)' }
                                      : { background: 'rgba(244,63,94,0.14)', color: 'var(--negative-red)', border: '1px solid rgba(244,63,94,0.25)' }}>
                                {long ? 'LONG' : 'SHORT'}
                              </span>
                            </div>
                            {lotsLabel(t) && <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>{lotsLabel(t)}</p>}
                          </div>
                          <span className="ml-auto text-sm font-bold flex-shrink-0"
                                style={{ color: tp >= 0 ? 'var(--positive-green)' : 'var(--negative-red)' }}>
                            {tp >= 0 ? '+' : '-'}${Math.abs(tp).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>

              {/* Title */}
              <div>
                <FieldLabel>Title</FieldLabel>
                <input className="input-dark text-sm" placeholder="e.g., Great trading day!"
                       value={form.title} onChange={e => set('title', e.target.value)} />
              </div>

              {/* Emotions */}
              <div>
                <FieldLabel>Emotions</FieldLabel>
                <textarea rows={2} className="input-dark resize-none text-sm"
                          placeholder="Calm, anxious, FOMO, confident…"
                          value={form.emotions} onChange={e => set('emotions', e.target.value)} />
              </div>

              {/* Lessons learned */}
              <div>
                <FieldLabel>Lessons Learned</FieldLabel>
                <textarea rows={3} className="input-dark resize-none text-sm"
                          placeholder="Key takeaways to repeat or avoid…"
                          value={form.lessons_learned} onChange={e => set('lessons_learned', e.target.value)} />
              </div>

              {/* Do's & Don'ts — your own playbook; every Trado AI feature reads it */}
              <div>
                <FieldLabel right={
                  <span className="flex items-center gap-1 text-[10px] font-semibold normal-case tracking-normal"
                        style={{ color: 'var(--accent-purple-light)' }}>
                    <Sparkles size={10} /> Trado AI learns from these
                  </span>
                }>
                  {"Do's & Don'ts"}
                </FieldLabel>
                <div className="space-y-2.5">
                  <div>
                    <div className="flex items-center gap-1.5 mb-1.5">
                      <CheckCircle2 size={13} style={{ color: 'var(--positive-green)' }} />
                      <span className="text-xs font-semibold" style={{ color: 'var(--positive-green)' }}>Do</span>
                    </div>
                    <textarea rows={3} maxLength={RULES_MAX_CHARS} className="input-dark resize-none text-sm"
                              placeholder={'One per line — e.g. Wait for the candle to close before entering'}
                              value={form.dos} onChange={e => set('dos', e.target.value)} />
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5 mb-1.5">
                      <XCircle size={13} style={{ color: 'var(--negative-red)' }} />
                      <span className="text-xs font-semibold" style={{ color: 'var(--negative-red)' }}>{"Don't"}</span>
                    </div>
                    <textarea rows={3} maxLength={RULES_MAX_CHARS} className="input-dark resize-none text-sm"
                              placeholder={'One per line — e.g. Don\u2019t revenge trade after a loss'}
                              value={form.donts} onChange={e => set('donts', e.target.value)} />
                  </div>
                </div>
              </div>

              {/* Mood rating slider */}
              <div className="pb-1">
                <FieldLabel right={
                  <span className="flex items-center gap-1.5 text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                    <MoodFace rating={form.rating} /> {form.rating}/10
                  </span>
                }>
                  Mood Rating
                </FieldLabel>
                <input type="range" min={1} max={10} step={1} value={form.rating}
                       onChange={e => set('rating', parseInt(e.target.value, 10))}
                       className="mood-slider" aria-label="Mood rating" />
                <div className="flex justify-between text-[10px] mt-2" style={{ color: 'var(--text-muted)' }}>
                  <span>Bad</span><span>Neutral</span><span>Great</span>
                </div>
              </div>
            </div>

            {/* ── Footer ── */}
            <div className="flex items-center gap-3 px-5 py-4 flex-shrink-0"
                 style={{ borderTop: '1px solid var(--border-subtle)' }}>
              <button onClick={onClose}
                      className="flex-1 h-11 rounded-xl text-sm font-semibold transition-colors hover:bg-white/[0.05]"
                      style={{ background: 'var(--bg-primary)', color: 'var(--text-primary)', border: '1px solid var(--border-subtle)' }}>
                Cancel
              </button>
              <button onClick={() => onSave(form)} disabled={saving}
                      className="flex-1 h-11 rounded-xl text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
                      style={{ background: 'linear-gradient(90deg, #7B4DE8, #A34AE7)' }}>
                {saving ? 'Saving…' : 'Save Entry'}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}