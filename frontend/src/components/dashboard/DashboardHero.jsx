import { useNavigate } from 'react-router-dom'
import { motion, useReducedMotion } from 'framer-motion'
import { TrendingUp, TrendingDown, Wallet, Trophy, Flame, RefreshCw, Plug, Plus } from 'lucide-react'
import AnimatedNumber from '../ui/AnimatedNumber'
import { formatPnl, greeting } from '../../lib/utils'

const money = v => `$${(Number(v) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

const toneOf = v => v === 0 ? 'var(--text-secondary)' : v > 0 ? 'var(--positive-green)' : 'var(--negative-red)'

// Small bordered stat card in the hero's right-hand cluster. `tone` tints the
// Best Day card gold, like the reference.
function MiniCard({ icon: Icon, label, children, valueColor, tone }) {
  const gold = tone === 'gold'
  return (
    <div className="stat-tile px-4 py-3.5 min-w-[132px]"
         style={{
           borderRadius: 18,
           ...(gold ? { background: 'rgba(251,191,36,0.05)', borderColor: 'rgba(251,191,36,0.28)' } : {}),
         }}>
      <div className="flex items-center gap-1.5 mb-2">
        <Icon size={13} style={{ color: gold ? '#FBBF24' : 'var(--text-muted)' }} />
        <span className="text-[11px] font-semibold tracking-[0.1em] uppercase"
              style={{ color: gold ? '#FBBF24' : 'var(--text-muted)' }}>{label}</span>
      </div>
      <p className="text-[15px] sm:text-xl font-bold leading-none truncate" style={{ color: valueColor || 'var(--text-primary)' }}>
        {children}
      </p>
    </div>
  )
}

/**
 * Top hero card: greeting + live Today's P&L + Balance / Total P&L / Best Day / Streak.
 *
 * While a position is open the big number is the live Open P&L, and Today's P&L
 * (realized + open) is shown small under it. With nothing open, Today's P&L is big.
 */
export default function DashboardHero({
  name, today, stats, currentBalance, bestDay, account, isManualAccount, syncing, onSync,
}) {
  const navigate = useNavigate()
  const reduceMotion = useReducedMotion()

  const total = today.total
  const hasOpen = today.openCount > 0
  const headline = hasOpen ? today.unrealized : total
  const headlineLabel = hasOpen ? 'Open P&L' : "Today's P&L"
  const positive = headline >= 0       // the colour, icon, bar and glow follow the big number
  const numberColor = positive
    ? 'linear-gradient(180deg, #A7F3C4 0%, #4ADE80 100%)'
    : 'linear-gradient(180deg, #FCA5A5 0%, #F87171 100%)'
  const glow = positive ? 'rgba(34,197,94,0.11)' : 'rgba(239,68,68,0.10)'
  const streakWin = stats.streakType === 'win'

  const syncBtnStyle = {
    background: 'rgba(255,255,255,0.04)', border: '1px solid var(--border-subtle)',
    color: 'var(--text-primary)', borderRadius: 14,
  }

  const actionButton = !account ? (
    <button onClick={() => navigate('/accounts')} className="btn-teal text-sm px-4 py-2.5 flex-shrink-0">
      <Plug size={14} /> Connect Account
    </button>
  ) : isManualAccount ? (
    <button onClick={() => navigate('/trades')}
            className="flex items-center gap-2 text-sm font-semibold px-5 py-2.5 flex-shrink-0 transition-colors hover:bg-white/[0.08]"
            style={syncBtnStyle}>
      <Plus size={15} /> Add Trade
    </button>
  ) : (
    <button onClick={onSync} disabled={syncing}
            className="flex items-center gap-2 text-sm font-semibold px-5 py-2.5 flex-shrink-0 transition-colors hover:bg-white/[0.08] disabled:opacity-60"
            style={syncBtnStyle}>
      <RefreshCw size={15} className={syncing ? 'animate-spin' : ''} />
      {syncing ? 'Syncing…' : 'Sync Trades'}
    </button>
  )

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: 'easeOut' }}
      className="relative overflow-hidden mb-4 p-6 md:p-8"
      style={{
        borderRadius: 28,
        border: '1px solid var(--border-subtle)',
        background: `radial-gradient(ellipse 60% 90% at 12% 100%, ${glow}, transparent 70%), var(--bg-card)`,
      }}
    >
      <div className="flex flex-col lg:flex-row lg:items-stretch lg:justify-between gap-6">

        {/* ── Left: greeting + Today's P&L ── */}
        <div className="min-w-0">
          <p className="text-sm md:text-base" style={{ color: 'var(--text-secondary)' }}>Good {greeting()},</p>
          {/* truncate = overflow:hidden, so the box needs room BELOW the baseline or the
              descenders of j / g / y / p get sliced off. pb-2 enlarges the clip box;
              -mb-2 cancels it out so the surrounding layout doesn't move. */}
          <h1 className="text-3xl md:text-4xl font-bold leading-tight pb-2 -mb-2 mt-0.5 truncate" style={{ color: 'var(--text-primary)' }}>
            {name}
          </h1>

          <div className="flex items-center gap-2.5 mt-5 md:mt-7">
            <div className="w-7 h-7 rounded-lg flex items-center justify-center"
                 style={{ background: positive ? 'rgba(34,197,94,0.14)' : 'rgba(239,68,68,0.14)' }}>
              {positive
                ? <TrendingUp size={14} style={{ color: 'var(--positive-green)' }} />
                : <TrendingDown size={14} style={{ color: 'var(--negative-red)' }} />}
            </div>
            <span className="text-xs md:text-sm font-semibold tracking-[0.1em] uppercase" style={{ color: 'var(--text-muted)' }}>
              {headlineLabel}
            </span>
            {hasOpen && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded-full"
                    style={{ color: 'var(--positive-green)', background: 'rgba(34,197,94,0.12)' }}>
                <span className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: 'var(--positive-green)' }} />
                LIVE
              </span>
            )}
          </div>

          {/* The number, with a slim bar under it that is exactly as wide as the number */}
          <div className="w-fit max-w-full mt-2 md:mt-3">
            <AnimatedNumber
              // a new key when the big number changes meaning, so it counts up instead of sliding from the other figure
              key={headlineLabel}
              value={headline} format={formatPnl}
              className="block font-bold leading-none"
              style={{
                fontSize: 'clamp(2.6rem, 6vw, 4.6rem)',
                letterSpacing: '-0.02em',
                filter: `drop-shadow(0 0 22px ${positive ? 'rgba(74,222,128,0.28)' : 'rgba(248,113,113,0.25)'})`,
              }}
              // backgroundImage, not the `background` shorthand: when the colour flips between
              // profit and loss, the shorthand resets background-clip and the text turns into a solid block
              glyphStyle={{
                backgroundImage: numberColor, WebkitBackgroundClip: 'text', backgroundClip: 'text',
                WebkitTextFillColor: 'transparent', color: 'transparent',
              }}
            />
            <motion.div
              aria-hidden="true"
              className="relative h-[5px] mt-2.5 rounded-full overflow-hidden"
              style={{
                backgroundImage: numberColor, transformOrigin: 'left',
                boxShadow: `0 0 16px ${positive ? 'rgba(74,222,128,0.45)' : 'rgba(248,113,113,0.42)'}`,
              }}
              initial={reduceMotion ? false : { scaleX: 0 }} animate={{ scaleX: 1 }}
              transition={{ duration: 1.2, ease: [0.33, 1, 0.68, 1] }}
            >
              {/* a light sweep each time the big number changes */}
              {!reduceMotion && (
                <motion.span
                  key={headline}
                  className="absolute inset-y-0 left-0 w-1/3"
                  style={{ backgroundImage: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.75), transparent)' }}
                  initial={{ x: '-100%' }} animate={{ x: '300%' }}
                  transition={{ duration: 0.8, ease: 'easeOut' }}
                />
              )}
            </motion.div>
          </div>

          {/* The smaller figures: Today's P&L while a trade is open, Open P&L otherwise */}
          <div className="flex items-center flex-wrap gap-x-4 gap-y-1 mt-3 text-xs md:text-sm" style={{ color: 'var(--text-muted)' }}>
            <span className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full"
                    style={{ background: hasOpen ? 'var(--positive-green)' : 'var(--text-muted)', opacity: hasOpen ? 1 : 0.5 }} />
              {hasOpen ? "Today's P&L" : 'Open P&L'}{' '}
              <AnimatedNumber key={hasOpen ? 'today' : 'open'} value={hasOpen ? total : today.unrealized} format={formatPnl}
                              animateOnMount={false} duration={600}
                              className="font-bold"
                              style={{ color: toneOf(hasOpen ? total : today.unrealized) }} />
              <span style={{ opacity: 0.8 }}>
                · {hasOpen ? `${today.openCount} open position${today.openCount > 1 ? 's' : ''}` : 'no open positions'}
              </span>
            </span>
            <span>
              Realized{' '}
              <span className="font-semibold" style={{ color: today.realized >= 0 ? 'var(--positive-green)' : 'var(--negative-red)' }}>
                {formatPnl(today.realized)}
              </span>
            </span>
          </div>
        </div>

        {/* ── Right: sync button + 4 mini cards ── */}
        <div className="flex flex-col items-start lg:items-end justify-between gap-5 lg:min-w-0">
          <div className="hidden lg:block">{actionButton}</div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 w-full lg:w-auto">
            <MiniCard icon={Wallet} label="Balance">
              <AnimatedNumber value={currentBalance} format={money} animateOnMount={false} />
            </MiniCard>
            <MiniCard icon={TrendingUp} label="Total P&L"
                      valueColor={stats.totalPnl >= 0 ? 'var(--positive-green)' : 'var(--negative-red)'}>
              <AnimatedNumber value={stats.totalPnl} format={formatPnl} animateOnMount={false} />
            </MiniCard>
            <MiniCard icon={Trophy} label="Best Day" tone="gold" valueColor="#FBBF24">
              {bestDay ? formatPnl(bestDay.pnl) : '—'}
            </MiniCard>
            <MiniCard icon={Flame} label="Streak"
                      valueColor={stats.streak === 0 ? 'var(--text-primary)' : streakWin ? 'var(--positive-green)' : 'var(--negative-red)'}>
              {stats.streak === 0 ? '—' : `${stats.streak}${streakWin ? 'W' : 'L'}`}
            </MiniCard>
          </div>
          <div className="lg:hidden w-full">{actionButton}</div>
        </div>
      </div>
    </motion.div>
  )
}