// ─────────────────────────────────────────────────────────────────────────
// Backtesting — where floating UI (dropdowns, menus, tooltips) is mounted.
//
// While the chart workspace is fullscreen, the browser shows ONLY the fullscreen element and its
// children. Anything portalled into <body> is therefore invisible — which is why the settings
// panels and dropdowns "did not open" in fullscreen. Portal into the fullscreen element instead.
// ─────────────────────────────────────────────────────────────────────────
import { useEffect, useState } from 'react'

export const portalRoot = () => (typeof document === 'undefined' ? null : (document.fullscreenElement || document.body))

/** The element floating UI should be portalled into; re-renders the caller when fullscreen toggles. */
export function usePortalRoot() {
  const [root, setRoot] = useState(portalRoot)
  useEffect(() => {
    const h = () => setRoot(portalRoot())
    document.addEventListener('fullscreenchange', h)
    h()
    return () => document.removeEventListener('fullscreenchange', h)
  }, [])
  return root
}