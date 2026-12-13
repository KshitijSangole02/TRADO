import { useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { Check, AlertTriangle, Info, X, Loader2 } from 'lucide-react'

const SEVERITY_STYLE = {
  critical: { icon: AlertTriangle, color: 'var(--negative-red)',        bg: 'rgba(244,63,94,0.14)' },
  warning:  { icon: AlertTriangle, color: 'var(--warning-orange)',      bg: 'rgba(245,158,11,0.14)' },
  info:     { icon: Info,          color: 'var(--accent-purple-light)', bg: 'rgba(139,92,246,0.14)' },
  success:  { icon: Check,         color: 'var(--positive-green)',      bg: 'rgba(34,197,94,0.14)' },
}

// Compact rounded card: small icon-in-a-circle, semibold title + muted subtitle
// (vertically centred, so one-line toasts don't leave an empty gap), a slim
// progress bar that depletes over `duration` and pauses on hover, and a close
// button that only appears on hover. react-hot-toast handles the slide-in/out + stacking (via
// `toast.custom`); this component owns everything inside one toast.
//
// This is the ONE toast design used everywhere in the app — generic
// success/error/loading toasts (via DefaultToast.jsx, wired in globally
// through <Toaster>) and the AI Alert notification (via showAlertToast.jsx)
// both render through this same component, just with different props.
export default function NotificationToast({ t, title, message, severity = 'info', duration = 6000, loading = false }) {
  const [hovered, setHovered] = useState(false)
  const elapsedRef = useRef(0)
  const style = loading
    ? { icon: Loader2, color: 'var(--accent-purple-light)', bg: 'rgba(139,92,246,0.14)' }
    : (SEVERITY_STYLE[severity] || SEVERITY_STYLE.info)
  const Icon = style.icon

  // Owns its own dismiss timer (rather than react-hot-toast's built-in
  // `duration`) so hovering can genuinely pause it — tracked via elapsed
  // time so resuming after a hover picks up where it left off instead of
  // restarting the full duration. Loading toasts skip this entirely — they
  // represent an in-flight operation and stay until whatever's tracking it
  // replaces or dismisses the toast explicitly.
  useEffect(() => {
    if (loading || hovered) return
    const start = Date.now()
    const remaining = Math.max(duration - elapsedRef.current, 0)
    const timer = setTimeout(() => toast.dismiss(t.id), remaining)
    return () => {
      clearTimeout(timer)
      elapsedRef.current += Date.now() - start
    }
  }, [loading, hovered, duration, t.id])

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="relative overflow-hidden"
      style={{
        background: 'var(--bg-card)',
        border: '1px solid var(--border-subtle)',
        borderRadius: 14,
        width: 'max-content',
        minWidth: 280,
        maxWidth: 'min(380px, 90vw)',
        boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
        opacity: t.visible ? 1 : 0,
        transform: t.visible ? 'translateY(0)' : 'translateY(-12px)',
        transition: 'opacity 220ms ease, transform 220ms ease',
      }}>
      <div className="flex items-center gap-3 pl-3.5 pr-10 pt-3 pb-3.5">
        <div className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: style.bg }}>
          <Icon size={15} strokeWidth={2.5} style={{ color: style.color }} className={loading ? 'animate-spin' : undefined} />
        </div>
        <div className="min-w-0">
          <p className="text-[13.5px] font-semibold leading-snug" style={{ color: 'var(--text-primary)' }}>{title}</p>
          {message && <p className="text-xs mt-0.5 leading-snug" style={{ color: 'var(--text-muted)' }}>{message}</p>}
        </div>
      </div>

      <button onClick={() => toast.dismiss(t.id)} aria-label="Dismiss"
              className="absolute top-1/2 -translate-y-1/2 right-2.5 w-6 h-6 rounded-md flex items-center justify-center transition-all duration-150 hover:bg-white/10"
              style={{ color: 'var(--text-muted)', opacity: hovered ? 1 : 0, pointerEvents: hovered ? 'auto' : 'none' }}>
        <X size={13} />
      </button>

      {/* progress — a slim bar inset from the rounded corners, so it never curls around them */}
      {!loading && (
        <div className="absolute bottom-0 left-3.5 right-3.5 h-[2px] rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.06)' }}>
          <div className="h-full rounded-full"
               style={{
                 background: style.color,
                 animation: `trado-toast-bar ${duration}ms linear forwards`,
                 animationPlayState: hovered ? 'paused' : 'running',
               }} />
        </div>
      )}
    </div>
  )
}