// Pure helpers for the calendar Journal. Every number is computed from real
// closed-trade rows — nothing is invented.

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

const pad = n => String(n).padStart(2, '0')
export const toKey = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`
export const todayKey = () => {
  const d = new Date()
  return toKey(d.getFullYear(), d.getMonth(), d.getDate())
}

// Same day key the Reports calendar uses (closed_at's calendar date), so a day
// holds the same trades here as it does everywhere else in the app.
export const tradeDayKey = t => (t.closed_at ? t.closed_at.slice(0, 10) : null)

// Group closed trades by day → { 'YYYY-MM-DD': { pnl, count, trades: [...] } }
export function groupTradesByDay(trades) {
  const map = {}
  trades.forEach(t => {
    const key = tradeDayKey(t)
    if (!key) return
    if (!map[key]) map[key] = { pnl: 0, count: 0, trades: [] }
    map[key].pnl += t.pnl || 0
    map[key].count += 1
    map[key].trades.push(t)
  })
  Object.values(map).forEach(d => d.trades.sort((a, b) => new Date(a.closed_at) - new Date(b.closed_at)))
  return map
}

// Month grid as week rows (Sun → Sat). Leading/trailing blanks are null; only
// as many rows as the month needs (5 or 6), like the reference.
export function buildMonthGrid(year, month) {
  const lead = new Date(year, month, 1).getDay()
  const days = new Date(year, month + 1, 0).getDate()
  const cells = Array(lead).fill(null)
  for (let d = 1; d <= days; d++) cells.push({ day: d, key: toKey(year, month, d) })
  while (cells.length % 7) cells.push(null)
  const weeks = []
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))
  return weeks
}

// KPI strip for the visible month.
export function monthStats(dayMap, year, month) {
  const prefix = `${year}-${pad(month + 1)}-`
  let pnl = 0, trades = 0, winDays = 0, loseDays = 0
  Object.entries(dayMap).forEach(([key, d]) => {
    if (!key.startsWith(prefix)) return
    pnl += d.pnl
    trades += d.count
    if (d.pnl > 0) winDays++
    else if (d.pnl < 0) loseDays++
  })
  return { pnl, trades, winDays, loseDays }
}

// "$6.1K" · "-$13.2K" · "$960" · "$1.2M" (no plus sign on profits, as in the reference)
export function fmtCompact(n) {
  const v = Number(n) || 0
  const abs = Math.abs(v)
  const sign = v < 0 ? '-' : ''
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(1)}M`
  if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(1)}K`
  return `${sign}$${Math.round(abs)}`
}

// "$15,478.68" · "-$9,289.53" (KPI card)
export function fmtMoney(n) {
  const v = Number(n) || 0
  const s = Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return `${v < 0 ? '-' : ''}$${s}`
}

// "Thursday, October 15"
export function fmtLongDate(key) {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
}

export const lotsLabel = t => {
  const s = t.size ?? t.quantity
  if (s == null || s === '') return null
  return `${s} ${Number(s) === 1 ? 'lot' : 'lots'}`
}