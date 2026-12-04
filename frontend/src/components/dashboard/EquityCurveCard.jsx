import { useMemo } from 'react'
import { motion } from 'framer-motion'
import { Activity, TrendingUp, TrendingDown } from 'lucide-react'
import {
  AreaChart, Area, XAxis, YAxis, ReferenceLine, Tooltip, ResponsiveContainer,
} from 'recharts'

const LINE = '#6EE7A0'

function fmtCompact(v) {
  const abs = Math.abs(v)
  const sign = v < 0 ? '-' : ''
  if (abs >= 1000) return `${sign}$${(abs / 1000).toFixed(1)}K`
  return `${sign}$${abs.toFixed(0)}`
}
const fmtAxis = v => `$${(v / 1000).toFixed(1)}k`
const fmtFull = v => `${v < 0 ? '-' : ''}$${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

// Hover card: date, balance at that point, and the change from the point before it.
function BalanceTooltip({ active, payload }) {
  if (!active || !payload?.length) return null
  const p = payload[0].payload
  return (
    <div style={{
      background: 'var(--bg-card)', border: '1px solid rgba(255,255,255,0.10)', borderRadius: 10,
      padding: '9px 13px', minWidth: 118, boxShadow: '0 10px 28px rgba(0,0,0,0.45)',
    }}>
      <p style={{ color: 'var(--text-muted)', fontSize: 11 }}>{p.label}</p>
      <p style={{ color: 'var(--text-primary)', fontWeight: 700, fontSize: 16, margin: '2px 0' }}>{fmtFull(p.balance)}</p>
      {p.delta !== null && (
        <p style={{ color: p.delta >= 0 ? 'var(--positive-green)' : 'var(--negative-red)', fontWeight: 600, fontSize: 12 }}>
          {p.delta >= 0 ? '+' : '-'}${Math.abs(p.delta).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </p>
      )}
    </div>
  )
}

function Chip({ icon: Icon, iconColor, label, value, valueColor }) {
  return (
    <div className="rounded-xl px-4 py-3" style={{ background: 'var(--bg-card-hover)' }}>
      <div className="flex items-center gap-1.5 mb-1.5">
        <Icon size={12} style={{ color: iconColor }} />
        <span className="text-xs" style={{ color: 'var(--text-muted)' }}>{label}</span>
      </div>
      <p className="text-xl font-bold leading-none" style={{ color: valueColor || 'var(--text-primary)' }}>{value}</p>
    </div>
  )
}

export default function EquityCurveCard({ equity }) {
  const chartData = useMemo(() => equity.points.map((pt, i, arr) => ({
    ...pt,
    label: pt.date ? new Date(pt.date + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '',
    delta: i === 0 ? null : pt.balance - arr[i - 1].balance,
  })), [equity.points])

  // Distance of the current balance below the all-time peak (real, not max DD).
  const ddNow = equity.peak > 0 ? Math.max(0, ((equity.peak - equity.current) / equity.peak) * 100) : 0
  const inDrawdown = ddNow > 0.005

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }} whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.15 }} transition={{ duration: 0.45, ease: 'easeOut' }}
      className="stat-tile relative overflow-hidden p-5 md:p-6"
    >
      {/* Soft green glow in the top-right corner */}
      <div aria-hidden className="pointer-events-none absolute -top-16 -right-16 w-72 h-72 rounded-full"
           style={{ background: 'radial-gradient(circle, rgba(34,197,94,0.10), transparent 65%)' }} />

      <div className="relative">
        <div className="flex items-center gap-2.5">
          <Activity size={18} style={{ color: 'var(--accent-purple)' }} />
          <div>
            <h3 className="font-bold text-base" style={{ color: 'var(--text-primary)' }}>Equity Curve</h3>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>Account balance over time</p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 mt-5 mb-5">
          <Chip icon={TrendingUp} iconColor="var(--positive-green)" label="Peak" value={fmtCompact(equity.peak)} />
          <Chip icon={TrendingDown} iconColor="#F97316" label="Max DD" value={`${equity.maxDrawdownPct.toFixed(1)}%`} valueColor="#F97316" />
          <Chip icon={Activity} iconColor="var(--accent-purple)" label="Current" value={fmtCompact(equity.current)} />
        </div>

        {chartData.length === 0 ? (
          <div className="flex items-center justify-center" style={{ height: 280 }}>
            <p className="text-sm" style={{ color: 'var(--text-muted)' }}>No trade data yet</p>
          </div>
        ) : (
          <div style={{ height: 280 }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="eqBalanceArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#4ADE80" stopOpacity={0.24} />
                    <stop offset="100%" stopColor="#4ADE80" stopOpacity={0.01} />
                  </linearGradient>
                </defs>

                <ReferenceLine
                  y={equity.initialBalance}
                  stroke="rgba(255,255,255,0.28)" strokeDasharray="4 4"
                  label={{ value: 'Initial', position: 'insideBottom', fill: 'var(--text-muted)', fontSize: 10 }}
                />

                <XAxis dataKey="label" tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                       axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={34} />
                <YAxis tick={{ fill: 'var(--text-muted)', fontSize: 11 }} tickLine={false}
                       axisLine={{ stroke: 'rgba(255,255,255,0.14)' }} width={62}
                       tickFormatter={fmtAxis}
                       domain={[dataMin => Math.min(dataMin, equity.initialBalance), 'dataMax']} />

                <Tooltip content={<BalanceTooltip />}
                         cursor={{ stroke: 'rgba(255,255,255,0.55)', strokeWidth: 1 }}
                         offset={14} isAnimationActive={false} />

                <Area
                  type="monotone" dataKey="balance"
                  stroke={LINE} strokeWidth={2} fill="url(#eqBalanceArea)"
                  isAnimationActive animationDuration={1500} animationEasing="ease-out"
                  dot={false} activeDot={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}

        {chartData.length > 0 && (
          <div className="mt-4 rounded-xl px-4 py-3 flex items-center gap-2 text-sm font-medium"
               style={inDrawdown
                 ? { background: 'rgba(249,115,22,0.08)', border: '1px solid rgba(249,115,22,0.25)', color: '#FB923C' }
                 : { background: 'rgba(34,197,94,0.08)', border: '1px solid rgba(34,197,94,0.25)', color: 'var(--positive-green)' }}>
            {inDrawdown ? <TrendingDown size={14} /> : <TrendingUp size={14} />}
            {inDrawdown ? `In drawdown: ${ddNow.toFixed(2)}% from peak` : 'At equity peak'}
          </div>
        )}
      </div>
    </motion.div>
  )
}