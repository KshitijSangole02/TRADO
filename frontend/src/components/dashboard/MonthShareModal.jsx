import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { X, Download, Share2, Loader2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { renderMonthShareCard, monthShareCardBlob } from '../../lib/monthShareCard'

/**
 * Preview + download/share for the monthly performance card.
 * `monthKey` = 'YYYY-MM' (same month the "This Month" tile reports).
 */
export default function MonthShareModal({ open, onClose, trades, monthKey, userName }) {
  const canvasRef = useRef(null)
  // Dashboard rebuilds `trades` on every render (live P&L ticks), so keep the
  // latest in a ref and draw the card once per open instead of on every tick.
  const tradesRef = useRef(trades)
  tradesRef.current = trades
  const [rendering, setRendering] = useState(true)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setRendering(true)
    ;(async () => {
      if (canvasRef.current) await renderMonthShareCard(canvasRef.current, tradesRef.current, monthKey, userName)
      if (!cancelled) setRendering(false)
    })()
    return () => { cancelled = true }
  }, [open, monthKey, userName])

  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  useEffect(() => {
    if (!open) return
    const onKey = e => { if (e.key === 'Escape') onCloseRef.current() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const fileName = `trado_${monthKey}_monthly.png`

  async function handleDownload() {
    setBusy(true)
    try {
      const blob = await monthShareCardBlob(tradesRef.current, monthKey, userName)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url; a.download = fileName; a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1500)
      toast.success('Card downloaded!')
    } catch { toast.error('Could not create the card') }
    setBusy(false)
  }

  async function handleShare() {
    setBusy(true)
    try {
      const blob = await monthShareCardBlob(tradesRef.current, monthKey, userName)
      const file = new File([blob], fileName, { type: 'image/png' })
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: 'My month on Trado' })
      else { await handleDownload(); return }
    } catch (e) { if (e?.name !== 'AbortError') toast.error('Sharing failed') }
    setBusy(false)
  }

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}
          className="fixed inset-0 z-[110] flex items-center justify-center p-3 sm:p-6"
          style={{ background: 'rgba(0,0,0,0.78)', backdropFilter: 'blur(6px)' }}
          onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }} animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97 }} transition={{ type: 'spring', damping: 26, stiffness: 380 }}
            role="dialog" aria-modal="true"
            className="w-full max-w-[460px] max-h-[94vh] flex flex-col rounded-2xl overflow-hidden"
            style={{ background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', boxShadow: '0 24px 70px rgba(0,0,0,0.6)' }}
          >
            <div className="flex items-center justify-between px-5 py-3.5" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
              <h2 className="text-[15px] font-bold" style={{ color: 'var(--text-primary)' }}>Share your month</h2>
              <button onClick={onClose} aria-label="Close" className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-white/[0.07]"
                      style={{ color: 'var(--text-secondary)' }}><X size={15} /></button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-4 relative">
              {rendering && (
                <div className="absolute inset-0 flex items-center justify-center z-10">
                  <Loader2 size={22} className="animate-spin" style={{ color: 'var(--accent-purple-light)' }} />
                </div>
              )}
              <canvas ref={canvasRef} className="w-full rounded-xl block"
                      style={{ aspectRatio: '1080 / 1350', opacity: rendering ? 0 : 1, transition: 'opacity 0.25s ease' }} />
            </div>

            <div className="flex items-center gap-3 px-5 py-4" style={{ borderTop: '1px solid var(--border-subtle)' }}>
              <button onClick={handleDownload} disabled={busy || rendering}
                      className="flex-1 h-11 rounded-xl text-sm font-semibold text-white flex items-center justify-center gap-2 transition-opacity hover:opacity-90 disabled:opacity-60"
                      style={{ background: 'linear-gradient(90deg, #7B4DE8, #A34AE7)' }}>
                {busy ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} Download
              </button>
              {typeof navigator !== 'undefined' && navigator.share && (
                <button onClick={handleShare} disabled={busy || rendering}
                        className="h-11 px-5 rounded-xl text-sm font-semibold flex items-center gap-2 hover:bg-white/[0.06] disabled:opacity-60"
                        style={{ background: 'var(--bg-primary)', color: 'var(--text-primary)', border: '1px solid var(--border-subtle)' }}>
                  <Share2 size={14} /> Share
                </button>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  )
}