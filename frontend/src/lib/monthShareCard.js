// Monthly performance share card (portrait 1080×1350) drawn with Canvas 2D —
// same no-dependency approach as tradeShareCard.js. Opened from the dashboard's
// "This Month" share icon. Every figure comes from the user's real closed trades.

export const MONTH_CARD = { w: 1080, h: 1350 }

const FONT = 'Poppins, Inter, system-ui, sans-serif'
const GREEN = '#4ADE80', RED = '#F87171', PURPLE = '#A78BFA', WHITE = '#FFFFFF'
const MUTED = 'rgba(255,255,255,0.45)'
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December']

function compact(v) {
  const n = Number(v) || 0, a = Math.abs(n), s = n < 0 ? '-' : '+'
  if (a >= 1e6) return `${s}$${(a / 1e6).toFixed(1)}M`
  if (a >= 1e3) return `${s}$${(a / 1e3).toFixed(a >= 1e4 ? 0 : 1)}K`
  return `${s}$${Math.round(a)}`
}
const full = v => {
  const n = Number(v) || 0
  return `${n < 0 ? '-' : ''}$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r);         ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function loadLogo() {
  return new Promise(resolve => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = '/trado-logo.png'
  })
}

/** Month summary from closed trades. `monthKey` = 'YYYY-MM'. */
export function buildMonthSummary(trades, monthKey) {
  const [y, m] = monthKey.split('-').map(Number)
  const days = {}
  trades.forEach(t => {
    if (t.status !== 'closed' || !t.closed_at || t.closed_at.slice(0, 7) !== monthKey) return
    const d = Number(t.closed_at.slice(8, 10))
    days[d] = (days[d] || 0) + (t.pnl || 0)
  })
  const keys = Object.keys(days).map(Number)
  const net = keys.reduce((s, d) => s + days[d], 0)
  let best = null
  keys.forEach(d => { if (!best || days[d] > best.pnl) best = { day: d, pnl: days[d] } })

  const lead = new Date(y, m - 1, 1).getDay()
  const dim = new Date(y, m, 0).getDate()
  const cells = Array(lead).fill(null)
  for (let d = 1; d <= dim; d++) cells.push(d)
  while (cells.length % 7) cells.push(null)
  const weeks = []
  for (let i = 0; i < cells.length; i += 7) {
    const row = cells.slice(i, i + 7)
    weeks.push({ row, total: row.reduce((s, d) => s + (d && days[d] ? days[d] : 0), 0), traded: row.some(d => d && days[d] != null) })
  }
  return { year: y, monthIndex: m - 1, days, net, avgDaily: keys.length ? net / keys.length : 0, best, weeks, tradingDays: keys.length }
}

export async function renderMonthShareCard(canvas, trades, monthKey, userName = 'Trader') {
  const S = buildMonthSummary(trades, monthKey)
  const { w, h } = MONTH_CARD
  canvas.width = w; canvas.height = h
  const ctx = canvas.getContext('2d')
  try { await document.fonts?.ready } catch { /* fonts optional */ }
  const logo = await loadLogo()

  // Background + soft purple glow
  ctx.fillStyle = '#0B0A12'; ctx.fillRect(0, 0, w, h)
  const g = ctx.createRadialGradient(w * 0.2, 0, 0, w * 0.2, 0, w * 0.9)
  g.addColorStop(0, 'rgba(124,58,237,0.38)'); g.addColorStop(1, 'rgba(124,58,237,0)')
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h)

  const M = 70
  // Header
  if (logo) ctx.drawImage(logo, M, 64, 64, 64)
  ctx.textBaseline = 'middle'
  ctx.fillStyle = WHITE; ctx.font = `800 36px ${FONT}`; ctx.fillText('TRADO', M + 80, 88)
  ctx.fillStyle = PURPLE; ctx.font = `600 16px ${FONT}`; ctx.fillText('YOUR TRADING REPORT', M + 80, 118)

  // Month title + author
  ctx.textBaseline = 'alphabetic'
  const mName = MONTHS[S.monthIndex]
  // Shrink the title until "Month Year" fits left of the two stat cards (330px + margin)
  const maxTitleW = w - M * 2 - 330 - 30
  let titleSize = 76
  ctx.font = `800 ${titleSize}px ${FONT}`
  while (titleSize > 40 && ctx.measureText(`${mName} ${S.year}`).width > maxTitleW) {
    titleSize -= 2; ctx.font = `800 ${titleSize}px ${FONT}`
  }
  ctx.fillStyle = WHITE
  ctx.fillText(mName, M, 250)
  const mw = ctx.measureText(`${mName} `).width
  ctx.fillStyle = PURPLE; ctx.fillText(String(S.year), M + mw, 250)
  ctx.fillStyle = MUTED; ctx.font = `500 24px ${FONT}`; ctx.fillText(`by ${userName}`, M, 292)

  // Net P/L
  ctx.fillStyle = MUTED; ctx.font = `600 20px ${FONT}`; ctx.fillText('NET PROFIT / LOSS', M, 360)
  ctx.fillStyle = S.net >= 0 ? GREEN : RED; ctx.font = `800 84px ${FONT}`
  ctx.fillText(full(S.net), M, 450)
  const nw = ctx.measureText(full(S.net)).width
  ctx.fillStyle = MUTED; ctx.font = `600 24px ${FONT}`; ctx.fillText('USD', M + nw + 14, 450)

  // Avg daily + best day cards
  const cardX = w - M - 330
  const drawCard = (y, label, value, color, sub) => {
    ctx.fillStyle = 'rgba(255,255,255,0.05)'; rr(ctx, cardX, y, 330, 112, 20); ctx.fill()
    ctx.strokeStyle = 'rgba(255,255,255,0.10)'; ctx.lineWidth = 1.5; rr(ctx, cardX, y, 330, 112, 20); ctx.stroke()
    ctx.fillStyle = MUTED; ctx.font = `600 15px ${FONT}`; ctx.fillText(label, cardX + 24, y + 34)
    ctx.fillStyle = color; ctx.font = `800 36px ${FONT}`; ctx.fillText(value, cardX + 24, y + 78)
    if (sub) { ctx.fillStyle = MUTED; ctx.font = `500 15px ${FONT}`; ctx.fillText(sub, cardX + 24, y + 101) }
  }
  drawCard(140, 'AVG DAILY P/L', full(S.avgDaily), S.avgDaily >= 0 ? GREEN : RED)
  drawCard(272, 'BEST DAY', S.best ? `${S.best.pnl >= 0 ? '+' : ''}${full(S.best.pnl)}` : '—', GREEN,
           S.best ? `${mName.slice(0, 3)} ${S.best.day}` : '')

  // Calendar grid (7 days + WEEK column)
  const gx = M, gy = 520, gw = w - M * 2, cols = 8, gap = 10
  const cw = (gw - gap * (cols - 1)) / cols
  const ch = 118
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ;['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'WEEK'].forEach((d, i) => {
    ctx.fillStyle = PURPLE; ctx.font = `700 17px ${FONT}`
    ctx.fillText(d, gx + i * (cw + gap) + cw / 2, gy)
  })
  S.weeks.forEach((wk, r) => {
    const y = gy + 30 + r * (ch + gap)
    wk.row.forEach((d, c) => {
      const x = gx + c * (cw + gap)
      if (!d) return
      const pnl = S.days[d]
      const has = pnl != null
      ctx.fillStyle = !has ? 'rgba(255,255,255,0.04)' : pnl >= 0 ? 'rgba(34,197,94,0.28)' : 'rgba(239,68,68,0.26)'
      rr(ctx, x, y, cw, ch, 16); ctx.fill()
      if (has) { ctx.strokeStyle = pnl >= 0 ? 'rgba(74,222,128,0.55)' : 'rgba(248,113,113,0.5)'; ctx.lineWidth = 2; rr(ctx, x, y, cw, ch, 16); ctx.stroke() }
      ctx.fillStyle = has ? WHITE : 'rgba(255,255,255,0.5)'; ctx.font = `700 22px ${FONT}`
      ctx.fillText(String(d), x + cw / 2, y + (has ? 38 : ch / 2))
      if (has) { ctx.fillStyle = pnl >= 0 ? GREEN : RED; ctx.font = `700 19px ${FONT}`; ctx.fillText(compact(pnl), x + cw / 2, y + 78) }
    })
    // Week total
    const x = gx + 7 * (cw + gap)
    ctx.fillStyle = !wk.traded ? 'rgba(255,255,255,0.04)' : wk.total >= 0 ? 'rgba(34,197,94,0.22)' : 'rgba(239,68,68,0.22)'
    rr(ctx, x, y, cw, ch, 16); ctx.fill()
    ctx.fillStyle = MUTED; ctx.font = `600 14px ${FONT}`; ctx.fillText(`WEEK ${r + 1}`, x + cw / 2, y + 36)
    ctx.fillStyle = !wk.traded ? 'rgba(255,255,255,0.4)' : wk.total >= 0 ? GREEN : RED; ctx.font = `800 21px ${FONT}`
    ctx.fillText(wk.traded ? compact(wk.total) : '+$0', x + cw / 2, y + 76)
  })

  // Footer
  ctx.textAlign = 'left'
  const fy = h - 100
  ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(M, fy - 28); ctx.lineTo(w - M, fy - 28); ctx.stroke()
  if (logo) ctx.drawImage(logo, M, fy - 10, 52, 52)
  ctx.textBaseline = 'middle'
  ctx.fillStyle = WHITE; ctx.font = `800 26px ${FONT}`; ctx.fillText('trado', M + 68, fy + 6)
  ctx.fillStyle = MUTED; ctx.font = `500 16px ${FONT}`; ctx.fillText('Monthly performance', M + 68, fy + 34)
  ctx.textAlign = 'right'; ctx.fillStyle = PURPLE; ctx.font = `700 18px ${FONT}`
  ctx.fillText('Tracked with Trado', w - M, fy + 18)
}

export async function monthShareCardBlob(trades, monthKey, userName) {
  const canvas = document.createElement('canvas')
  await renderMonthShareCard(canvas, trades, monthKey, userName)
  return new Promise(resolve => canvas.toBlob(resolve, 'image/png', 1))
}