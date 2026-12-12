import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Sparkles, RefreshCw, Loader2, TrendingUp, TrendingDown, Minus, WifiOff, Target, ShieldCheck, Lightbulb } from 'lucide-react'
import { api } from '../../lib/api'
import { analyseSession, factsForAI, gradeColor, MIN_FOR_SCORE } from '../../lib/backtest/aiAnalysis'
import { fmtFactor } from '../../lib/backtest/stats'

const cacheKey = (id) => `trado_bt_ai_${id}`
const readCache = (id, signature) => {
  try { const c = JSON.parse(sessionStorage.getItem(cacheKey(id)) || 'null'); return c && c.signature === signature ? c : null } catch { return null }
}
const writeCache = (id, entry) => { try { sessionStorage.setItem(cacheKey(id), JSON.stringify(entry)) } catch { /* private mode */ } }

const SEV = {
  high:     { color: '#F97316', label: 'HIGH' },
  medium:   { color: '#EAB308', label: 'MEDIUM' },
  low:      { color: '#F59E0B', label: 'LOW' },
  positive: { color: '#22C55E', label: 'GOOD' },
  info:     { color: '#A78BFA', label: 'INFO' },
}
const PARTS = [['edge', 'Edge'], ['risk', 'Risk control'], ['discipline', 'Discipline'], ['consistency', 'Consistency']]

function Ring({ value, grade, size = 74 }) {
  const color = gradeColor(grade)
  const r = size / 2 - 5, c = 2 * Math.PI * r, v = Math.max(0, Math.min(100, value))
  return (
    <div className="relative flex-shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth="6" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth="6" strokeLinecap="round"
                strokeDasharray={`${(v / 100) * c} ${c}`} style={{ transition: 'stroke-dasharray .5s ease' }} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span className="text-[20px] font-black tabular-nums" style={{ color: 'var(--text-primary)' }}>{value}</span>
        <span className="text-[10px] font-bold mt-1" style={{ color }}>GRADE {grade}</span>
      </div>
    </div>
  )
}

function Spark({ points, color, height = 44 }) {
  if (points.length < 2) return null
  const w = 240, pad = 3
  const lo = Math.min(...points), hi = Math.max(...points), span = Math.max(1, hi - lo)
  const xy = points.map((p, i) => [pad + (i / (points.length - 1)) * (w - pad * 2), pad + (1 - (p - lo) / span) * (height - pad * 2)])
  const line = xy.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
  const col = color || (points[points.length - 1] >= points[0] ? '#22C55E' : '#F43F5E')
  return (
    <svg viewBox={`0 0 ${w} ${height}`} className="w-full" style={{ height }} preserveAspectRatio="none">
      <defs>
        <linearGradient id="btai-spark" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={col} stopOpacity="0.28" /><stop offset="100%" stopColor={col} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={`${pad},${height} ${line} ${w - pad},${height}`} fill="url(#btai-spark)" />
      <polyline points={line} fill="none" stroke={col} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <circle cx={xy[xy.length - 1][0]} cy={xy[xy.length - 1][1]} r="2.6" fill={col} />
    </svg>
  )
}

const Bar = ({ pct, color = 'var(--gradient-primary)' }) => (
  <div className="h-[5px] rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.07)' }}>
    <div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, pct))}%`, background: color, transition: 'width .4s ease' }} />
  </div>
)

const Sub = ({ children, right }) => (
  <div className="flex items-center justify-between mb-2">
    <span className="text-[10px] font-bold tracking-wider uppercase" style={{ color: 'var(--text-muted)' }}>{children}</span>
    {right}
  </div>
)

function Bullets({ icon: Icon, color, title, items }) {
  if (!items?.length) return null
  return (
    <div className="mt-3">
      <p className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider mb-1.5" style={{ color }}><Icon size={12} />{title}</p>
      <ul className="space-y-1.5">
        {items.map((t, i) => (
          <li key={i} className="flex gap-2 text-[12px] leading-snug" style={{ color: 'var(--text-secondary)' }}>
            <span className="mt-[6px] w-1 h-1 rounded-full flex-shrink-0" style={{ background: color }} />{t}
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * AI Analysis for a backtesting session — sits below "Session settings" on the session overview page.
 * Everything numeric is computed deterministically (lib/backtest/aiAnalysis.js); Gemini only writes
 * the coaching text around those facts, and the card still works (scores, progress, notes) without it.
 * A successful AI reply is kept for the browser tab, so revisiting the page doesn't spend another AI call.
 */
export default function BacktestAIPanel({ session, spec, trades, replayProgress, openCount }) {
  const analysis = useMemo(
    () => analyseSession({ trades, startBalance: Number(session?.start_balance) || 0, spec, replayProgress, openCount }),
    [trades, session?.start_balance, spec, replayProgress, openCount])
  const { n, score, flags, timeline, trend, form, progress, discipline, sample } = analysis

  const signature = useMemo(() => trades.map(t => `${t.id}:${t.pnl}`).join('|'), [trades])
  const [ai, setAi] = useState(() => (session?.id ? readCache(session.id, signature) : null))   // { data, signature }
  const [loading, setLoading] = useState(false)
  const inflight = useRef(0)
  const latest = useRef({})
  latest.current = { analysis, session, signature }

  const run = useCallback(async () => {
    const { analysis: a, session: s, signature: sig } = latest.current
    if (a.n < MIN_FOR_SCORE) return
    const ticket = ++inflight.current
    setLoading(true)
    try {
      const facts = factsForAI(a, { symbol: s?.symbol, strategy: s?.strategy, sessionName: s?.name })
      const data = await api.post('/ai/backtest-analysis', { facts })
      if (ticket !== inflight.current) return
      const entry = { data, signature: sig }
      setAi(entry)
      if (data?.aiAvailable && s?.id) writeCache(s.id, entry)
    } catch (e) {
      if (ticket === inflight.current) setAi({ data: { aiAvailable: false, message: e.message || 'Could not reach the AI service.' }, signature: sig })
    } finally {
      if (ticket === inflight.current) setLoading(false)
    }
  }, [])

  // write the AI text once when the page opens (or when the trades change), unless a cached copy matches
  useEffect(() => {
    if (n < MIN_FOR_SCORE || ai?.signature === signature) return
    const cached = session?.id ? readCache(session.id, signature) : null
    if (cached) { setAi(cached); return }
    const t = setTimeout(run, 400)
    return () => clearTimeout(t)
  }, [n, signature, ai, run, session?.id])

  const data = ai?.data
  const ok = data?.aiAvailable
  const TrendIcon = trend?.direction === 'improving' ? TrendingUp : trend?.direction === 'declining' ? TrendingDown : Minus
  const trendColor = trend?.direction === 'improving' ? '#22C55E' : trend?.direction === 'declining' ? '#F43F5E' : '#A78BFA'

  return (
    <section className="rounded-2xl p-5 min-w-0" style={{ background: '#0F0F12', border: '1px solid var(--border-subtle)' }}>
      <header className="flex items-start justify-between gap-3 mb-4">
        <div>
          <h2 className="flex items-center gap-2 text-[12px] font-bold tracking-wider uppercase" style={{ color: 'var(--text-primary)' }}>
            <Sparkles size={14} style={{ color: 'var(--accent-purple-light)' }} />AI analysis
          </h2>
          <p className="text-[11px] mt-1.5" style={{ color: 'var(--text-muted)' }}>How this backtest is going — scored from your closed trades, explained by AI.</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[10.5px] font-semibold px-2 py-1 rounded-md" style={{ color: sample.color, background: `${sample.color}1F` }}>{n} trade{n === 1 ? '' : 's'} · {sample.label}</span>
          <button type="button" title="Refresh AI analysis" onClick={run} disabled={n < MIN_FOR_SCORE || loading}
                  className="h-7 w-7 flex items-center justify-center rounded-md hover:bg-white/10 disabled:opacity-35" style={{ color: 'var(--text-muted)', border: '1px solid var(--border-subtle)' }}>
            {loading ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
          </button>
        </div>
      </header>

      {!score && (
        <div className="rounded-xl p-5 max-w-xl" style={{ background: 'rgba(139,92,246,0.07)', border: '1px solid rgba(139,92,246,0.2)' }}>
          <p className="text-[13.5px] font-semibold mb-1" style={{ color: 'var(--text-primary)' }}>Close {MIN_FOR_SCORE} trades to unlock your analysis</p>
          <p className="text-[12px] leading-relaxed mb-3" style={{ color: 'var(--text-muted)' }}>
            Your score, progress and AI coaching appear once there are enough closed trades to say something honest about them.
          </p>
          <Bar pct={(n / MIN_FOR_SCORE) * 100} />
          <p className="text-[11px] mt-1.5 tabular-nums" style={{ color: 'var(--text-muted)' }}>{n} / {MIN_FOR_SCORE} closed trades</p>
        </div>
      )}

      {score && (
        <div className="grid xl:grid-cols-3 gap-4">
          {/* score + progress */}
          <div className="rounded-xl p-4 min-w-0" style={{ background: 'rgba(255,255,255,0.025)', border: '1px solid rgba(255,255,255,0.04)' }}>
            <div className="flex items-center gap-4">
              <Ring value={score.total} grade={score.grade} size={88} />
              <div className="flex-1 min-w-0 space-y-2.5">
                {PARTS.map(([k, label]) => (
                  <div key={k}>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>{label}</span>
                      <span className="text-[11px] font-semibold tabular-nums" style={{ color: 'var(--text-secondary)' }}>{Math.round(score.parts[k])}/25</span>
                    </div>
                    <Bar pct={(score.parts[k] / 25) * 100} color={gradeColor(score.parts[k] >= 20 ? 'A' : score.parts[k] >= 15 ? 'B' : score.parts[k] >= 10 ? 'C' : 'F')} />
                  </div>
                ))}
              </div>
            </div>
            {n < 10 && <p className="text-[11px] mt-3" style={{ color: '#F59E0B' }}>Early read — only {n} trades so far, so treat the score as tentative.</p>}

            <div className="mt-5 space-y-3.5">
              <Sub>Progress</Sub>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>Session replayed</span>
                  <span className="text-[11.5px] font-semibold tabular-nums" style={{ color: 'var(--text-secondary)' }}>{Math.round(progress.replay * 100)}%</span>
                </div>
                <Bar pct={progress.replay * 100} />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>Toward a meaningful sample</span>
                  <span className="text-[11.5px] font-semibold tabular-nums" style={{ color: 'var(--text-secondary)' }}>{Math.min(n, progress.milestone)} / {progress.milestone} trades</span>
                </div>
                <Bar pct={progress.toMilestone * 100} color={progress.toMilestone >= 1 ? '#22C55E' : 'var(--gradient-primary)'} />
              </div>
            </div>
          </div>

          {/* AI coach */}
          <div className="rounded-xl p-4 min-w-0" style={{ background: 'var(--bg-primary)', border: '1px solid var(--border-subtle)' }}>
            <Sub>AI coach</Sub>
            {!ai && <div className="flex items-center gap-2 text-[12.5px]" style={{ color: 'var(--text-muted)' }}><Loader2 size={14} className="animate-spin" /> Reading your trades…</div>}
            {ai && !ok && (
              <div className="flex items-start gap-2 text-[12px] leading-relaxed" style={{ color: '#F59E0B' }}>
                <WifiOff size={14} className="flex-shrink-0 mt-0.5" />
                <span>AI coaching is unavailable right now — the score, progress and notes are still calculated from your trades.{data?.message ? <span style={{ color: 'var(--text-muted)' }}> ({data.message})</span> : null}</span>
              </div>
            )}
            {ok && (<>
              {data.headline && <p className="text-[15px] font-bold leading-snug mb-1.5" style={{ color: 'var(--text-primary)' }}>{data.headline}</p>}
              {data.summary && <p className="text-[12.5px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>{data.summary}</p>}
              <Bullets icon={ShieldCheck} color="#22C55E" title="Working well" items={data.strengths} />
              <Bullets icon={Target} color="#F97316" title="To improve" items={data.improvements} />
              <Bullets icon={Lightbulb} color="#A78BFA" title="Next steps" items={data.nextSteps} />
            </>)}
          </div>

          {/* trend + discipline + notes */}
          <div className="rounded-xl p-4 min-w-0" style={{ background: 'rgba(255,255,255,0.025)', border: '1px solid rgba(255,255,255,0.04)' }}>
            {timeline.length >= 2 && (
              <div className="mb-4">
                <div className="flex items-center justify-between mb-1.5">
                  <Sub>Score after each trade</Sub>
                  {trend && (
                    <span className="flex items-center gap-1 text-[10.5px] font-bold uppercase tracking-wide mb-2" style={{ color: trendColor }}>
                      <TrendIcon size={12} />{trend.direction}{trend.scoreChange ? ` (${trend.scoreChange > 0 ? '+' : ''}${trend.scoreChange})` : ''}
                    </span>
                  )}
                </div>
                <Spark points={timeline.map(p => p.score)} color={trend ? trendColor : undefined} height={56} />
              </div>
            )}

            {trend && (
              <div className="grid grid-cols-3 gap-x-2 gap-y-1 text-[11.5px] tabular-nums mb-4">
                <span />
                <span className="text-right font-semibold" style={{ color: 'var(--text-muted)' }}>First {trend.firstHalf.trades}</span>
                <span className="text-right font-semibold" style={{ color: 'var(--text-muted)' }}>Latest {trend.latestHalf.trades}</span>
                {[['Win rate', (h) => `${h.winRate.toFixed(0)}%`], ['Profit factor', (h) => fmtFactor(h.profitFactor)]].map(([label, f]) => (
                  <div key={label} className="contents">
                    <span style={{ color: 'var(--text-muted)' }}>{label}</span>
                    <span className="text-right" style={{ color: 'var(--text-secondary)' }}>{f(trend.firstHalf)}</span>
                    <span className="text-right font-semibold" style={{ color: 'var(--text-primary)' }}>{f(trend.latestHalf)}</span>
                  </div>
                ))}
              </div>
            )}

            {form.length > 0 && (
              <div className="mb-4">
                <Sub>Last {form.length} trades</Sub>
                <div className="flex gap-1">
                  {form.map((r, i) => (
                    <span key={i} className="flex-1 h-5 rounded flex items-center justify-center text-[9.5px] font-bold"
                          style={{ background: r === 'W' ? 'rgba(34,197,94,0.18)' : r === 'L' ? 'rgba(244,63,94,0.18)' : 'rgba(255,255,255,0.06)', color: r === 'W' ? '#22C55E' : r === 'L' ? '#F43F5E' : 'var(--text-muted)' }}>{r}</span>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-3 gap-2 mb-4">
              {[
                ['Stop loss used', `${discipline.slUsePct.toFixed(0)}%`],
                ['Planned R:R', discipline.plannedRR != null ? `1 : ${discipline.plannedRR.toFixed(2)}` : '—'],
                ['Avg R', discipline.avgR != null ? `${discipline.avgR >= 0 ? '+' : ''}${discipline.avgR.toFixed(2)}R` : '—'],
              ].map(([k, v]) => (
                <div key={k} className="rounded-lg px-2 py-2 text-center" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.05)' }}>
                  <p className="text-[13px] font-bold tabular-nums" style={{ color: 'var(--text-primary)' }}>{v}</p>
                  <p className="text-[9.5px] mt-0.5" style={{ color: 'var(--text-muted)' }}>{k}</p>
                </div>
              ))}
            </div>

            {flags.length > 0 && (<>
              <Sub>What the numbers show</Sub>
              <div className="space-y-2">
                {flags.map(f => {
                  const sv = SEV[f.severity] || SEV.info
                  return (
                    <div key={f.id} className="rounded-lg px-3 py-2.5" style={{ background: `${sv.color}0D`, border: `1px solid ${sv.color}30` }}>
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className="text-[9px] font-bold tracking-wider px-1.5 py-0.5 rounded" style={{ color: sv.color, background: `${sv.color}22` }}>{sv.label}</span>
                        <span className="text-[12px] font-semibold" style={{ color: 'var(--text-primary)' }}>{f.title}</span>
                      </div>
                      <p className="text-[11.5px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>{f.text}</p>
                    </div>
                  )
                })}
              </div>
            </>)}
          </div>
        </div>
      )}

      {score && <p className="text-[10.5px] leading-snug mt-4" style={{ color: 'var(--text-muted)' }}>
        Scores and flags are calculated from your closed trades; AI only explains them. Backtest results are not a prediction of live performance.
      </p>}
    </section>
  )
}