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
export default function AnimatedNumber({
  value, format = String, className, style,
  duration = 1200, tickDuration = 550, animateOnMount = true,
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
    <span className={className} style={{ fontVariantNumeric: 'tabular-nums', ...style }}>
      {format(display)}
    </span>
  )
}