import { fmtLongDate, fmtMoney } from './journalHelpers'

// Hidden printable report for one journal day — only visible via window.print()
// (the print CSS lives in Journal.jsx). Same look as the previous per-trade
// report, now covering the whole day.
export default function DayReport({ dateKey, day, entry, userName, fmtDateTime, fmtNumericDateTime }) {
  if (!dateKey) return null
  const trades = day?.trades || []
  const pnl = day?.pnl || 0
  const wins = trades.filter(t => (t.pnl || 0) > 0).length
  const rating = entry?.rating ?? 5

  return (
    <div className="journal-report-print">
      <div style={{ padding: 48, fontFamily: 'Poppins, sans-serif', color: '#111', background: '#fff' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 24 }}>
          <img src="/trado-logo.png" alt="Trado" style={{ width: 36, height: 36 }} />
          <span style={{ fontWeight: 800, fontSize: 20, letterSpacing: '-0.02em' }}>Trado</span>
        </div>
        <hr style={{ border: 'none', borderTop: '1px solid #e5e5e5', marginBottom: 20 }} />

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
          <span style={{ fontSize: 22, fontWeight: 800 }}>{fmtLongDate(dateKey)}</span>
          <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 999, background: pnl >= 0 ? '#dcfce7' : '#fee2e2', color: pnl >= 0 ? '#15803d' : '#b91c1c' }}>
            {pnl >= 0 ? 'PROFIT DAY' : 'LOSS DAY'}
          </span>
        </div>
        {entry?.title && <p style={{ fontSize: 13, color: '#444', marginBottom: 20 }}>{entry.title}</p>}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, margin: '20px 0 28px' }}>
          {[
            ['Trades', trades.length],
            ['Winners', wins],
            ['Losers', trades.length - wins],
            ['Net P&L', fmtMoney(pnl)],
          ].map(([label, val]) => (
            <div key={label} style={{ border: '1px solid #e5e5e5', borderRadius: 10, padding: 12 }}>
              <p style={{ fontSize: 9, textTransform: 'uppercase', color: '#999', fontWeight: 700, marginBottom: 4 }}>{label}</p>
              <p style={{ fontSize: 15, fontWeight: 800 }}>{val}</p>
            </div>
          ))}
        </div>

        {trades.length > 0 && (
          <>
            <p style={{ fontSize: 13, fontWeight: 800, marginBottom: 8 }}>Trades</p>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11, marginBottom: 24 }}>
              <thead>
                <tr style={{ textAlign: 'left', color: '#999', textTransform: 'uppercase', fontSize: 9 }}>
                  <th style={{ padding: '4px 0' }}>Symbol</th><th>Side</th><th>Size</th><th>Closed</th>
                  <th style={{ textAlign: 'right' }}>P&amp;L</th>
                </tr>
              </thead>
              <tbody>
                {trades.map(t => (
                  <tr key={t.id} style={{ borderTop: '1px solid #eee' }}>
                    <td style={{ padding: '6px 0', fontWeight: 700 }}>{t.symbol}</td>
                    <td>{(t.side || '').toUpperCase()}</td>
                    <td>{t.size ?? t.quantity ?? '—'}</td>
                    <td>{fmtDateTime(t.closed_at)}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700, color: (t.pnl || 0) >= 0 ? '#15803d' : '#b91c1c' }}>
                      {fmtMoney(t.pnl)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}

        <p style={{ fontSize: 13, fontWeight: 800, marginBottom: 10 }}>Journal Breakdown</p>
        {[
          ['Emotions', entry?.emotions],
          ['Lessons Learned', entry?.lessons_learned],
          ["Do's", entry?.dos],
          ["Don'ts", entry?.donts],
        ].filter(([, v]) => v).map(([label, val]) => (
          <div key={label} style={{ marginBottom: 12 }}>
            <p style={{ fontSize: 10, fontWeight: 700, color: '#999', textTransform: 'uppercase', marginBottom: 2 }}>{label}</p>
            <p style={{ fontSize: 12, lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{val}</p>
          </div>
        ))}

        <div style={{ marginTop: 20 }}>
          <p style={{ fontSize: 11, fontWeight: 800, marginBottom: 8 }}>Mood Rating</p>
          <p style={{ fontSize: 14, letterSpacing: 2, color: '#f59e0b', marginBottom: 4 }}>
            {'★'.repeat(rating)}{'☆'.repeat(10 - rating)}
          </p>
          <p style={{ fontSize: 10, color: '#999' }}>{rating}/10</p>
        </div>

        <hr style={{ border: 'none', borderTop: '1px solid #e5e5e5', margin: '28px 0 10px' }} />
        <p style={{ fontSize: 9, color: '#999', textAlign: 'center' }}>
          Generated {fmtNumericDateTime(new Date())} · {userName || 'Trader'} · {fmtLongDate(dateKey)} Journal Report
        </p>
      </div>
    </div>
  )
}