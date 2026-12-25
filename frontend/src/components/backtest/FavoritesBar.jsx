import { useRef } from 'react'
import { TOOLS } from '../../lib/backtest/drawings'
import { readPref, writePref } from '../../lib/backtest/prefs'
import { TOOL_ICONS } from './DrawingToolbar'

const POS = 'trado_bt_fav_pos'                     // where the user left the bar (this browser only)
const EXTRA = { cursor: 'Cross', eraser: 'Eraser' }

/** TradingView's floating "favorite drawing tools" bar: drag it by the dots, click a tool to draw with it. */
export default function FavoritesBar({ tools, tool, onTool }) {
  const ref = useRef(null)
  const saved = readPref(POS, null)

  const startDrag = (e) => {
    e.preventDefault()
    const bar = ref.current, host = bar.parentElement
    const h = host.getBoundingClientRect(), b = bar.getBoundingClientRect()
    const dx = e.clientX - b.left, dy = e.clientY - b.top
    const at = { x: b.left - h.left, y: b.top - h.top }
    const move = (ev) => {
      at.x = Math.max(0, Math.min(h.width - b.width, ev.clientX - h.left - dx))
      at.y = Math.max(0, Math.min(h.height - b.height, ev.clientY - h.top - dy))
      Object.assign(bar.style, { left: `${at.x}px`, top: `${at.y}px`, bottom: 'auto', transform: 'none' })
    }
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up)
      writePref(POS, at)
    }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
  }

  const place = saved
    ? { left: `min(${saved.x}px, calc(100% - 48px))`, top: `min(${saved.y}px, calc(100% - 44px))` }
    : { left: '50%', bottom: 74, transform: 'translateX(-50%)' }

  return (
    <div ref={ref} data-bt-ui="" role="toolbar" aria-label="Favorite drawing tools" onPointerDown={(e) => e.stopPropagation()}
         className="absolute z-30 flex items-center gap-0.5 p-1 rounded-lg w-max"
         style={{ ...place, background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', boxShadow: '0 8px 28px rgba(0,0,0,0.45)' }}>
      <div onPointerDown={startDrag} title="Drag to move" className="w-4 h-8 flex items-center justify-center cursor-grab active:cursor-grabbing" style={{ color: 'var(--text-muted)', touchAction: 'none' }}>
        <svg width="8" height="14" viewBox="0 0 8 14" fill="currentColor">{[2, 7, 12].flatMap(y => [2, 6].map(x => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.2" />))}</svg>
      </div>
      {tools.map((t) => {
        const Icon = TOOL_ICONS[t]
        if (!Icon) return null
        const label = TOOLS[t]?.label || EXTRA[t] || t
        const on = tool === t
        return (
          <button key={t} type="button" title={label} aria-label={label} aria-pressed={on} onClick={() => onTool(t)}
                  className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-white/[0.08]"
                  style={{ color: on ? 'var(--accent-purple-light)' : 'var(--text-secondary)', background: on ? 'rgba(139,92,246,0.18)' : undefined }}>
            <Icon size={24} />
          </button>
        )
      })}
    </div>
  )
}