import { useEffect, useRef, useState } from 'react'

// ─── AnimatedNumber ──────────────────────────────────────────────────────────
// The dashboard's headline-number animation, matched to the reference video:
//   • on first paint the number counts UP from 0 to its real value (ease-out)
//   • afterwards, every live change (open P&L ticking) glides from the value
//     currently on screen to the new one instead of snapping.
//
// `value`          — raw number driving the display
// `format`         — (number) => string (e.g. formatPnl)
// `animateOnMount` — false = start at `value` (no count-up); still tweens updates
// `duration`       — mount count-up length (ms)
// `tickDuration`   — length of each live-update glide (ms)
//
// Honors prefers-reduced-motion (snaps straight to the value).
//
// Poppins has no equal-width digits (`tabular-nums` does nothing with it), so a
// ticking number would change width on every frame and shake everything beside
// it. Each digit therefore sits in its own fixed-width cell.
//
// `glyphStyle` is applied to every character — use it for gradient text, which
// has to be clipped on the element that holds the glyph.
const DIGIT_CELL = { width: '0.66em', textAlign: 'center' }   // the widest Poppins digit ("4")
export default function AnimatedNumber({
  value, format = String, className, style,
  duration = 1200, tickDuration = 550, animateOnMount = true, glyphStyle,
}) {
  const target = Number(value) || 0
  const [display, setDisplay] = useState(animateOnMount ? 0 : target)
  const shownRef = useRef(animateOnMount ? 0 : target)   // what is on screen right now
  const rafRef = useRef(0)
  const mountDoneRef = useRef(!animateOnMount)           // flips true once the first count-up finishes

  useEffect(() => {
    const from = shownRef.current
    if (from === target) return

    const reduce = typeof window !== 'undefined'
      && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduce) { shownRef.current = target; setDisplay(target); mountDoneRef.current = true; return }

    const dur = mountDoneRef.current ? tickDuration : duration
    const start = performance.now()
    const step = now => {
      const p = Math.min(1, (now - start) / dur)
      const eased = 1 - Math.pow(1 - p, 3)               // easeOutCubic
      const v = from + (target - from) * eased
      shownRef.current = v
      setDisplay(v)
      if (p < 1) rafRef.current = requestAnimationFrame(step)
      else mountDoneRef.current = true
    }
    rafRef.current = requestAnimationFrame(step)
    return () => cancelAnimationFrame(rafRef.current)
  }, [target]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <span className={className} style={{ whiteSpace: 'nowrap', ...style }}>
      {/* screen readers get the settled value once, not a stream of single characters */}
      <span className="sr-only">{format(target)}</span>
      <span aria-hidden="true">
        {Array.from(String(format(display))).map((ch, i) => (
          <span key={i} style={{ display: 'inline-block', whiteSpace: 'pre', ...(ch >= '0' && ch <= '9' ? DIGIT_CELL : null), ...glyphStyle }}>
            {ch}
          </span>
        ))}
      </span>
    </span>
  )
}