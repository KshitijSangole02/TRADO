import { fmtUsd } from '../../lib/backtest/stats'

const clr = (n) => (n > 0 ? 'var(--positive-green)' : n < 0 ? 'var(--negative-red)' : 'var(--text-primary)')

/** Thin strip at the very bottom of the workspace: Equity · Balance · Unrealized · Net P&L. */
export default function AccountBar({ equity, balance, unrealized, netPnl }) {
  const items = [
    ['Equity', fmtUsd(equity, { sign: true }), 'var(--text-primary)'],
    ['Balance', fmtUsd(balance, { sign: true }), 'var(--text-primary)'],
    ['Unrealized', fmtUsd(unrealized, { sign: true }), clr(unrealized)],
    ['Net P&L', fmtUsd(netPnl, { sign: true }), clr(netPnl)],
  ]
  return (
    <div className="flex-shrink-0 flex items-center gap-6 px-4 h-7 overflow-x-auto whitespace-nowrap [&::-webkit-scrollbar]:hidden"
         style={{ background: 'var(--bg-card)', borderTop: '1px solid var(--border-subtle)', scrollbarWidth: 'none' }}>
      {items.map(([k, v, c]) => (
        <span key={k} className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
          {k}: <b className="tabular-nums font-semibold" style={{ color: c }}>{v}</b>
        </span>
      ))}
    </div>
  )
}