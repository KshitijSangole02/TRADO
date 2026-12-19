// drawings.js uses Vite-style extensionless imports, so bundle first (from frontend/, after `npm install`):
//   npx esbuild tests/position.test.mjs --bundle --platform=node --format=esm "--define:import.meta.env.VITE_SUPABASE_URL=\"http://x.test\"" "--define:import.meta.env.VITE_SUPABASE_ANON_KEY=\"k\"" --define:import.meta.env={} --outfile=/tmp/position.test.bundle.mjs && node --test --test-force-exit /tmp/position.test.bundle.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { defaultStopDistance, defaultPosition, positionInfo } from '../src/lib/backtest/drawings.js'
import { getSpec } from '../src/lib/backtest/specs.js'
import { INSTRUMENTS } from '../src/lib/positionSizeData.js'

const bar = (t, o, h, l, c) => ({ time: t, open: o, high: h, low: l, close: c })

test('default stop = 3 × ATR(20) using true range, floor 0.05% of price', () => {
  // 25 flat-ish bars with a $4 range each, no gaps → ATR 4 → stop 12
  const bars = Array.from({ length: 25 }, (_, i) => bar(i * 300, 4400, 4402, 4398, 4400))
  assert.equal(defaultStopDistance(bars, 4400), 12)
  // a gap between bars counts (true range): previous close 4400, next bar trades 4410–4412 → TR 12, not 2
  const gapped = [bar(0, 4400, 4401, 4399, 4400), bar(300, 4411, 4412, 4410, 4411)]
  assert.equal(defaultStopDistance(gapped, 4400), 36)
  // tiny ranges → floor of 0.05 % of price
  const flat = Array.from({ length: 25 }, (_, i) => bar(i * 300, 100, 100.001, 100, 100))
  assert.ok(Math.abs(defaultStopDistance(flat, 100) - 0.05) < 1e-9)
  // no bars at all → still a sane number
  assert.ok(defaultStopDistance([], 4400) > 0)
})

test('defaultPosition: short has the stop above and the target 2× further below', () => {
  const bars = Array.from({ length: 25 }, (_, i) => bar(i * 300, 4400, 4402, 4398, 4400))
  const [entry, target, stop] = defaultPosition('short', { time: 24 * 300, price: 4400 }, bars, 300)
  assert.equal(stop.price - entry.price, 12)
  assert.equal(entry.price - target.price, 24)
})

test('XAUUSD stop is reported in pips (1 pip = $0.10): 9.81 of price = 98.1 pips', () => {
  const spec = getSpec('XAUUSD')
  assert.equal(spec.pipSize, 0.1)
  const d = { type: 'short', points: [{ time: 0, price: 4398.35 }, { time: 900, price: 4372.72 }, { time: 900, price: 4408.16 }], style: {} }
  const info = positionInfo(d, spec, 4390, undefined, 300)
  assert.ok(Math.abs(info.risk - 9.81) < 1e-9)
  assert.ok(Math.abs(info.riskPips - 98.1) < 1e-6)
  assert.ok(Math.abs(info.rewardPips - 256.3) < 1e-6)
})

test('one pip definition: the Position Size Calculator table agrees with the backtester specs', () => {
  const shared = ['XAUUSD', 'XAGUSD', 'EURUSD', 'GBPUSD', 'USDJPY', 'USDCHF', 'USDCAD', 'AUDUSD', 'NZDUSD', 'EURGBP', 'EURJPY', 'GBPJPY', 'EURAUD', 'GBPAUD', 'AUDJPY']
  for (const sym of shared) assert.equal(INSTRUMENTS[sym].pipSize, getSpec(sym).pipSize, `${sym} pip size differs`)
  // and the calculator's pip value is consistent with that pip: contract × pip size × price move of 1 pip (USD-quoted ones)
  assert.equal(getSpec('XAUUSD').contract * INSTRUMENTS.XAUUSD.pipSize, INSTRUMENTS.XAUUSD.pipValue)
  assert.equal(getSpec('XAGUSD').contract * INSTRUMENTS.XAGUSD.pipSize, INSTRUMENTS.XAGUSD.pipValue)
  assert.equal(getSpec('EURUSD').contract * INSTRUMENTS.EURUSD.pipSize, INSTRUMENTS.EURUSD.pipValue)
})