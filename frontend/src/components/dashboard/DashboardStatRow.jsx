import { motion } from 'framer-motion'
import { Share2 } from 'lucide-react'
import { formatPnl } from '../../lib/utils'

const container = { hidden: {}, show: { transition: { staggerChildren: 0.05, delayChildren: 0.1 } } }
const item = {
  hidden: { opacity: 0, y: 8 },
  show:   { opacity: 1, y: 0, transition: { duration: 0.35, ease: 'easeOut' } },
}

function Tile({ label, value, color, onShare }) {
  return (
    <motion.div variants={item} className="stat-tile group relative px-4 py-4 min-w-0" style={{ borderRadius: 18 }}>
      <p className="text-[11px] font-semibold tracking-[0.1em] uppercase" style={{ color: 'var(--text-muted)' }}>{label}</p>
      <p className="text-xl md:text-2xl font-bold leading-none mt-2.5 truncate" style={{ color: color || 'var(--text-primary)' }}>
        {value}
      </p>
      {onShare && (
        <button onClick={onShare} title="Share this month" aria-label="Share this month"
                className="absolute top-3 right-3 p-1 rounded-md transition-colors"
                style={{ color: 'var(--accent-purple)', opacity: 0.55 }}
                onMouseEnter={e => { e.currentTarget.style.opacity = 1; e.currentTarget.style.color = 'var(--accent-purple-light)' }}
                onMouseLeave={e => { e.currentTarget.style.opacity = 0.55; e.currentTarget.style.color = 'var(--accent-purple)' }}>
          <Share2 size={13} />
        </button>
      )}
    </motion.div>
  )
}

/** Win Rate · Total Trades · Biggest Win · Avg Win · Avg Loss · This Month */
export default function DashboardStatRow({ stats, monthStats, onShareMonth }) {
  const empty = stats.tradeCount === 0
  return (
    <motion.div variants={container} initial="hidden" animate="show"
                className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 mb-4">
      <Tile label="Win Rate" value={empty ? '—' : `${stats.winRate.toFixed(0)}%`} />
      <Tile label="Total Trades" value={stats.tradeCount} />
      <Tile label="Biggest Win" value={`+$${Math.max(0, stats.bestTrade).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
            color="var(--positive-green)" />
      <Tile label="Avg Win" value={empty ? '—' : `$${stats.avgWin.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
            color="var(--positive-green)" />
      <Tile label="Avg Loss" value={empty ? '—' : `$${Math.abs(stats.avgLoss).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
            color="var(--negative-red)" />
      <Tile label="This Month" value={formatPnl(monthStats.pnl)}
            color={monthStats.pnl >= 0 ? 'var(--positive-green)' : 'var(--negative-red)'}
            onShare={onShareMonth} />
    </motion.div>
  )
}