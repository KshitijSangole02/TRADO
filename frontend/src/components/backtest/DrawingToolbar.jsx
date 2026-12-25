import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { usePortalRoot } from '../../lib/backtest/portal'
import Popover from './Popover'
import EmojiPicker from './EmojiPicker'
import { TOOLS, TOOL_MENUS } from '../../lib/backtest/drawings'

// ── icons ───────────────────────────────────────────────────────────────────
// Drawn on TradingView's 28 × 28 grid: hairline strokes (~1px), round caps, and hollow 2.5-radius anchor
// nodes with the line stopping at the node's edge. Every icon takes `size`; the stroke is rescaled so it
// stays ≈1.1px whether it is shown in the rail (28) or in a fly-out row (24).
const Svg = ({ children, size = 28, ...p }) => (
  <svg width={size} height={size} viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeWidth={(1.1 * 28) / size} strokeLinecap="round" strokeLinejoin="round" {...p}>{children}</svg>
)
const NR = 2.5
const Node = ({ x, y, r = NR }) => <circle cx={x} cy={y} r={r} />
/** Path for a→b, shortened by ra / rb at either end so it stops at a node's edge. */
function seg(a, b, ra = 0, rb = 0) {
  const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1
  const ux = dx / d, uy = dy / d, f = (n) => n.toFixed(2)
  return `M${f(a[0] + ux * ra)} ${f(a[1] + uy * ra)}L${f(b[0] - ux * rb)} ${f(b[1] - uy * rb)}`
}
const Seg = ({ a, b, ra = 0, rb = 0 }) => <path d={seg(a, b, ra, rb)} />
/** Connected vertices, every vertex an anchor node. */
const Chain = ({ pts, closed = false, r = NR }) => {
  const n = pts.length, last = closed ? n : n - 1
  return (<>
    {Array.from({ length: last }, (_, i) => <Seg key={i} a={pts[i]} b={pts[(i + 1) % n]} ra={r} rb={r} />)}
    {pts.map((q, i) => <Node key={i} x={q[0]} y={q[1]} r={r} />)}
  </>)
}
// the "L" / "S" letters of the position tools, drawn as paths so they never depend on a font
const LetterL = () => <path d="M12.6 9v5.4h3.9" />
const LetterS = () => <path d="M16.6 9.6c-.9-.9-4.4-1-4.4 1 0 2.1 4.6 1.1 4.6 3.4 0 1.9-3.5 1.9-4.7.8" />

const ICON = {
  cursor: (p) => <Svg {...p}><path d="M14 2.5v8M14 17.5v8M2.5 14h8M17.5 14h8" /></Svg>,
  eraser: (p) => <Svg {...p}><g transform="rotate(-45 14 14)"><rect x="3.5" y="9" width="21" height="10" rx="2" /><path d="M13 9v10" /></g><path d="M12.5 24.5h12" /></Svg>,

  trendline: (p) => <Svg {...p}><Seg a={[6, 22]} b={[22, 6]} ra={NR} rb={NR} /><Node x={6} y={22} /><Node x={22} y={6} /></Svg>,
  ray: (p) => <Svg {...p}><Seg a={[6, 22]} b={[25.5, 2.5]} ra={NR} /><Node x={6} y={22} /></Svg>,
  info: (p) => <Svg {...p}><Seg a={[6, 22]} b={[22, 10]} ra={NR} rb={NR} /><Node x={6} y={22} /><Node x={22} y={10} /><path d="M4 4.5h8M4 8h5" /></Svg>,
  extended: (p) => <Svg {...p}><Seg a={[2.5, 25.5]} b={[9.5, 18.5]} rb={NR} /><Seg a={[9.5, 18.5]} b={[18.5, 9.5]} ra={NR} rb={NR} /><Seg a={[18.5, 9.5]} b={[25.5, 2.5]} ra={NR} /><Node x={9.5} y={18.5} /><Node x={18.5} y={9.5} /></Svg>,
  arrow: (p) => <Svg {...p}><Seg a={[6, 22]} b={[22, 6]} ra={NR} /><Node x={6} y={22} /><path d="M15.5 6H22v6.5" /></Svg>,
  hline: (p) => <Svg {...p}><path d="M2.5 14h9M16.5 14h9" /><Node x={14} y={14} /></Svg>,
  hray: (p) => <Svg {...p}><path d="M8 14h17.5" /><Node x={5.5} y={14} /></Svg>,
  vline: (p) => <Svg {...p}><path d="M14 2.5v9M14 16.5v9" /><Node x={14} y={14} /></Svg>,
  cross: (p) => <Svg {...p}><path d="M2.5 14h9M16.5 14h9M14 2.5v9M14 16.5v9" /><Node x={14} y={14} /></Svg>,
  channel: (p) => <Svg {...p}><Seg a={[5.5, 12.5]} b={[22.5, 5.5]} ra={NR} rb={NR} /><Node x={5.5} y={12.5} /><Node x={22.5} y={5.5} /><Seg a={[5.5, 22]} b={[22.5, 15]} /><Node x={14} y={18.5} /></Svg>,

  // Fib retracement — four levels, anchors on the 2nd (right) and 4th (left)
  fib: (p) => <Svg {...p}><path d="M3 4h22M3 10h17M3 16h22M8 22h17" /><Node x={22.5} y={10} /><Node x={5.5} y={22} /></Svg>,

  long: (p) => <Svg {...p}><path d="M8 5h17.5M3 16.5h22.5M8 22h17.5" /><Node x={5.5} y={5} /><Node x={5.5} y={22} /><LetterL /></Svg>,
  short: (p) => <Svg {...p}><path d="M8 5h17.5M3 16.5h22.5M8 22h17.5" /><Node x={5.5} y={5} /><Node x={5.5} y={22} /><LetterS /></Svg>,
  priceRange: (p) => <Svg {...p}><path d="M9 4.5h10M9 23.5h10M14 4.5v19M10.8 8.2 14 4.5l3.2 3.7M10.8 19.8 14 23.5l3.2-3.7" /></Svg>,
  dateRange: (p) => <Svg {...p}><path d="M4.5 9v10M23.5 9v10M4.5 14h19M8.2 10.8 4.5 14l3.7 3.2M19.8 10.8 23.5 14l-3.7 3.2" /></Svg>,
  measure: (p) => <Svg {...p}><rect x="4.5" y="4.5" width="19" height="19" rx="1" /><path d="M14 8.5v11M8.5 14h11M11.6 10.9 14 8.5l2.4 2.4M11.6 17.1 14 19.5l2.4-2.4M10.9 11.6 8.5 14l2.4 2.4M17.1 11.6 19.5 14l-2.4 2.4" /></Svg>,

  brush: (p) => <Svg {...p}><path d="M18.6 4.6l4.8 4.8-8.4 8.4-4.8-4.8z" /><path d="M10.4 13.6c-3.2.2-4.5 3.1-4.7 6-.1 1.6-1 2.6-2.2 3.2 3.4.7 7.7-.2 8.9-3.7.3-.9.2-1.8-.2-2.7" /></Svg>,
  highlighter: (p) => <Svg {...p}><path d="M17.6 4.4l6 6-9.4 9.4-6-6z" /><path d="M8.2 13.8l-2.9 2.9v3.8h4.4l1.7-1.7M4 24h11" /></Svg>,
  arrowUp: (p) => <Svg {...p}><path d="M14 3.5 23 13.5h-5.8v11h-6.4v-11H5z" /></Svg>,
  arrowDown: (p) => <Svg {...p}><path d="M14 24.5 23 14.5h-5.8v-11h-6.4v11H5z" /></Svg>,

  // Shapes — the group icon in the rail is this one: a square with an anchor on every corner
  rect: (p) => <Svg {...p}><Chain pts={[[5.5, 5.5], [22.5, 5.5], [22.5, 22.5], [5.5, 22.5]]} closed /></Svg>,
  path: (p) => <Svg {...p}><Chain pts={[[5, 21.5], [10, 8.5], [16, 17.5]]} /><Seg a={[16, 17.5]} b={[24.5, 5.5]} ra={NR} /><path d="M18.4 5.4h6.2v6.2" /></Svg>,
  circle: (p) => <Svg {...p}><circle cx="14" cy="14" r="10.5" /><Node x={24.5} y={14} /></Svg>,
  ellipse: (p) => <Svg {...p}><ellipse cx="14" cy="14" rx="11" ry="7.5" /><Node x={3} y={14} /><Node x={25} y={14} /></Svg>,
  polyline: (p) => <Svg {...p}><Chain pts={[[14, 4.5], [23, 11], [19.5, 22.5], [8.5, 22.5], [5, 11]]} closed r={2.2} /></Svg>,
  triangle: (p) => <Svg {...p}><Chain pts={[[14, 5], [23, 22], [5, 22]]} closed /></Svg>,

  text: (p) => <Svg {...p}><path d="M5 7.5V5.5h18v2M14 5.5v17M10.5 22.5h7" /></Svg>,
  emoji: (p) => <Svg {...p}><circle cx="14" cy="14" r="10.5" /><circle cx="10.4" cy="11.6" r="0.9" fill="currentColor" stroke="none" /><circle cx="17.6" cy="11.6" r="0.9" fill="currentColor" stroke="none" /><path d="M9.6 16.4c1.3 2.1 3 3.1 4.4 3.1s3.1-1 4.4-3.1" /></Svg>,
  ruler: (p) => <Svg {...p}><g transform="rotate(-45 14 14)"><rect x="2.5" y="8.5" width="23" height="11" rx="1.8" /><path d="M7 8.5v4M11 8.5v2.5M15 8.5v4M19 8.5v2.5M23 8.5v4" /></g></Svg>,
  zoom: (p) => <Svg {...p}><circle cx="12.5" cy="12.5" r="9" /><path d="M12.5 8.3v8.4M8.3 12.5h8.4M19.4 19.4l5.6 5.6" /></Svg>,

  // bottom of the rail
  magnet: (p) => <Svg {...p}><path d="M6.5 15.5V11a7.5 7.5 0 0 1 15 0v4.5M10.6 15.5V11a3.4 3.4 0 0 1 6.8 0v4.5" /><path d="M6.5 15.5v4h4.1v-4M17.4 15.5v4h4.1v-4M6.5 17.6h4.1M17.4 17.6h4.1" /><path d="M8.9 21.4 7.6 23.3l2 .6-1.4 2M19.1 21.4l-1.3 1.9 2 .6-1.4 2" /></Svg>,
  trash: (p) => <Svg {...p}><path d="M4.5 7h19M10.5 7V5.2c0-.7.5-1.2 1.2-1.2h4.6c.7 0 1.2.5 1.2 1.2V7M6.6 7l1.3 15.6c.1.9.8 1.4 1.6 1.4h9c.8 0 1.5-.5 1.6-1.4L21.4 7" /></Svg>,
}
// icons with an on / off look are real components, so React never hands them anything but props
const StayIcon = ({ on, ...p }) => <Svg {...p}><path d="M4 23.6l1.2-4.4L16 8.4l3.2 3.2L8.4 22.4z" /><path d="M16 8.4l1.9-1.9a1.5 1.5 0 0 1 2.1 0l1.1 1.1a1.5 1.5 0 0 1 0 2.1l-1.9 1.9M5.4 19.4l3.2 3.2" /><rect x="17.5" y="18.5" width="7.5" height="6.2" rx="1.2" />{on ? <path d="M19.4 18.5v-1.7a1.9 1.9 0 0 1 3.8 0v1.7" /> : <path d="M19.4 18.5v-1.7a1.9 1.9 0 0 1 3.5-1" />}<path d="M21.25 21v1.4" /></Svg>
const LockIcon = ({ on, ...p }) => <Svg {...p}><rect x="5.5" y="12.5" width="17" height="12" rx="2.5" />{on ? <path d="M9.5 12.5V9.5a4.5 4.5 0 0 1 9 0v3" /> : <path d="M9.5 12.5V9.5a4.5 4.5 0 0 1 8.7-1.6" />}<path d="M14 17.4v2.6" strokeWidth="2.2" /></Svg>
const EyeIcon = ({ off, ...p }) => <Svg {...p}><path d="M3 11.5C6.2 6.6 10 5 14 5s7.8 1.6 11 6.5c-3.2 4.9-7 6.5-11 6.5S6.2 16.4 3 11.5z" /><circle cx="14" cy="11.5" r="3.6" /><circle cx="14" cy="11.5" r="0.9" fill="currentColor" stroke="none" />
    <path d="M24.6 18.4l-4.1 4.1" /><path d="M20.5 22.5c-2.2-.5-3.7.7-3.9 2.8 2.1.2 3.7-.5 4.5-1.9" />{off && <path d="M4.5 25 23.5 3.5" />}</Svg>

/** Exported for anywhere that needs a tool's icon: <TOOL_ICONS.trendline size={22} /> */
export const TOOL_ICONS = ICON
const Ico = ({ id, size = 28 }) => { const C = ICON[id]; return C ? <C size={size} /> : null }

const accent = 'var(--accent-purple-light)'
const ACTIVE_BG = 'rgba(139,92,246,0.18)'

// ── tooltip (rendered in <body> so the rail can never clip it) ─────────────
function Tip({ text, children }) {
  const ref = useRef(null)
  const root = usePortalRoot()
  const [pos, setPos] = useState(null)
  const timer = useRef(0)
  const show = () => { timer.current = window.setTimeout(() => { const r = ref.current?.getBoundingClientRect(); if (r) setPos({ x: r.right + 12, y: r.top + r.height / 2 }) }, 280) }
  const hide = () => { window.clearTimeout(timer.current); setPos(null) }
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return (
    <div ref={ref} onPointerEnter={show} onPointerLeave={hide} onPointerDown={hide} className="relative flex">
      {children}
      {pos && root && createPortal(
        <div className="fixed z-[200] pointer-events-none px-2.5 py-1.5 rounded-md text-[12px] whitespace-nowrap"
             style={{ left: pos.x, top: pos.y, transform: 'translateY(-50%)', background: '#2A2E39', color: '#fff', boxShadow: '0 4px 14px rgba(0,0,0,0.5)' }}>{text}</div>,
        root,
      )}
    </div>
  )
}

function RailButton({ active, on, title, onClick, children, danger }) {
  return (
    <Tip text={title}>
      <button type="button" onClick={onClick} aria-label={title}
              className="w-10 h-10 flex items-center justify-center rounded-md transition-colors hover:bg-white/[0.07]"
              style={{ color: active ? accent : on ? accent : danger ? 'var(--negative-red)' : 'var(--text-secondary)', background: active ? ACTIVE_BG : on ? 'rgba(139,92,246,0.09)' : undefined }}>
        {children}
      </button>
    </Tip>
  )
}

/** A rail button with a small tab on its right edge that opens the fly-out of related tools. */
function FlyoutGroup({ active, title, onMain, icon, children }) {
  const [open, setOpen] = useState(false)
  const anchor = useRef(null)
  return (
    <div ref={anchor} className="relative group/fly">
      <RailButton active={active} title={title} onClick={() => { setOpen(false); onMain() }}>{icon}</RailButton>
      <button type="button" onClick={() => setOpen(o => !o)} aria-label={`${title} — more tools`}
              className="absolute top-1/2 -translate-y-1/2 -right-[5px] w-[14px] h-[22px] rounded flex items-center justify-center opacity-0 group-hover/fly:opacity-100 focus:opacity-100 transition-opacity"
              style={{ background: open ? '#363A45' : '#262A35', color: '#D1D4DC', zIndex: 2, opacity: open ? 1 : undefined }}>
        <svg width="7" height="9" viewBox="0 0 7 9"><path d="M1.5 1.2 5 4.5 1.5 7.8" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      <Popover anchorRef={anchor} open={open} onClose={() => setOpen(false)} placement="right" offset={12} style={{ borderRadius: 8 }}>
        {children(() => setOpen(false))}
      </Popover>
    </div>
  )
}

const Divider = () => <div className="my-1.5 mx-[10px] h-px" style={{ background: 'var(--border-subtle)' }} />

const STAR = '#F7A21B'
export const StarIcon = ({ filled, size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? STAR : 'none'} stroke={filled ? STAR : 'currentColor'} strokeWidth="1.6" strokeLinejoin="round">
    <path d="M12 3.4l2.65 5.4 5.95.86-4.3 4.2 1.02 5.92L12 16.98l-5.32 2.8 1.02-5.92-4.3-4.2 5.95-.86z" />
  </svg>
)

/** A fly-out row. The star (shown on hover, and always once set) pins the tool to the favorites bar. */
function MenuItem({ id, label, hint, on, onClick, fav, onFav }) {
  return (
    <div className="group/item flex items-center h-[34px] pr-2 transition-colors hover:bg-white/[0.06]" style={{ background: on ? ACTIVE_BG : undefined }}>
      <button type="button" role="menuitem" onClick={onClick} className="flex-1 h-full flex items-center gap-3 pl-3 pr-2 text-left text-[13px]"
              style={{ color: on ? accent : 'var(--text-primary)' }}>
        <span className="w-6 flex-shrink-0 flex" style={{ color: on ? accent : 'var(--text-secondary)' }}><Ico id={id} size={24} /></span>
        <span className="flex-1 whitespace-nowrap">{label}</span>
        {hint && <span className="text-[11px] pl-4" style={{ color: 'var(--text-muted)' }}>{hint}</span>}
      </button>
      <button type="button" onClick={onFav} aria-pressed={fav} aria-label={fav ? `Remove ${label} from favorites` : `Add ${label} to favorites`}
              title={fav ? 'Remove from favorites' : 'Add to favorites'}
              className={`w-7 h-7 flex-shrink-0 flex items-center justify-center rounded hover:bg-white/10 focus:opacity-100 ${fav ? '' : 'opacity-0 group-hover/item:opacity-100'}`}
              style={{ color: 'var(--text-muted)' }}>
        <StarIcon filled={fav} />
      </button>
    </div>
  )
}
const SectionTitle = ({ children }) => <p className="px-3 pt-2.5 pb-1 text-[10.5px] font-semibold tracking-wider uppercase" style={{ color: 'var(--text-muted)' }}>{children}</p>

export default function DrawingToolbar({
  tool, onTool, magnet, onMagnet, stay, onStay, lockAll, onLock, hideAll, onHide, onClear,
  emoji, onEmoji, recentEmoji, hasDrawings,
  favorites = [], onToggleFavorite, favBarOpen, onToggleFavBar,
}) {
  const star = (t) => ({ fav: favorites.includes(t), onFav: () => onToggleFavorite(t) })
  const [last, setLast] = useState({ lines: 'trendline', fib: 'fib', forecast: 'long', shapes: 'rect', cursors: 'cursor' })
  const pick = (menuId, t, close) => { setLast(s => ({ ...s, [menuId]: t })); onTool(t); close() }
  const cursorActive = tool === 'cursor' || tool === 'eraser' || !tool

  // Same order and grouping as the reference rail: cursor + drawing groups, text, emoji │ measure, zoom │ magnet, stay, lock, hide │ remove
  return (
    <div className="flex flex-col items-center py-2 gap-0.5 h-full flex-shrink-0 overflow-y-auto overflow-x-hidden" style={{ width: 52, scrollbarWidth: 'none', background: 'var(--bg-card)', borderRight: '1px solid var(--border-subtle)' }}>
      {/* cursors */}
      <FlyoutGroup active={cursorActive} title={last.cursors === 'eraser' ? 'Eraser' : 'Cross'} icon={<Ico id={last.cursors} />}
                   onMain={() => onTool(last.cursors)}>
        {(close) => (
          <div className="py-1.5 min-w-[200px]">
            <MenuItem id="cursor" label="Cross" {...star('cursor')} on={tool === 'cursor'} onClick={() => pick('cursors', 'cursor', close)} />
            <MenuItem id="eraser" label="Eraser" {...star('eraser')} on={tool === 'eraser'} onClick={() => pick('cursors', 'eraser', close)} />
          </div>
        )}
      </FlyoutGroup>

      {TOOL_MENUS.map(m => {
        const cur = last[m.id]
        const active = m.sections.some(s => s.tools.includes(tool))
        return (
          <FlyoutGroup key={m.id} active={active} title={`${m.label} — ${TOOLS[cur].label}`} icon={<Ico id={cur} />} onMain={() => onTool(cur)}>
            {(close) => (
              <div className="py-1.5 min-w-[250px]">
                {m.sections.map((sec, i) => (
                  <div key={sec.title}>
                    {i > 0 && <div className="my-1 h-px" style={{ background: 'var(--border-subtle)' }} />}
                    <SectionTitle>{sec.title}</SectionTitle>
                    {sec.tools.map(t => <MenuItem key={t} id={t} {...star(t)} label={TOOLS[t].label} hint={TOOLS[t].key ? `Alt+${TOOLS[t].key}` : null} on={tool === t} onClick={() => pick(m.id, t, close)} />)}
                  </div>
                ))}
              </div>
            )}
          </FlyoutGroup>
        )
      })}

      <FlyoutGroup active={tool === 'text'} title="Text" icon={<Ico id="text" />} onMain={() => onTool('text')}>
        {(close) => (
          <div className="py-1.5 min-w-[200px]">
            <MenuItem id="text" label="Text" {...star('text')} on={tool === 'text'} onClick={() => { onTool('text'); close() }} />
          </div>
        )}
      </FlyoutGroup>

      <FlyoutGroup active={tool === 'emoji'} title={`Emojis — ${emoji} click to stamp, tab to choose`} onMain={() => onTool('emoji')}
                   icon={<Ico id="emoji" />}>
        {(close) => <EmojiPicker recent={recentEmoji} onPick={(e) => { onEmoji(e); onTool('emoji'); close() }} />}
      </FlyoutGroup>

      <Divider />
      <RailButton active={tool === 'measure'} title="Measure (Alt+M)" onClick={() => onTool('measure')}><Ico id="ruler" /></RailButton>
      <RailButton active={tool === 'zoom'} title="Zoom in — drag a box" onClick={() => onTool('zoom')}><Ico id="zoom" /></RailButton>

      <Divider />
      <RailButton on={magnet} title={`Magnet mode — snap to candle highs / lows / open / close: ${magnet ? 'on' : 'off'}`} onClick={onMagnet}><Ico id="magnet" /></RailButton>
      <RailButton on={stay} title={`Stay in drawing mode: ${stay ? 'on' : 'off'}`} onClick={onStay}><StayIcon on={stay} /></RailButton>
      <RailButton on={lockAll} title={lockAll ? 'Unlock all drawings' : 'Lock all drawings'} onClick={onLock}><LockIcon on={lockAll} /></RailButton>
      <RailButton on={hideAll} title={hideAll ? 'Show all drawings' : 'Hide all drawings'} onClick={onHide}><EyeIcon off={hideAll} /></RailButton>

      <RailButton on={favBarOpen && favorites.length > 0} onClick={onToggleFavBar}
                  title={favorites.length ? `${favBarOpen ? 'Hide' : 'Show'} favorite drawing tools` : 'Star a tool in any menu to build your favorites bar'}>
        <StarIcon filled={favBarOpen && favorites.length > 0} size={20} />
      </RailButton>

      <Divider />
      <RailButton title="Remove all drawings" danger={hasDrawings} onClick={onClear}>
        <span style={{ opacity: hasDrawings ? 1 : 0.5, display: 'flex' }}><Ico id="trash" /></span>
      </RailButton>
    </div>
  )
}