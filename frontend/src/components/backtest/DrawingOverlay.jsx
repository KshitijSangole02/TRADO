import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { TOOLS, makeDrawing, defaultPosition, movePoints, visibleOnTf, applyHandle, simplifyPx, screenPositionSize, isAbove } from '../../lib/backtest/drawings'
import { renderDrawing } from './DrawingShapes'
import { fmtUsd } from '../../lib/backtest/stats'
import { useTheme } from '../../hooks/useTheme'
import { themeColors } from '../../lib/backtest/chartSettings'
import { parseColor } from '../../lib/backtest/colors'
import { Scissors } from 'lucide-react'

const SL_COLOR = '#F43F5E', TP_COLOR = '#3B82F6', BUY = '#22C55E', SELL = '#F43F5E'
const fmtP = (n, d) => Number(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: false })

/** Width of a segmented trade tag: [ LABEL | value | ✕ ]. Shared so extra buttons can line up beside it. */
const segW = (label, value, closable) => ({ lw: label.length * 7.2 + 16, vw: value ? value.length * 6.9 + 16 : 0, cw: closable ? 22 : 0 })
function chipBox(parts, closable, align, paneW) {
  const [label, value = ''] = Array.isArray(parts) ? parts : [parts, '']
  const { lw, vw, cw } = segW(label, value, closable)
  const w = lw + vw + cw
  const x = align === 'left' ? 10 : align === 'center' ? (paneW - w) / 2 : paneW - 10 - w
  return { x, w, right: x + w }
}

/**
 * A tag sitting on a trade line, built like TradingView's order tags: a solid LABEL block, the value in an outlined block
 * in the same colour, and (when it can be removed) a light ✕ block on the end.
 */
function TradeChip({ paneW, align = 'right', y, label, value = '', color, onClose, onDragStart, cursor = 'ns-resize', title }) {
  const { x, right } = chipBox([label, value], !!onClose, align, paneW)
  const { lw, vw, cw } = segW(label, value, !!onClose)
  const h = 22, top = y - h / 2, r = 3
  const left = (px, wd) => `M${px + r},${top} h${wd - r} v${h} h${-(wd - r)} a${r},${r} 0 0 1 ${-r},${-r} v${-(h - 2 * r)} a${r},${r} 0 0 1 ${r},${-r} z`
  return (
    <g>
      <g style={{ pointerEvents: 'all', cursor }} onPointerDown={onDragStart}>
        <title>{title}</title>
        <path d={left(x, lw)} fill={color} />
        <text x={x + lw / 2} y={y} textAnchor="middle" dominantBaseline="central" fontSize={11.5} fontWeight={700} fill="#fff">{label}</text>
        {vw > 0 && <>
          <rect x={x + lw} y={top + 0.5} width={vw} height={h - 1} fill="#15161B" fillOpacity={0.92} stroke={color} strokeWidth={1} strokeOpacity={0.9}
                rx={!onClose ? r : 0} />
          <rect x={x + lw} y={top + 0.5} width={vw} height={h - 1} fill={color} fillOpacity={0.14} rx={!onClose ? r : 0} />
          <text x={x + lw + vw / 2} y={y} textAnchor="middle" dominantBaseline="central" fontSize={11.5} fontWeight={600} fill={color}>{value}</text>
        </>}
      </g>
      {onClose && (
        <g style={{ pointerEvents: 'all', cursor: 'pointer' }} onPointerDown={(e) => { e.stopPropagation(); onClose() }}>
          <title>{title?.includes('✕') ? title : 'Remove'}</title>
          <rect x={right - cw} y={top + 0.5} width={cw} height={h - 1} rx={r} fill="#C7D3EA" stroke="#5B8DEF" strokeWidth={1} />
          <path d={`M${right - cw / 2 - 3.4},${y - 3.4} l6.8,6.8 M${right - cw / 2 + 3.4},${y - 3.4} l-6.8,6.8`} stroke="#3A6FD8" strokeWidth={1.6} strokeLinecap="round" />
        </g>
      )}
    </g>
  )
}

/** A small read-only price tag at the right edge (high / low, bar countdown). */
function LevelTag({ paneW, y, text, color }) {
  const w = text.length * 6.6 + 14
  return (
    <g style={{ pointerEvents: 'none' }}>
      <rect x={paneW - w - 4} y={y - 9} width={w} height={18} rx={3} fill={color} />
      <text x={paneW - w / 2 - 4} y={y} textAnchor="middle" dominantBaseline="central" fontSize={10.5} fontWeight={700} fill="#fff">{text}</text>
    </g>
  )
}

const MiniBtn = ({ x, y, label, color, onClick, title }) => (
  <g style={{ pointerEvents: 'all', cursor: 'pointer' }} onPointerDown={(e) => { e.stopPropagation(); onClick() }}>
    <title>{title}</title>
    <rect x={x} y={y - 9} width={label.length * 6.6 + 12} height={18} rx={4} fill="rgba(17,17,22,0.9)" stroke={color} strokeWidth={1} />
    <text x={x + (label.length * 6.6 + 12) / 2} y={y} textAnchor="middle" dominantBaseline="central" fontSize={10.5} fontWeight={700} fill={color}>{label}</text>
  </g>
)
const btnW = (label) => label.length * 6.6 + 12

const AXIS_FONT = '"Trebuchet MS", Roboto, -apple-system, sans-serif'
const OPEN_SETTINGS = 'bt-open-drawing-settings'
const SHIFT_LINES = new Set(['trendline', 'ray', 'info', 'extended', 'arrow', 'fib', 'measure'])     // Shift → multiples of 45°
const SHIFT_SQUARE = new Set(['rect', 'ellipse'])                                                    // Shift → square / circle
const CUT = '#8B5CF6'                 // replay "select bar" line (the app accent)

/** Price label on the right scale (selection highlight, line price tags, crosshair while drawing). */
const PriceTag = ({ x, w, y, text, bg, color = '#fff', icon }) => (
  <g style={{ pointerEvents: 'none' }}>
    <rect x={x} y={y - 10} width={w} height={20} fill={bg} />
    {icon && <><circle cx={x + 11} cy={y} r={5} fill="none" stroke={color} strokeWidth={1} /><path d={`M${x + 11},${y - 2.6} v5.2 M${x + 8.4},${y} h5.2`} stroke={color} strokeWidth={1} /></>}
    <text x={x + (icon ? 21 : 7)} y={y} dominantBaseline="central" fontSize={11} fill={color} fontFamily={AXIS_FONT}>{text}</text>
  </g>
)
/** Date label on the bottom scale. */
const TimeTag = ({ x, y, h, paneW, text, bg, color = '#fff' }) => {
  const tw = text.length * 6.3 + 16
  const cx = Math.min(Math.max(x, tw / 2), paneW - tw / 2)
  return (
    <g style={{ pointerEvents: 'none' }}>
      <rect x={cx - tw / 2} y={y} width={tw} height={h} fill={bg} />
      <text x={cx} y={y + h / 2} textAnchor="middle" dominantBaseline="central" fontSize={11} fill={color} fontFamily={AXIS_FONT}>{text}</text>
    </g>
  )
}

const Handle = ({ h, bg, onDown, faint, onEnter, onLeave }) => {
  const common = { fill: bg, stroke: '#2962FF', strokeWidth: h.small ? 1.5 : 2, opacity: faint ? 0.65 : 1, style: { pointerEvents: 'auto', cursor: h.cursor || 'pointer' }, onPointerDown: onDown, onPointerEnter: onEnter, onPointerLeave: onLeave }
  // position tools use TradingView's bigger handles: 15px rounded squares and a round one on the entry
  const half = h.pos ? 6 : h.small ? 4 : 5
  if (h.pos) common.strokeWidth = 2
  return h.shape === 'square'
    ? <rect x={h.x - half} y={h.y - half} width={half * 2} height={half * 2} rx={h.pos ? 3.5 : h.small ? 1.5 : 2.5} {...common} />
    : <circle cx={h.x} cy={h.y} r={h.pos ? 6.5 : 5.5} {...common} />
}

export default function DrawingOverlay({
  api, getPane, tfSecs, tfKey, digits,
  drawings, onDrawingsChange, selectedId, onSelect, selectedIds, onToggleSelect,
  tool, onToolChange, stayInDrawing, magnet, lockAll, hideAll, emoji,
  onZoom, trading, ticket, onTicketChange, svgRef,
  cs, levels, tzFmt, spec, lockedTime, onPlus, onCrosshair, selecting = false,
}) {
  const { isDark } = useTheme()
  const th = themeColors(isDark)
  const proj = api.projector
  const pane = getPane()
  const w = pane.w, h = pane.h, paneX = pane.x || 0
  const chartBg = cs.canvas.bg || th.bg

  const [draft, setDraftState] = useState(null)
  const draftRef = useRef(null)
  const setDraft = (d) => { draftRef.current = d; setDraftState(d) }
  const [, setHover] = useState(null)
  // Shift + click (cursor tool): TradingView's quick measure. Shift+click, move, click again; it goes away on the next click or Esc.
  const [quick, setQuickState] = useState(null)           // { a, b, placing, down? }
  const quickRef = useRef(null)
  const setQuick = (q) => { quickRef.current = q; setQuickState(q) }
  const live = useRef({})
  live.current = { tool, proj, lockAll, hideAll, magnet, eraser: tool === 'eraser' }
  const lastLocal = useRef(null)                       // last pointer position over the chart (pane pixels)
  const [shiftDown, setShiftDown] = useState(false)
  const [cross, setCross] = useState(null)                 // pointer in pane pixels while it is over the chart (drives the crosshair)
  const geom = useRef({ w: 0, h: 0 })
  geom.current = { w, h }
  const [hoverId, setHoverId] = useState(null)
  const [zoomBox, setZoomBox] = useState(null)
  const [tradeDrag, setTradeDrag] = useState(null)          // { id, key, price }
  const [editing, setEditing] = useState(null)              // drawing id being text-edited
  const dragRef = useRef(null)
  const [plusPt, setPlusPt] = useState(null)
  const overPlus = useRef(false)
  const latest = useRef(drawings)
  const drawingsRef = useRef(drawings)
  drawingsRef.current = drawings
  const finishedAt = useRef(0)

  const eraser = tool === 'eraser'
  const drawingTool = !!tool && tool !== 'cursor' && !eraser
  const bars = api.getBars()

  const ctxBase = useMemo(() => ({
    px: (pt) => proj?.toPx(pt) ?? null,
    w, h, tfSecs, digits, spec, lastPrice: levels?.lastClose ?? null,
    barsBetween: (a, b) => proj?.barCountBetween(a, b) ?? 0,
    yToPrice: (y) => proj?.yToPrice(y), xToTime: (x) => proj?.xToTime(x),
    lastTime: bars.length ? bars[bars.length - 1].time : null,
    bars,
    onRemove: (id) => onDrawingsChange(drawingsRef.current.filter(x => x.id !== id), true),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [proj, api.version, w, h, tfSecs, digits, spec, levels?.lastClose])

  const local = (e) => {
    const r = svgRef.current.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  // the "+" follows the crosshair (throttled to one update per frame)
  useEffect(() => {
    if (!onCrosshair) return
    let raf = 0, pending = null
    const off = onCrosshair((info) => {
      pending = info
      if (raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        if (!pending?.point) { if (!overPlus.current) setPlusPt(null) } else setPlusPt({ x: pending.point.x, y: pending.point.y })
      })
    })
    return () => { off(); if (raf) cancelAnimationFrame(raf) }
  }, [onCrosshair])

  // ── crosshair pointer ──────────────────────────────────────────────────
  // Tracked on the whole chart box (capture phase), not on the chart's canvas: the pointer keeps being followed over
  // drawings, over empty space beyond the last candle and under the legend, so the crosshair never drops out.
  const ready = !!(w && h)
  useEffect(() => {
    const svg = svgRef.current, host = svg?.parentElement
    if (!host) return undefined
    let raf = 0, pending = null
    const put = (v) => { pending = v; if (!raf) raf = requestAnimationFrame(() => { raf = 0; setCross(pending) }) }
    const move = (e) => {
      if (e.pointerType === 'touch') { put(null); return }
      const r = svg.getBoundingClientRect()
      const x = e.clientX - r.left, y = e.clientY - r.top
      const { w: pw, h: ph } = geom.current
      const onUi = e.target?.closest?.('[data-bt-ui],[data-bt-popover],button,input,textarea,select')
      put(!onUi && x >= 0 && y >= 0 && x <= pw && y <= ph ? { x, y } : null)
    }
    const leave = () => put(null)
    host.addEventListener('pointermove', move, true)
    host.addEventListener('pointerleave', leave)
    return () => { host.removeEventListener('pointermove', move, true); host.removeEventListener('pointerleave', leave); if (raf) cancelAnimationFrame(raf) }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready])

  useEffect(() => {
    const svg = svgRef.current, host = svg?.parentElement
    if (!host) return undefined
    const marketAt = (e) => {
      const { proj: pr } = live.current
      const r = svg.getBoundingClientRect()
      return pr ? pr.toMarket({ x: e.clientX - r.left, y: e.clientY - r.top }, {}) : null
    }
    const down = (e) => {
      const L = live.current, q = quickRef.current
      if (e.button !== 0 || L.tool !== 'cursor' || L.hideAll || !L.proj) { if (q) setQuick(null); return }
      const r = svg.getBoundingClientRect()
      const x = e.clientX - r.left, y = e.clientY - r.top
      const inPane = x >= 0 && y >= 0 && x <= geom.current.w && y <= geom.current.h
      const onUi = e.target?.closest?.('[data-bt-ui],[data-bt-popover],button,input,textarea,select')
      if (q?.placing) {                                         // the second click ends the measurement
        e.preventDefault(); e.stopPropagation()
        const m = marketAt(e)
        setQuick({ a: q.a, b: m || q.b, placing: false })
        return
      }
      if (q) setQuick(null)                                     // any other click clears a finished measurement
      if (e.shiftKey && inPane && !onUi && !e.target?.closest?.('[data-draw-id]')) {
        const m = marketAt(e)
        if (!m) return
        e.preventDefault(); e.stopPropagation()               // no chart pan / deselect underneath
        setQuick({ a: m, b: m, placing: true, down: { x: e.clientX, y: e.clientY } })
      }
    }
    const move = (e) => {
      const q = quickRef.current
      if (!q?.placing) return
      const m = marketAt(e)
      if (m) setQuick({ ...q, b: m })
    }
    const up = (e) => {                                        // press-drag-release with Shift held also works
      const q = quickRef.current
      if (!q?.placing || !q.down) return
      if (Math.hypot(e.clientX - q.down.x, e.clientY - q.down.y) > 6) {
        const m = marketAt(e)
        setQuick({ a: q.a, b: m || q.b, placing: false })
      } else setQuick({ ...q, down: null })
    }
    host.addEventListener('pointerdown', down, true)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    return () => { host.removeEventListener('pointerdown', down, true); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready])

  // ── Shift pressed / released: the line being drawn re-snaps at once, without waiting for the mouse to move (as in TradingView) ──
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Shift') return
      const down = e.type === 'keydown'
      setShiftDown(down)
      const L = live.current, d = draftRef.current, p = lastLocal.current
      if (!d || !p || !L.proj || d.free || d.poly || d.points.length < 2) return
      const m = L.proj.toMarket(p, { magnet: L.magnet })
      if (!m) return
      setDraft({ ...d, points: [...d.points.slice(0, -1), L.shifted(d.type, d.points[d.points.length - 2], m, down)] })
    }
    const off = () => setShiftDown(false)
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKey)
    window.addEventListener('blur', off)
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onKey); window.removeEventListener('blur', off) }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ── Escape cancels a half-drawn shape · Enter finishes a path / polyline ─
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') { setDraft(null); setZoomBox(null); setEditing(null); setQuick(null) }
      if (e.key === 'Enter' && draftRef.current?.poly) { e.preventDefault(); finishPoly(draftRef.current) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => { setDraft(null); setZoomBox(null); setQuick(null) }, [tool])

  // ── Create ─────────────────────────────────────────────────────────────
  const finalize = useCallback((type, points, extra = {}) => {
    const d = makeDrawing(type, points, extra)
    finishedAt.current = Date.now()
    onDrawingsChange([...drawingsRef.current, d], true)
    onSelect(d.id)
    setDraft(null)
    if (type === 'text') setEditing(d.id)
    if (!stayInDrawing) onToolChange('cursor')
  }, [onDrawingsChange, onSelect, onToolChange, stayInDrawing])

  /** Path / polyline: the last point is the live cursor preview, so it is dropped when the shape is done. */
  const finishPoly = (d) => {
    const pts = d.points.slice(0, -1)
    if (pts.length < 2) { setDraft(null); return }
    finalize(d.type, pts)
  }

  /** Freehand strokes arrive as hundreds of mouse samples — keep the shape, drop the noise. */
  const simplifyStroke = (pts) => {
    const pxs = pts.map(p => proj.toPx(p)).filter(Boolean)
    if (pxs.length !== pts.length) return pts
    return simplifyPx(pxs, 1.1).map(i => pts[i])
  }

  /**
   * Hold Shift while drawing or dragging a point and the line snaps to the nearest multiple of 45° (horizontal, vertical or
   * diagonal) measured on screen — TradingView's rule for the trend line, ray, info line, extended line, arrow and fib; the
   * rectangle and ellipse become a square / circle. `anchor` is the point that stays put, `m` where the pointer is.
   */
  const shifted = (type, anchor, m, shiftKey) => {
    if (!shiftKey || !m || !anchor || !proj || !(SHIFT_LINES.has(type) || SHIFT_SQUARE.has(type))) return m
    const a = proj.toPx(anchor), p = proj.toPx(m)
    if (!a || !p) return m
    const dx = p.x - a.x, dy = p.y - a.y
    if (SHIFT_SQUARE.has(type)) {
      const sz2 = Math.max(Math.abs(dx), Math.abs(dy))
      return proj.toMarket({ x: a.x + (dx < 0 ? -sz2 : sz2), y: a.y + (dy < 0 ? -sz2 : sz2) }, { magnet: false }) || m
    }
    const k = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)), th = k * Math.PI / 4
    const len = dx * Math.cos(th) + dy * Math.sin(th)
    const q = proj.toMarket({ x: a.x + len * Math.cos(th), y: a.y + len * Math.sin(th) }, { magnet: false }) || m
    const kk = ((k % 4) + 4) % 4
    if (kk === 0) return { ...q, price: anchor.price }          // exactly level: the same price, not "almost"
    if (kk === 2) return { ...q, time: anchor.time }            // exactly vertical: the same bar
    return q
  }

  live.current.shifted = shifted

  const onCapDown = (e) => {
    if (e.button !== 0 || !proj) return
    e.preventDefault(); e.stopPropagation()
    e.currentTarget.setPointerCapture?.(e.pointerId)
    const p = local(e)

    if (tool === 'zoom') { setZoomBox({ x0: p.x, y0: p.y, x1: p.x, y1: p.y }); return }

    const m = proj.toMarket(p, { magnet })
    if (!m) return
    const spec = TOOLS[tool]
    if (!spec) return

    if (spec.points === 'free') { setDraft({ type: tool, points: [m], free: true }); return }
    if (spec.points === 'poly') {
      const d = draftRef.current
      if (!d) { setDraft({ type: tool, points: [m, m], poly: true }); return }
      const prev = proj.toPx(d.points[d.points.length - 2])
      if (prev && Math.hypot(prev.x - p.x, prev.y - p.y) < 6) { finishPoly(d); return }   // a click on the last point ends the shape
      setDraft({ ...d, points: [...d.points.slice(0, -1), m, m] })
      return
    }
    if (spec.kind === 'position') {
      finalize(tool, defaultPosition(tool, m, bars, tfSecs, screenPositionSize(m, { w, h, priceToY: proj.priceToY, yToPrice: proj.yToPrice, timeToX: proj.timeToX, snapX: proj.snapX })))
      return
    }
    if (spec.kind === 'emoji') { finalize('emoji', [m], { emoji }); return }
    if (spec.kind === 'text') { finalize('text', [m], { text: '' }); return }
    if (spec.points === 1) { finalize(tool, [m]); return }

    const d = draftRef.current
    if (!d) { setDraft({ type: tool, points: [m, m], downPx: p, moved: false }); return }
    const pts = [...d.points.slice(0, -1), shifted(tool, d.points[d.points.length - 2], m, e.shiftKey)]
    if (pts.length === spec.points) finalize(tool, pts)
    else setDraft({ ...d, points: [...pts, m], downPx: p, moved: false })
  }

  const onCapMove = (e) => {
    if (!proj) return
    const p = local(e)
    lastLocal.current = p
    setHover(p)
    if (zoomBox) { setZoomBox(z => ({ ...z, x1: p.x, y1: p.y })); return }
    const d = draftRef.current
    if (!d) return
    const m = proj.toMarket(p, { magnet })
    if (!m) return
    if (d.free) {
      const last = d.points[d.points.length - 1]
      const lp = proj.toPx(last)
      if (!lp || Math.hypot(lp.x - p.x, lp.y - p.y) > 2.5) setDraft({ ...d, points: [...d.points, proj.toMarket(p) || m] })
      return
    }
    if (d.poly) { setDraft({ ...d, points: [...d.points.slice(0, -1), m] }); return }
    const moved = d.moved || Math.hypot(d.downPx.x - p.x, d.downPx.y - p.y) > 5
    setDraft({ ...d, points: [...d.points.slice(0, -1), shifted(d.type, d.points[d.points.length - 2], m, e.shiftKey)], moved })
  }

  const onCapUp = (e) => {
    if (!proj) return
    if (zoomBox) {
      const a = proj.toMarket({ x: zoomBox.x0, y: zoomBox.y0 }), b = proj.toMarket({ x: zoomBox.x1, y: zoomBox.y1 })
      setZoomBox(null)
      if (a && b && Math.abs(zoomBox.x1 - zoomBox.x0) > 12 && Math.abs(zoomBox.y1 - zoomBox.y0) > 12) onZoom({ t0: a.time, t1: b.time, p0: a.price, p1: b.price })
      onToolChange('cursor')
      return
    }
    const d = draftRef.current
    if (!d) return
    if (d.free) { if (d.points.length > 1) finalize(d.type, simplifyStroke(d.points)); else setDraft(null); return }
    if (d.poly) return
    // press-drag-release finishes the point that was being dragged
    if (d.moved && d.points.length === 2) {
      const spec = TOOLS[d.type]
      const m = shifted(d.type, d.points[0], proj.toMarket(local(e), { magnet }), e.shiftKey)
      const pts = [d.points[0], m || d.points[1]]
      if (spec.points === 2) finalize(d.type, pts)
      else setDraft({ ...d, points: [...pts, m || d.points[1]], moved: false })
    }
  }

  // ── Select / drag ──────────────────────────────────────────────────────
  const beginDrag = (e, d, kind, idx) => {
    e.stopPropagation()
    if (eraser) { if (e.button === 0) onDrawingsChange(drawingsRef.current.filter(x => x.id !== d.id), true); return }
    // Ctrl / Cmd + click adds the drawing to the selection or takes it out again (TradingView's multi-select)
    if ((e.ctrlKey || e.metaKey) && kind === 'move' && e.button === 0 && !lockAll) { e.preventDefault(); onToggleSelect?.(d.id); return }
    // pressing a drawing that is already part of a multi-selection drags the whole group
    const inGroup = kind === 'move' && selectedIds && selectedIds.size > 1 && selectedIds.has(d.id)
    if (!inGroup) onSelect(d.id)
    if (lockAll || d.locked || e.button !== 0 || !proj) return
    e.preventDefault()
    const m0 = proj.toMarket(local(e))
    if (!m0) return
    const group = inGroup ? drawingsRef.current.filter(x => selectedIds.has(x.id) && !x.locked).map(x => ({ id: x.id, orig: x.points.map(p => ({ ...p })) })) : null
    dragRef.current = { id: d.id, kind, idx, m0, l0: proj.snapX(local(e).x)?.logical ?? null, orig: d.points.map(p => ({ ...p })), changed: false, type: d.type, group }
    latest.current = drawingsRef.current
    window.addEventListener('pointermove', onWinMove)
    window.addEventListener('pointerup', onWinUp)
  }

  const onWinMove = (e) => {
    const g = dragRef.current
    if (!g || !proj) return
    const pxp = local(e)
    const m = proj.toMarket(pxp, { magnet: magnet && g.kind === 'handle' })
    if (!m) return
    let pts
    if (g.kind === 'move') {
      // Move by whole BARS, not by seconds: weekends / market gaps and the empty future are not the same width in
      // time as on screen, so a time shift stretched and squashed the shape (and could leave an edge between bars).
      const l = proj.snapX(pxp.x)?.logical
      const dBars = l != null && g.l0 != null ? l - g.l0 : null
      const shiftAll = (orig) => (dBars == null
        ? movePoints(orig, m.time - g.m0.time, m.price - g.m0.price)
        : orig.map(p => ({ time: proj.shiftTime(p.time, dBars) ?? p.time + (m.time - g.m0.time), price: p.price + (m.price - g.m0.price) })))
      if (g.group) {                                         // several selected drawings move together
        const moved = new Map(g.group.map(x => [x.id, shiftAll(x.orig)]))
        g.changed = true
        latest.current = drawingsRef.current.map(d => (moved.has(d.id) ? { ...d, points: moved.get(d.id) } : d))
        onDrawingsChange(latest.current, false)
        return
      }
      pts = shiftAll(g.orig)
    } else if (g.type === 'circle') {
      const c = proj.toPx(g.orig[0]), r = c ? Math.hypot(pxp.x - c.x, pxp.y - c.y) : 0
      const edge = c && proj.toMarket({ x: c.x + r, y: c.y })
      pts = [g.orig[0], edge || g.orig[1]]
    } else {
      // Shift on an end point of a two-point shape keeps the 45° rule against the OTHER end
      const other = g.kind === 'handle' && g.orig.length === 2 && (g.idx === 0 || g.idx === 1) ? g.orig[1 - g.idx] : null
      pts = applyHandle({ type: g.type, points: g.orig }, g.idx, other ? shifted(g.type, other, m, e.shiftKey) : m, tfSecs)
    }
    g.changed = true
    latest.current = drawingsRef.current.map(d => (d.id === g.id ? { ...d, points: pts } : d))
    onDrawingsChange(latest.current, false)
  }

  const onWinUp = () => {
    window.removeEventListener('pointermove', onWinMove)
    window.removeEventListener('pointerup', onWinUp)
    const g = dragRef.current
    dragRef.current = null
    if (g?.changed) onDrawingsChange(latest.current, true)
  }
  useEffect(() => () => { window.removeEventListener('pointermove', onWinMove); window.removeEventListener('pointerup', onWinUp) }, [])  // eslint-disable-line

    // ── Trade-line drag (SL / TP / pending price) ──────────────────────────
  const beginTradeDrag = (e, id, key, source) => {
    e.stopPropagation(); e.preventDefault()
    if (!proj) return
    const move = (ev) => {
      const price = proj.yToPrice(local(ev).y)
      if (price != null) setTradeDrag({ id, key, price: Number(fmtP(price, digits)) })
    }
    const up = (ev) => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up)
      const price = proj.yToPrice(local(ev).y)
      setTradeDrag(null)
      if (price == null) return
      const v = Number(fmtP(price, digits))
      if (source === 'ticket') onTicketChange({ [key]: v })
      else if (source === 'order') trading.onModifyOrder(id, { [key]: v })
      else trading.onModifyPosition(id, { [key]: v })
    }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up)
  }

  const yOf = (price) => proj?.priceToY(price)

  // ── Render pieces ──────────────────────────────────────────────────────
  const rendered = useMemo(() => {
    if (hideAll || !proj) return []
    return drawings
      .filter(d => d.type !== 'alert' && d.visible !== false && visibleOnTf(d, tfKey))
      .map(d => ({ d, r: renderDrawing(d, { ...ctxBase, selected: selectedIds ? selectedIds.has(d.id) : d.id === selectedId, hovered: d.id === hoverId }) }))
      .filter(x => x.r)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawings, ctxBase, hideAll, tfKey, proj, selectedId, selectedIds, hoverId])

  const draftRender = useMemo(() => {
    if (!draft || draft.free) return null
    return renderDrawing(makeDrawing(draft.type, draft.points, { id: 'draft' }), { ...ctxBase, selected: true })
  }, [draft, ctxBase])

  const quickRender = quick && proj ? renderDrawing(makeDrawing('measure', [quick.a, quick.b], { id: 'quick' }), { ...ctxBase, selected: true }) : null
  const brushDraft = draft?.free ? renderDrawing(makeDrawing(draft.type, draft.points, { id: 'draft' }), { ...ctxBase, selected: false }) : null
  const selected = rendered.find(x => x.d.id === selectedId)
  // Visual order: drawings behind the candles are painted in a layer under the chart canvas. The overlay on top keeps an
  // invisible copy of each so it can still be hovered, dragged and right-clicked, and draws its labels and handles.
  const behind = rendered.filter(x => !isAbove(x.d))
  const stacked = [...behind, ...rendered.filter(x => isAbove(x.d))]
  const fade = (d) => (eraser && hoverId === d.id ? 0.35 : 1)
  const multi = !!selectedIds && selectedIds.size > 1
  const interactive = (!drawingTool && !lockAll) || eraser

  // EVERY drawing shows its (faint) anchor handles while the pointer is on it, as TradingView does — not just long / short
  const hoverPos = !draftRender && interactive && !eraser && hoverId && hoverId !== selectedId
    ? rendered.find(x => x.d.id === hoverId && !x.d.locked && x.r.handles?.length) : null
  // handles: the draft shows only the points already placed; a selected drawing shows all of them
  const handleSet = draftRender
    ? draftRender.handles.filter(hd => typeof hd.idx === 'number' && hd.idx < draft.points.length - 1)
    : selected && interactive && !eraser && !multi && !selected.d.locked ? selected.r.handles
    : hoverPos ? hoverPos.r.handles : []
  const handleOwner = draftRender ? null : (selected && interactive && !eraser && !multi && !selected.d.locked ? selected.d : hoverPos?.d)

  // axis highlight (selected / being drawn) + always-on price tags
  // the axes light up for the selected drawing — and for a long / short position while the pointer is on it (blue price and time
  // bands plus the entry / target / stop price tags)
  const hi = draftRender || quickRender || (selected && !multi && !hideAll ? selected.r : null)
    || (!hideAll && hoverPos && (hoverPos.d.type === 'long' || hoverPos.d.type === 'short') ? hoverPos.r : null)
  const sz = api.size || { w: 0, h: 0 }
  const axis = (() => {
    const priceW = Math.max(0, sz.w - w - paneX)
    let timeH = Math.max(0, sz.h - h)
    try {
      const tbl = svgRef.current?.parentElement?.querySelector('table')
      const rh = tbl?.rows?.[tbl.rows.length - 1]?.getBoundingClientRect().height
      if (rh > 12 && rh < 70) timeH = rh
    } catch { /* keep the size-based estimate */ }
    return { priceW, timeH, timeY: sz.h - timeH }
  })()
  const yClamp = (y) => Math.min(Math.max(y, 0), h)

    // trade lines -----------------------------------------------------------
  const align = 'right'

  const positionLines = (trading?.positions || []).map((pos) => {
    const yE = yOf(pos.entry); if (yE == null) return null
    const col = pos.side === 'buy' ? BUY : SELL
    const x0 = 0
    const dragSl = tradeDrag?.id === pos.id && tradeDrag.key === 'sl' ? tradeDrag.price : pos.sl
    const dragTp = tradeDrag?.id === pos.id && tradeDrag.key === 'tp' ? tradeDrag.price : pos.tp
    const ySl = dragSl != null ? yOf(dragSl) : null, yTp = dragTp != null ? yOf(dragTp) : null
    const pnl = trading.pnlOf(pos)
    const label = `${pos.side === 'buy' ? 'Buy' : 'Sell'} ${pos.lots}`, pnlTxt = fmtUsd(pnl, { sign: true })
    const box = chipBox([label, pnlTxt], true, align, w)
    const bracket = (price) => `  ${fmtUsd(trading.projectPnl(pos, price), { sign: true })}`
    const reverseLabel = 'Reverse'
    return (
      <g key={pos.id} className="bt-trade">
        <line x1={x0} y1={yE} x2={w} y2={yE} stroke={col} strokeWidth={1} strokeDasharray="5 4" opacity={0.85} style={{ pointerEvents: 'none' }} />
        {ySl != null && <>
          <line x1={x0} y1={ySl} x2={w} y2={ySl} stroke={SL_COLOR} strokeWidth={1} strokeDasharray="3 4" style={{ pointerEvents: 'none' }} />
          <line x1={x0} y1={ySl} x2={w} y2={ySl} stroke="transparent" strokeWidth={10} style={{ pointerEvents: 'stroke', cursor: 'ns-resize' }} onPointerDown={(e) => beginTradeDrag(e, pos.id, 'sl', 'pos')} />
          <TradeChip paneW={w} align={align} y={ySl} color={SL_COLOR} label="SL" value={`${fmtP(dragSl, digits)}${bracket(dragSl)}`}
                     onDragStart={(e) => beginTradeDrag(e, pos.id, 'sl', 'pos')} onClose={() => trading.onModifyPosition(pos.id, { sl: null })} title="Drag to move the stop loss · ✕ to remove it" />
        </>}
        {yTp != null && <>
          <line x1={x0} y1={yTp} x2={w} y2={yTp} stroke={TP_COLOR} strokeWidth={1} strokeDasharray="3 4" style={{ pointerEvents: 'none' }} />
          <line x1={x0} y1={yTp} x2={w} y2={yTp} stroke="transparent" strokeWidth={10} style={{ pointerEvents: 'stroke', cursor: 'ns-resize' }} onPointerDown={(e) => beginTradeDrag(e, pos.id, 'tp', 'pos')} />
          <TradeChip paneW={w} align={align} y={yTp} color={TP_COLOR} label="TP" value={`${fmtP(dragTp, digits)}${bracket(dragTp)}`}
                     onDragStart={(e) => beginTradeDrag(e, pos.id, 'tp', 'pos')} onClose={() => trading.onModifyPosition(pos.id, { tp: null })} title="Drag to move the take profit · ✕ to remove it" />
        </>}
        <TradeChip paneW={w} align={align} y={yE} color={col} label={label} value={pnlTxt} cursor="default" onClose={() => trading.onClosePosition(pos.id)} title="Close this position · ✕" />
        {(() => {
          let cursorX = box.x
          const out = []
          { cursorX -= btnW(reverseLabel) + 6; out.push(<MiniBtn key="rev" x={cursorX} y={yE} label={reverseLabel} color="#F59E0B" title="Close this position and open the opposite one" onClick={() => trading.onReverse(pos.id)} />) }
          if (pos.sl == null) { cursorX -= btnW('+SL') + 6; out.push(<MiniBtn key="sl" x={cursorX} y={yE} label="+SL" color={SL_COLOR} onClick={() => trading.onQuickLevel(pos.id, 'sl')} />) }
          if (pos.tp == null) { cursorX -= btnW('+TP') + 6; out.push(<MiniBtn key="tp" x={cursorX} y={yE} label="+TP" color={TP_COLOR} onClick={() => trading.onQuickLevel(pos.id, 'tp')} />) }
          return out
        })()}
      </g>
    )
  })

  const orderLines = (trading?.orders || []).map((o) => {
    const price = tradeDrag?.id === o.id && tradeDrag.key === 'price' ? tradeDrag.price : o.price
    const y = yOf(price); if (y == null) return null
    const col = o.side === 'buy' ? BUY : SELL
    const x0 = 0
    return (
      <g key={o.id} className="bt-trade">
        <line x1={x0} y1={y} x2={w} y2={y} stroke={col} strokeWidth={1} strokeDasharray="2 5" style={{ pointerEvents: 'none' }} />
        <line x1={x0} y1={y} x2={w} y2={y} stroke="transparent" strokeWidth={10} style={{ pointerEvents: 'stroke', cursor: 'ns-resize' }} onPointerDown={(e) => beginTradeDrag(e, o.id, 'price', 'order')} />
        <TradeChip paneW={w} align={align} y={y} color={col} label={`${o.side === 'buy' ? 'Buy' : 'Sell'} ${o.type} ${o.lots}`} value={fmtP(price, digits)}
                   onDragStart={(e) => beginTradeDrag(e, o.id, 'price', 'order')} onClose={() => trading.onCancelOrder(o.id)} title="Drag to move · ✕ to cancel" />
        {o.sl != null && yOf(o.sl) != null && <line x1={x0} y1={yOf(o.sl)} x2={w} y2={yOf(o.sl)} stroke={SL_COLOR} strokeWidth={1} strokeDasharray="2 6" opacity={0.6} style={{ pointerEvents: 'none' }} />}
        {o.tp != null && yOf(o.tp) != null && <line x1={x0} y1={yOf(o.tp)} x2={w} y2={yOf(o.tp)} stroke={TP_COLOR} strokeWidth={1} strokeDasharray="2 6" opacity={0.6} style={{ pointerEvents: 'none' }} />}
      </g>
    )
  })

  const ticketLines = ticket && (() => {
    // A pending order (limit / stop) is placed at `ticket.price`, not at the current quote — that line is draggable too.
    const pending = ticket.orderType && ticket.orderType !== 'market'
    const entry = pending
      ? (tradeDrag?.id === 'ticket' && tradeDrag.key === 'price' ? tradeDrag.price : ticket.price)
      : ticket.entry
    if (entry == null || !Number.isFinite(entry)) return null
    const yE = yOf(entry); if (yE == null) return null
    const tk = { ...ticket, entry }                                    // P&L of SL / TP is measured from where the order fills
    const lines = ['sl', 'tp'].map((key) => {
      const price = tradeDrag?.id === 'ticket' && tradeDrag.key === key ? tradeDrag.price : ticket[key]
      if (price == null || !Number.isFinite(price)) return null
      const y = yOf(price); if (y == null) return null
      const col = key === 'sl' ? SL_COLOR : TP_COLOR
      const pnl = trading.projectTicketPnl(tk, price)
      return (
        <g key={key}>
          <line x1={0} y1={y} x2={w} y2={y} stroke={col} strokeWidth={1.2} strokeDasharray="6 4" style={{ pointerEvents: 'none' }} />
          <line x1={0} y1={y} x2={w} y2={y} stroke="transparent" strokeWidth={10} style={{ pointerEvents: 'stroke', cursor: 'ns-resize' }} onPointerDown={(e) => beginTradeDrag(e, 'ticket', key, 'ticket')} />
          <TradeChip paneW={w} align={align} y={y} color={col} label={key.toUpperCase()} value={`${fmtP(price, digits)}  ${fmtUsd(pnl, { sign: true })}`}
                     onDragStart={(e) => beginTradeDrag(e, 'ticket', key, 'ticket')} onClose={onTicketChange ? () => onTicketChange({ [key]: null }) : undefined} title="Drag to adjust · ✕ to remove it" />
        </g>
      )
    })
    const side = ticket.side === 'buy' ? 'Buy' : 'Sell'
    const entryCol = ticket.side === 'buy' ? BUY : SELL
    return (
      <g>
        <line x1={0} y1={yE} x2={w} y2={yE} stroke={entryCol} strokeWidth={pending ? 1.2 : 1} strokeDasharray={pending ? '6 4' : '1 4'} style={{ pointerEvents: 'none' }} />
        {pending && <line x1={0} y1={yE} x2={w} y2={yE} stroke="transparent" strokeWidth={10} style={{ pointerEvents: 'stroke', cursor: 'ns-resize' }} onPointerDown={(e) => beginTradeDrag(e, 'ticket', 'price', 'ticket')} />}
        <TradeChip paneW={w} align={align} y={yE} color={entryCol} cursor={pending ? 'ns-resize' : 'default'}
                   label={`${side}${pending ? ` ${ticket.orderType}` : ''} ${ticket.lots || '—'}`} value={fmtP(entry, digits)}
                   onDragStart={pending ? (e) => beginTradeDrag(e, 'ticket', 'price', 'ticket') : undefined} title={pending ? 'Drag to move the entry price' : undefined} />
        {lines}
      </g>
    )
  })()

  // chart lines from the Scales settings ------------------------------------
  const SCS = cs.scales
  const hlLines = (() => {
    if (!proj || SCS.highLow === 'hidden') return null
    const t0 = proj.xToTime(0), t1 = proj.xToTime(w)
    const vis = t0 == null || t1 == null ? [] : api.getBars().filter(b => b.time >= t0 - tfSecs && b.time <= t1)
    if (!vis.length) return null
    const lastY = levels?.lastClose != null ? yOf(levels.lastClose) : null
    const out = []
    const line = (key, price, text) => {
      const y = yOf(price)
      if (y == null || y < -2 || y > h + 2) return
      // "No overlapping labels": a tag that would sit on the last-price / countdown tags is left off (the line stays)
      const clash = SCS.noOverlap && lastY != null && y > lastY - 12 && y < lastY + 28
      out.push(
        <g key={key} style={{ pointerEvents: 'none' }}>
          <line x1={0} y1={y} x2={w} y2={y} stroke={SCS.highLowColor} strokeWidth={1} strokeDasharray="6 4" opacity={0.9} />
          {SCS.highLow === 'line-label' && !clash && <LevelTag paneW={w} y={y} text={text} color={SCS.highLowColor} />}
        </g>,
      )
    }
    const hi = Math.max(...vis.map(b => b.high)), lo = Math.min(...vis.map(b => b.low))
    line('hi', hi, `H ${fmtP(hi, digits)}`)
    line('lo', lo, `L ${fmtP(lo, digits)}`)
    return out
  })()

  const countdown = (() => {
    if (!SCS.countdown || !proj || levels?.lastClose == null || levels.countdownSecs == null) return null
    const y = yOf(levels.lastClose); if (y == null || y < 0 || y > h) return null
    const s = Math.max(0, Math.floor(levels.countdownSecs))
    const text = s >= 86400 ? `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h` : s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
    return <LevelTag paneW={w} y={y + 15} text={text} color="rgba(55,60,72,0.95)" />
  })()

  // session breaks (start of each day) + the locked vertical cursor line ---------------------------
  const separators = (() => {
    if (!cs.events.sessionBreaks || !proj || tfSecs >= 86400) return null
    const bars = api.getBars()
    const out = []
    let lastKey = null
    for (let i = 0; i < bars.length; i++) {
      const k = tzFmt.dayKey(bars[i].time)
      if (lastKey != null && k !== lastKey) {
        const x = proj.timeToX(bars[i].time)
        if (x != null && x >= 0 && x <= w) out.push(<line key={bars[i].time} x1={x} y1={0} x2={x} y2={h} stroke={cs.events.color} strokeWidth={1} strokeDasharray={cs.events.style === 'dashed' ? '6 4' : cs.events.style === 'dotted' ? '2 3' : undefined} style={{ pointerEvents: 'none' }} />)
      }
      lastKey = k
    }
    return out
  })()
  const lockedX = lockedTime != null && proj ? proj.timeToX(lockedTime) : null

  // the "+" that follows the cursor on the price scale -------------------------
  const plus = SCS.plusButton && plusPt && !drawingTool && proj && plusPt.y >= 0 && plusPt.y <= h ? (() => {
    const price = proj.yToPrice(plusPt.y)
    if (price == null) return null
    return (
      <g style={{ pointerEvents: 'all', cursor: 'pointer' }} onPointerEnter={() => { overPlus.current = true }} onPointerLeave={() => { overPlus.current = false; setPlusPt(null) }}
         onPointerDown={(e) => { e.stopPropagation(); e.preventDefault(); onPlus(e.clientX, e.clientY, price) }}>
        <title>Add order at {fmtP(price, digits)}</title>
        <rect x={w - 30} y={plusPt.y - 11} width={22} height={22} rx={5} fill="rgba(23,21,29,0.95)" stroke="rgba(255,255,255,0.25)" />
        <path d={`M${w - 19},${plusPt.y - 5} v10 M${w - 24},${plusPt.y} h10`} stroke="#E5E7EB" strokeWidth={1.8} strokeLinecap="round" />
      </g>
    )
  })() : null


  // crosshair ---------------------------------------------------------------
  // TradingView's: a 1px dashed line pair (5 on / 6 off) that is always there while the pointer is over the chart. The
  // vertical line sits on the centre of the bar under the pointer (also in the empty space after the last candle),
  // the horizontal one follows the pointer — or snaps to the candle's O / H / L / C while a drawing tool and magnet are on.
  const bgLum = (() => { const c = parseColor(chartBg); return c ? (0.299 * c.r + 0.587 * c.g + 0.114 * c.b) / 255 : 0 })()
  const crossColor = cs.canvas.crosshair.color || (bgLum > 0.6 ? '#4A4A4A' : '#9598A1')
  const crossDash = { solid: undefined, dashed: '5 6', dotted: '1 3' }[cs.canvas.crosshair.style] ?? '5 6'
  const crossInfo = (() => {
    if (!cross || !proj || zoomBox) return null
    const snap = proj.snapX(cross.x)
    if (selecting) {                                                   // replay "select bar": only the vertical cut line
      const x = snap ? proj.timeToX(snap.time) : cross.x
      return x == null ? null : { mode: 'cut', x, y: cross.y, time: snap?.time ?? null }
    }
    // while a Shift-constrained line is being drawn the crosshair sits on the line's (snapped) end, not on the raw mouse
    if (shiftDown && draft && !draft.free && !draft.poly && draft.points.length >= 2 && (SHIFT_LINES.has(draft.type) || SHIFT_SQUARE.has(draft.type))) {
      const q = draft.points[draft.points.length - 1], qx = proj.timeToX(q.time), qy = yOf(q.price)
      if (qx != null && qy != null) return { mode: 'cross', x: qx, y: qy, time: q.time, price: q.price }
    }
    let x = null, y = null, time = null, price = null
    if (drawingTool) {
      const m = proj.toMarket(cross, { magnet })
      if (m) { time = m.time; price = m.price; x = proj.timeToX(m.time); y = yOf(m.price) }
    }
    if (x == null || y == null) {
      time = snap?.time ?? proj.xToTime(cross.x)
      x = snap ? proj.timeToX(snap.time) : cross.x
      y = cross.y
      price = proj.yToPrice(y)
    }
    return x == null || y == null ? null : { mode: 'cross', x, y, time, price }
  })()
  const crosshair = crossInfo && (() => {
    const cx = Math.round(crossInfo.x) + 0.5, cy = Math.round(crossInfo.y) + 0.5
    if (crossInfo.mode === 'cut') {
      return (
        <g style={{ pointerEvents: 'none' }}>
          <rect x={cx} y={0} width={Math.max(0, w - cx)} height={h} fill="rgba(0,0,0,0.28)" />
          <line x1={cx} y1={0} x2={cx} y2={h} stroke={CUT} strokeWidth={1.5} />
          <g transform={`translate(${cx + 14},${Math.min(Math.max(crossInfo.y, 16), h - 16)})`}>
            <rect x={-1} y={-12} width={86} height={24} rx={4} fill={CUT} />
            <Scissors x={5} y={-7} size={14} color="#fff" strokeWidth={2} />
            <text x={24} y={0} dominantBaseline="central" fontSize={11.5} fontWeight={600} fill="#fff" fontFamily={AXIS_FONT}>Select bar</text>
          </g>
        </g>
      )
    }
    return (
      <g style={{ pointerEvents: 'none' }} shapeRendering="crispEdges">
        <line x1={0} y1={cy} x2={w} y2={cy} stroke={crossColor} strokeWidth={1} strokeDasharray={crossDash} />
        <line x1={cx} y1={0} x2={cx} y2={h} stroke={crossColor} strokeWidth={1} strokeDasharray={crossDash} />
      </g>
    )
  })()

  const editingDrawing = editing && drawings.find(d => d.id === editing)
  const editPx = editingDrawing && proj?.toPx(editingDrawing.points[0])

  if (!w || !h) return null

  return (
    <>
      {api.backLayer && createPortal(
        <svg width={w} height={h} style={{ position: 'absolute', top: 0, left: paneX, pointerEvents: 'none', overflow: 'hidden' }}>
          {behind.map(({ d, r }) => <g key={d.id} opacity={fade(d)}>{r.el}</g>)}
          {draftRender?.el}
          {brushDraft?.el}
        </svg>,
        api.backLayer,
      )}
      <svg ref={svgRef} className="bt-overlay absolute top-0 z-10" width={w} height={h}
           style={{ left: paneX, pointerEvents: 'none', overflow: 'hidden', cursor: drawingTool ? 'crosshair' : undefined }}>
        {/* drawings */}
        {stacked.map(({ d, r }) => (
          <g key={d.id} data-draw-id={d.id} style={{ pointerEvents: interactive ? 'auto' : 'none', cursor: eraser ? 'pointer' : d.locked ? 'default' : 'pointer' }}
             onPointerDown={(e) => beginDrag(e, d, 'move')}
             onPointerEnter={() => setHoverId(d.id)} onPointerLeave={() => setHoverId(id => (id === d.id ? null : id))}
             onDoubleClick={() => {
               if (Date.now() - finishedAt.current < 500 || eraser) return
               if (d.type === 'text') setEditing(d.id)
               else window.dispatchEvent(new CustomEvent(OPEN_SETTINGS, { detail: { id: d.id } }))
             }}>
            <g opacity={isAbove(d) ? fade(d) : 0}>{r.el}</g>
            {r.top}
          </g>
        ))}

        {/* labels of the shape being drawn (the shape itself is in the layer under the candles) */}
        {draftRender?.top && <g style={{ pointerEvents: 'none' }}>{draftRender.top}</g>}
        {quickRender && <g style={{ pointerEvents: 'none' }}>{quickRender.el}{quickRender.top}</g>}

        {/* trading */}
        {separators}
        {hlLines}
        {lockedX != null && <g style={{ pointerEvents: 'none' }}><line x1={lockedX} y1={0} x2={lockedX} y2={h} stroke="#8B5CF6" strokeWidth={1} strokeDasharray="4 3" /></g>}
        {positionLines}
        {orderLines}
        {ticketLines}
        {countdown}
        {plus}

        {crosshair}

        {/* handles — hollow, filled with the chart background, blue rim (TradingView) */}
        {handleSet.map((hd) => (
          <Handle key={String(hd.idx)} h={hd} bg={chartBg} faint={!!hoverPos && !draftRender && !(selected && handleOwner === selected.d)}
                  onEnter={handleOwner ? () => setHoverId(handleOwner.id) : undefined}
                  onLeave={handleOwner ? () => setHoverId(id => (id === handleOwner.id ? null : id)) : undefined}
                  onDown={handleOwner ? (e) => beginDrag(e, handleOwner, 'handle', hd.idx) : undefined} />
        ))}

        {/* several drawings selected: show every one's anchor points (display only) */}
        {multi && interactive && !eraser && (
          <g style={{ pointerEvents: 'none' }}>
            {rendered.filter(x => selectedIds.has(x.d.id)).flatMap(x => (x.r.handles || []).map(hd => <Handle key={`${x.d.id}-${String(hd.idx)}`} h={hd} bg={chartBg} />))}
          </g>
        )}

        {zoomBox && (
          <rect x={Math.min(zoomBox.x0, zoomBox.x1)} y={Math.min(zoomBox.y0, zoomBox.y1)}
                width={Math.abs(zoomBox.x1 - zoomBox.x0)} height={Math.abs(zoomBox.y1 - zoomBox.y0)}
                fill="rgba(41,98,255,0.28)" stroke="rgba(41,98,255,0.9)" strokeWidth={1} style={{ pointerEvents: 'none' }} />
        )}

        {/* inline text editor */}
        {editingDrawing && editPx && (
          <foreignObject x={editPx.x - 2} y={editPx.y - 17} width={240} height={34}>
            <input autoFocus defaultValue={editingDrawing.text || ''} placeholder="Add text"
                   style={{ pointerEvents: 'auto', width: '100%', height: 32, background: chartBg, color: editingDrawing.style?.textColor || '#fff', border: '1px solid #2962FF', borderRadius: 4, padding: '0 8px', fontSize: editingDrawing.style?.fontSize || 14, outline: 'none', fontFamily: AXIS_FONT }}
                   onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.currentTarget.value = editingDrawing.text || ''; e.currentTarget.blur() } e.stopPropagation() }}
                   onBlur={(e) => {
                     const text = e.currentTarget.value.trim()
                     const next = text
                       ? drawingsRef.current.map(d => (d.id === editing ? { ...d, text } : d))
                       : drawingsRef.current.filter(d => d.id !== editing)
                     setEditing(null)
                     onDrawingsChange(next, true)
                   }} />
          </foreignObject>
        )}

        {/* capture layer while a tool is active */}
        {drawingTool && (
          <rect x={0} y={0} width={w} height={h} fill="transparent" style={{ pointerEvents: 'all', touchAction: 'none' }}
                onPointerDown={onCapDown} onPointerMove={onCapMove} onPointerUp={onCapUp}
                onPointerLeave={() => setHover(null)} />
        )}
      </svg>

      {/* price / time scale tags: they sit on the chart's own axes, so they get their own layer */}
      {sz.w > 0 && (
        <svg className="absolute top-0 z-10" width={sz.w - paneX} height={sz.h} style={{ left: paneX, pointerEvents: 'none', overflow: 'visible' }}>
          {!hideAll && rendered.flatMap(({ d, r }) => (r.chips || []).map((c, i) => {
            const y = proj?.priceToY(c.price)
            return y != null && y >= 0 && y <= h ? <PriceTag key={`${d.id}-${i}`} x={w} w={axis.priceW} y={y} text={Number(c.price).toFixed(digits)} bg={c.color} /> : null
          }))}
          {hi?.range && proj && (() => {
            const { pMin, pMax, tMin, tMax } = hi.range
            const out = []
            if (pMin != null) {
              const y1 = proj.priceToY(pMax), y2 = proj.priceToY(pMin)
              if (y1 != null && y2 != null) {
                out.push(<rect key="pb" x={w} y={Math.min(y1, y2)} width={axis.priceW} height={Math.max(1, Math.abs(y2 - y1))} fill="rgba(41,98,255,0.28)" style={{ pointerEvents: 'none' }} />)
                if (!hi.chips) for (const [k, p, y] of [['pa', pMax, y1], ['pz', pMin, y2]]) { if (y >= 0 && y <= h && (k === 'pa' || pMin !== pMax)) out.push(<PriceTag key={k} x={w} w={axis.priceW} y={y} text={Number(p).toFixed(digits)} bg="#2962FF" />) }
              }
            }
            if (tMin != null && axis.timeH > 0) {
              const x1 = proj.timeToX(tMin), x2 = proj.timeToX(tMax)
              if (x1 != null && x2 != null) {
                out.push(<rect key="tb" x={Math.min(x1, x2)} y={axis.timeY} width={Math.max(1, Math.abs(x2 - x1))} height={axis.timeH} fill="rgba(41,98,255,0.28)" style={{ pointerEvents: 'none' }} />)
                out.push(<TimeTag key="t1" x={x1} y={axis.timeY} h={axis.timeH} paneW={w} text={tzFmt.crosshair(tMin, tfSecs)} bg="#2962FF" />)
                if (tMax !== tMin) out.push(<TimeTag key="t2" x={x2} y={axis.timeY} h={axis.timeH} paneW={w} text={tzFmt.crosshair(tMax, tfSecs)} bg="#2962FF" />)
              }
            }
            return out
          })()}
          {crossInfo && (<>
            {crossInfo.mode === 'cross' && crossInfo.price != null && <PriceTag x={w} w={axis.priceW} y={yClamp(crossInfo.y)} text={Number(crossInfo.price).toFixed(digits)} bg={th.crossLabel} />}
            {axis.timeH > 0 && crossInfo.time != null && <TimeTag x={crossInfo.x} y={axis.timeY} h={axis.timeH} paneW={w} text={tzFmt.crosshair(crossInfo.time, tfSecs)} bg={crossInfo.mode === 'cut' ? CUT : th.crossLabel} />}
          </>)}
        </svg>
      )}
    </>
  )
}