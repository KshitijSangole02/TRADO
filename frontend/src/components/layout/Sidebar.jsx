import { useState, useEffect, useRef, useLayoutEffect } from 'react'
import { createPortal } from 'react-dom'
import { NavLink, useNavigate, useLocation } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import {
  LayoutDashboard, TrendingUp, BookOpen, Sparkles, Target,
  Trophy, Wallet, Settings, LogOut, ChevronLeft,
  ChevronRight, BarChart2, ChevronDown, ChevronUp, X,
  BarChart3, Download, FileText, CalendarDays, CalendarClock, Clock, Play, Brain, Wrench, Newspaper, NotebookPen, FlaskConical,
} from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import Logo from '../ui/Logo'

const NAV_MAIN = [
  { label: 'Dashboard',        icon: LayoutDashboard, path: '/dashboard' },
  {
    label: 'Analytics', icon: BarChart2, path: '/analytics',
    children: [
      { label: 'Performance',      path: '/analytics/performance',      icon: BarChart3 },
      { label: 'Reports',          path: '/analytics/reports',          icon: Download },
      { label: 'Advanced Reports', path: '/analytics/advanced-reports', icon: FileText },
      { label: 'Day View',         path: '/analytics/day-view',         icon: CalendarDays },
      { label: 'Sessions',         path: '/analytics/sessions',         icon: Clock },
      { label: 'Trade Replay',     path: '/analytics/trade-replay',     icon: Play },
    ]
  },
  { label: 'Trades',           icon: TrendingUp,  path: '/trades' },
  { label: 'Journal',          icon: BookOpen,    path: '/journal' },
  { label: 'Notebook',         icon: NotebookPen, path: '/notebook' },
  { label: 'Backtesting',      icon: FlaskConical, path: '/backtesting' },
  { label: 'AI Analysis',      icon: Sparkles,    path: '/trado-ai' },
  { label: 'Trado AI 2.0',     icon: Brain,       path: '/trado-ai-2', badge: 'NEW' },
  { label: 'Economic Calendar', icon: CalendarClock, path: '/economic-calendar' },
  { label: 'News',             icon: Newspaper,   path: '/news' },
  { label: 'Tools',            icon: Wrench,      path: '/tools' },
  { label: 'Growth Roadmap',   icon: Target,      path: '/progress' },
]

const NAV_BOTTOM = [
  { label: 'Broker Hub', icon: Wallet,   path: '/accounts' },
  { label: 'Settings', icon: Settings, path: '/settings' },
]

const EASE = [0.4, 0, 0.2, 1]
const SIDEBAR_TRANSITION = { duration: 0.24, ease: EASE }

// Widths. The collapsed width is exactly what an icon row needs — 10px nav padding + 13px item
// padding either side of an 18px icon = 64px (+ the 1px border) — so the icons sit dead-centre with no
// empty strip beside them.
const WIDTH_OPEN = 268
const WIDTH_COLLAPSED = 66

// Remembered across pages and visits. Every page mounts its own <Sidebar> (PageWrapper is per-page), so
// plain component state used to reset to "open" on every navigation — the preference has to live outside it.
const STORAGE_KEY = 'trado_sidebar_collapsed'
const readCollapsed = () => { try { return localStorage.getItem(STORAGE_KEY) === '1' } catch { return false } }
const writeCollapsed = (v) => { try { localStorage.setItem(STORAGE_KEY, v ? '1' : '0') } catch { /* private mode */ } }

// Matches Tailwind's default `lg` breakpoint (1024px) — below this, the
// sidebar switches from a permanent column to an off-canvas drawer.
const MOBILE_QUERY = '(max-width: 1023px)'

// Labels are never resized or removed while the sidebar animates. They keep their full size in normal
// flow and are simply covered by the sidebar's own edge as it narrows (the aside clips overflow), while
// they fade. That removes the half-eaten text ("Brol", "Sett") the old width-animated labels showed
// mid-transition. Once faded out they are also taken out of the tab order / pointer events.
const fade = (hidden) => ({
  opacity: hidden ? 0 : 1,
  visibility: hidden ? 'hidden' : 'visible',
  pointerEvents: hidden ? 'none' : undefined,
  transition: hidden
    ? 'opacity 110ms ease, visibility 0s linear 140ms'
    : 'opacity 160ms ease 80ms, visibility 0s',
})

function Label({ hidden, children, className = '' }) {
  return <span aria-hidden={hidden || undefined} className={`whitespace-nowrap ${className}`} style={fade(hidden)}>{children}</span>
}

// Collapsed sidebar: the Analytics sub-pages can't expand inline, so clicking its icon opens them in a
// small panel beside the icon instead (otherwise they'd be unreachable while the sidebar stays collapsed).
function AnalyticsFlyout({ open, anchorRef, onClose, items, onNavigate }) {
  const [pos, setPos] = useState(null)
  const panelRef = useRef(null)
  useLayoutEffect(() => {
    if (!open || !anchorRef.current) return
    const r = anchorRef.current.getBoundingClientRect()
    const maxTop = Math.max(8, window.innerHeight - 8 - items.length * 40 - 16)
    setPos({ left: r.right + 10, top: Math.min(r.top, maxTop) })
  }, [open, anchorRef, items.length])
  useEffect(() => {
    if (!open) return
    const down = (e) => { if (!panelRef.current?.contains(e.target) && !anchorRef.current?.contains(e.target)) onClose() }
    const key = (e) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key)
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key) }
  }, [open, onClose, anchorRef])
  if (!open || !pos) return null
  return createPortal(
    <motion.div ref={panelRef} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.14, ease: EASE }}
                className="fixed z-[9999] w-56 rounded-xl p-1.5"
                style={{ left: pos.left, top: pos.top, background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', boxShadow: '0 12px 40px rgba(0,0,0,0.45)' }}>
      <p className="px-3 pt-1.5 pb-1 text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>Analytics</p>
      {items.map(c => (
        <NavLink key={c.path} to={c.path} onClick={() => { onClose(); onNavigate?.() }}
                 className={({ isActive }) => `nav-item text-[13px] py-2 ${isActive ? 'active' : ''}`}>
          <c.icon size={14} className="flex-shrink-0 opacity-70" />{c.label}
        </NavLink>
      ))}
    </motion.div>,
    document.body,
  )
}

export default function Sidebar({ mobileOpen = false, onCloseMobile }) {
  const [collapsed, setCollapsed]         = useState(readCollapsed)   // stays as the user left it until they toggle it
  const [flyoutOpen, setFlyoutOpen]       = useState(false)
  const analyticsBtnRef = useRef(null)
  const toggleCollapsed = () => setCollapsed(c => { writeCollapsed(!c); return !c })
  const location  = useLocation()
  const navigate  = useNavigate()
  const { signOut, profile, user } = useAuth()

  // Below `lg`, the sidebar becomes a fixed-position drawer that slides in
  // over the page instead of a permanent column — a 268px-wide column
  // eating most of a 375px phone screen on every page was the single
  // biggest thing making Trado unusable on mobile.
  const [isMobile, setIsMobile] = useState(
    typeof window !== 'undefined' ? window.matchMedia(MOBILE_QUERY).matches : false
  )
  useEffect(() => {
    const mq = window.matchMedia(MOBILE_QUERY)
    setIsMobile(mq.matches)
    const handler = (e) => {
      setIsMobile(e.matches)
      if (!e.matches) onCloseMobile?.()
    }
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }, [onCloseMobile])

  // The desktop "collapsed" icon-only mode doesn't apply on mobile — a
  // drawer is either fully open or fully off-screen, never icon-only.
  const effectiveCollapsed = collapsed && !isMobile

  const isAnalyticsActive = location.pathname.startsWith('/analytics')
  // Starts open if we're already on an Analytics sub-page (handles a hard
  // refresh / direct link), and re-opens on every navigation into /analytics/*.
  // Sidebar is remounted fresh on each route change (PageWrapper is used
  // per-page, not as a single persistent layout), so local state alone can't
  // survive navigation — deriving it from the route on every change is what
  // keeps the submenu open after picking an item instead of collapsing.
  const [analyticsOpen, setAnalyticsOpen] = useState(isAnalyticsActive)
  useEffect(() => {
    if (isAnalyticsActive) setAnalyticsOpen(true)
  }, [isAnalyticsActive])
  const displayName = profile?.full_name || user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Trader'
  const initial     = displayName[0]?.toUpperCase() || 'T'

  async function handleLogout() {
    await signOut()
    navigate('/login')
  }

  // Tapping any actual navigation link on mobile should close the drawer —
  // otherwise it just sits open over the new page until manually dismissed.
  function handleNavClick() {
    if (isMobile) onCloseMobile?.()
  }

  return (
    <>
      {/* Backdrop — mobile only, shown while the drawer is open */}
      <AnimatePresence>
        {isMobile && mobileOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onCloseMobile}
            className="fixed inset-0 z-40"
            style={{ background: 'rgba(0,0,0,0.5)' }}
          />
        )}
      </AnimatePresence>

      <motion.aside
        initial={false}
        animate={{
          width: isMobile ? 280 : (collapsed ? WIDTH_COLLAPSED : WIDTH_OPEN),
          x:     isMobile ? (mobileOpen ? 0 : -300) : 0,
        }}
        transition={SIDEBAR_TRANSITION}
        className={`h-full flex-shrink-0 ${isMobile ? 'fixed inset-y-0 left-0 z-50' : 'relative'}`}
        style={{ background: 'var(--bg-sidebar)', borderRight: '1px solid var(--border-subtle)', zIndex: isMobile ? undefined : 45 }}
      >
        {/* Collapse / expand — a small round button straddling the sidebar's edge, in the same spot whether the
            sidebar is open or collapsed, so it never has to squeeze into the narrow icon rail. */}
        {!isMobile && (
          <button onClick={toggleCollapsed} title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                  className="absolute z-10 flex items-center justify-center rounded-full transition-colors hover:brightness-125"
                  style={{ top: 25, right: -12, width: 24, height: 24, background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}>
            {collapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
          </button>
        )}

        <div className="flex flex-col h-full w-full overflow-hidden">
        {/* Logo — the icon has a fixed spot (15px from the edge, so it is centred on the collapsed rail) and never
            moves; the wordmark keeps its full size and is covered by the sidebar's own edge as it narrows. */}
        <div className="flex items-center py-4 border-b" style={{ borderColor: 'var(--border-subtle)', minHeight: 72, paddingLeft: 15, paddingRight: isMobile ? 16 : 0 }}>
          <Logo variant="icon" height={36} className="flex-shrink-0" />
          <div className="flex-1 min-w-0 overflow-hidden">
            <span className="whitespace-nowrap inline-block pl-2.5"
                  style={{ fontSize: 22, lineHeight: 1, fontWeight: 800, letterSpacing: '-0.01em', color: 'var(--text-primary)', ...fade(collapsed && !isMobile) }}>
              trado
            </span>
          </div>
          {isMobile && (
            <button onClick={onCloseMobile}
                    className="p-1.5 rounded-md hover:bg-black/5 transition-colors flex-shrink-0"
                    style={{ color: 'var(--text-muted)' }}>
              <X size={18} />
            </button>
          )}
        </div>

        {/* Main nav */}
        <nav className={`flex-1 overflow-y-auto overflow-x-hidden py-3 px-2.5 space-y-1 ${effectiveCollapsed ? '[&::-webkit-scrollbar]:hidden' : ''}`}
             style={effectiveCollapsed ? { scrollbarWidth: 'none' } : undefined}>
          {NAV_MAIN.map(item => {
            if (item.children) {
              return (
                <div key={item.label}>
                  <button
                    ref={analyticsBtnRef}
                    onClick={() => (effectiveCollapsed ? setFlyoutOpen(o => !o) : setAnalyticsOpen(o => !o))}
                    title={effectiveCollapsed ? item.label : undefined}
                    className={`nav-item w-full justify-between ${isAnalyticsActive ? 'active' : ''}`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <item.icon size={18} className="flex-shrink-0" />
                      <Label hidden={effectiveCollapsed}>{item.label}</Label>
                    </div>
                    <Label hidden={effectiveCollapsed}>
                      {analyticsOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                    </Label>
                  </button>
                  <AnalyticsFlyout open={effectiveCollapsed && flyoutOpen} anchorRef={analyticsBtnRef} onClose={() => setFlyoutOpen(false)} items={item.children} onNavigate={handleNavClick} />
                  <AnimatePresence initial={false}>
                    {!effectiveCollapsed && analyticsOpen && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={SIDEBAR_TRANSITION}
                        className="ml-6 mt-0.5 space-y-0.5 overflow-hidden"
                      >
                        {item.children.map(c => (
                          <NavLink key={c.path} to={c.path} onClick={handleNavClick}
                                   className={({ isActive }) => `nav-item text-xs py-2 ${isActive ? 'active' : ''}`}>
                            <c.icon size={13} className="flex-shrink-0 opacity-70" />
                            {c.label}
                          </NavLink>
                        ))}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )
            }

            return (
              <NavLink key={item.path} to={item.path} title={effectiveCollapsed ? item.label : undefined}
                       onClick={handleNavClick}
                       className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                <item.icon size={18} className="flex-shrink-0" />
                <Label hidden={effectiveCollapsed} className="flex-1">{item.label}</Label>
                {item.badge && (
                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded text-white flex-shrink-0"
                        style={{ background: 'var(--accent-purple)', ...fade(effectiveCollapsed) }}>{item.badge}</span>
                )}
              </NavLink>
            )
          })}
        </nav>

        {/* Bottom nav */}
        <div className="border-t px-2.5 py-3 space-y-1" style={{ borderColor: 'var(--border-subtle)' }}>
          {NAV_BOTTOM.map(item => (
            <NavLink key={item.path} to={item.path} title={effectiveCollapsed ? item.label : undefined}
                     onClick={handleNavClick}
                     className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
              <item.icon size={18} className="flex-shrink-0" />
              <Label hidden={effectiveCollapsed}>{item.label}</Label>
            </NavLink>
          ))}

          {/* User row */}
          <div className="flex items-center gap-2.5 px-2 py-2 mt-1 rounded-lg hover:bg-black/5 transition-colors">
            <NavLink to="/settings" title={effectiveCollapsed ? 'Profile' : undefined} onClick={handleNavClick}
                     className="flex items-center gap-2.5 flex-1 min-w-0 cursor-pointer">
              <div className="w-7 h-7 rounded-full flex items-center justify-center text-white text-xs font-bold flex-shrink-0"
                   style={{ background: 'var(--gradient-primary)' }}>{initial}</div>
              <Label hidden={effectiveCollapsed} className="flex-1 min-w-0">
                <div className="min-w-0">
                  <p className="text-xs font-medium truncate" style={{ color: 'var(--text-primary)' }}>{displayName}</p>
                  <p className="text-[10px]" style={{ color: 'var(--text-muted)' }}>Trader</p>
                </div>
              </Label>
            </NavLink>
            <button onClick={handleLogout} title="Logout" tabIndex={effectiveCollapsed ? -1 : undefined}
                    className="p-1 rounded hover:bg-black/10 transition-colors flex-shrink-0" style={fade(effectiveCollapsed)}>
              <LogOut size={13} style={{ color: 'var(--text-muted)' }} />
            </button>
          </div>
        </div>
        </div>
      </motion.aside>
    </>
  )
}