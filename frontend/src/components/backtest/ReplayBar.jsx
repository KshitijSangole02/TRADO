import { useRef, useState } from 'react'
import Popover from './Popover'
import { Play, Pause, SkipForward, SkipBack, CalendarClock } from 'lucide-react'

export const SPEEDS = [0.25, 0.5, 1, 2, 4, 8]
const ACCENT = 'var(--accent-purple)'

const IconBtn = ({ title, onClick, active, disabled, children }) => (
  <button title={title} onClick={onClick} disabled={disabled}
          className="h-8 min-w-8 px-2 flex items-center justify-center gap-1.5 rounded-md text-[12px] font-medium transition-colors disabled:opacity-40 hover:bg-white/10"
          style={{ color: active ? 'var(--accent-purple-light)' : 'var(--text-secondary)', background: active ? 'rgba(139,92,246,0.16)' : undefined }}>
    {children}
  </button>
)

/**
 * Replay controls: [select bar] [play] [next] [jump] ── timeline ── date · speeds.
 * The timeline shows how far through the session the replay is; drag the knob or click the line to jump
 * (forward replays candle by candle, backward rewinds — the workspace asks first if that would undo trades).
 */
export default function ReplayBar({
  clock, playing, onPlay, onPause, onNext, speed, onSpeed, selecting, onSelectBar,
  onJump, onSeekFrac, progress, atEnd, minDate, maxDate,
}) {
  const [jumpOpen, setJumpOpen] = useState(false)
  const [val, setVal] = useState('')
  const [drag, setDrag] = useState(null)             // 0..1 while the knob is being dragged
  const jumpRef = useRef(null)
  const trackRef = useRef(null)

  const fracAt = (e) => {
    const r = trackRef.current.getBoundingClientRect()
    return Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)))
  }
  const down = (e) => {
    if (e.button !== 0 || !onSeekFrac) return
    e.currentTarget.setPointerCapture(e.pointerId)
    setDrag(fracAt(e))
  }
  const move = (e) => { if (drag != null) setDrag(fracAt(e)) }
  const up = (e) => {
    if (drag == null) return
    const f = fracAt(e)
    setDrag(null)
    onSeekFrac(f)
  }
  const shown = Math.max(0, Math.min(1, drag ?? progress))

  return (
    <div className="flex-shrink-0 flex items-center gap-1 px-3 h-11" style={{ background: 'var(--bg-card)', borderTop: '1px solid var(--border-subtle)' }}>
      <IconBtn title="Select bar — click the chart to jump to that candle (forward or back)" active={selecting} onClick={onSelectBar}>
        <SkipBack size={15} />
      </IconBtn>

      <button title={playing ? 'Pause (Shift+↓)' : 'Play (Shift+↓)'} onClick={playing ? onPause : onPlay} disabled={atEnd}
              className="w-8 h-8 rounded-full flex items-center justify-center text-white transition-opacity hover:opacity-90 disabled:opacity-40"
              style={{ background: ACCENT, boxShadow: '0 2px 10px rgba(139,92,246,0.35)' }}>
        {playing ? <Pause size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" style={{ marginLeft: 1 }} />}
      </button>

      <IconBtn title="Next bar (Shift+→)" onClick={onNext} disabled={atEnd}><SkipForward size={15} /></IconBtn>

      <div ref={jumpRef}>
        <IconBtn title="Jump to a date" onClick={() => setJumpOpen(o => !o)} active={jumpOpen} disabled={atEnd}><CalendarClock size={15} /></IconBtn>
      </div>
      <Popover anchorRef={jumpRef} open={jumpOpen} onClose={() => setJumpOpen(false)} placement="top">
        <div className="p-2.5 flex items-center gap-2">
          <input type="datetime-local" value={val} min={minDate} max={maxDate} onChange={(e) => setVal(e.target.value)}
                 className="rounded-md px-2 py-1.5 text-[12.5px] outline-none" style={{ background: 'var(--bg-primary)', border: '1px solid var(--border-subtle)', color: 'var(--text-primary)' }} />
          <button onClick={() => { if (val) { onJump(val); setJumpOpen(false) } }} disabled={!val}
                  className="btn-primary px-3 py-1.5 rounded-md text-[12px] font-semibold text-white disabled:opacity-40">Go</button>
        </div>
      </Popover>

      {/* timeline */}
      <div className="flex-1 min-w-[80px] mx-3 h-8 flex items-center touch-none" style={{ cursor: onSeekFrac ? 'pointer' : 'default' }}
           onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)}>
        <div ref={trackRef} className="relative w-full h-[3px] rounded-full" style={{ background: 'rgba(255,255,255,0.12)' }}>
          <div className="absolute left-0 top-0 h-full rounded-full" style={{ width: `${shown * 100}%`, background: ACCENT, transition: drag != null ? 'none' : 'width .2s' }} />
          <div className="absolute top-1/2 w-3 h-3 rounded-full" style={{ left: `${shown * 100}%`, transform: 'translate(-50%,-50%)', background: '#fff', border: `2px solid ${ACCENT}`, boxShadow: '0 0 0 3px rgba(139,92,246,0.18)' }} />
        </div>
      </div>

      <span className="text-[12.5px] font-semibold tabular-nums whitespace-nowrap" style={{ color: 'var(--text-primary)' }}>{clock || '—'}</span>
      {atEnd && <span className="ml-1 text-[10.5px] px-1.5 py-0.5 rounded whitespace-nowrap" style={{ background: 'rgba(245,158,11,0.15)', color: '#F59E0B' }}>End of range</span>}

      <div className="flex items-center gap-0.5 ml-3">
        {SPEEDS.map(s => (
          <button key={s} onClick={() => onSpeed(s)} className="h-7 px-2 rounded-md text-[11.5px] font-semibold tabular-nums transition-colors hover:bg-white/10"
                  style={{ color: speed === s ? '#fff' : 'var(--text-muted)', background: speed === s ? ACCENT : 'transparent' }}>{s}x</button>
        ))}
      </div>
    </div>
  )
}