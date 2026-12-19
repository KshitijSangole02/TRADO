// Bundle first (from frontend/, after `npm install`):
//   npx esbuild tests/symbols.test.mjs --bundle --platform=node --format=esm "--define:import.meta.env.VITE_SUPABASE_URL=\"http://x.test\"" "--define:import.meta.env.VITE_SUPABASE_ANON_KEY=\"k\"" --define:import.meta.env={} --outfile=/tmp/symbols.test.bundle.mjs && node --test --test-force-exit /tmp/symbols.test.bundle.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { searchSymbols, feedFor } from '../src/lib/backtest/data.js'
import { getSpec, defaultSpread } from '../src/lib/backtest/specs.js'

test('NAS100 / NDXUSD, US30 and USOIL / WTI are searchable by every common name', () => {
  for (const q of ['NAS100', 'NDXUSD', 'ndx', 'US100']) assert.equal(searchSymbols(q)[0].symbol, 'NAS100', q)
  for (const q of ['US30', 'DJ30', 'dow']) assert.equal(searchSymbols(q)[0].symbol, 'US30', q)
  for (const q of ['USOIL', 'WTI', 'WTIUSD', 'xtiusd']) assert.equal(searchSymbols(q)[0].symbol, 'USOIL', q)
  assert.equal(searchSymbols('')[0].symbol, 'EURUSD')
  assert.deepEqual(searchSymbols('zzzz'), [])
})

test('every alias resolves to the store feed that the ingest tool writes', () => {
  assert.deepEqual(feedFor('NAS100'), { kind: 'store', symbol: 'NAS100' })
  assert.equal(feedFor('NDXUSD').symbol, 'NAS100')
  assert.equal(feedFor('DJ30').symbol, 'US30')
  assert.equal(feedFor('USOIL').symbol, 'WTIUSD')            // existing WTIUSD store folder is reused
  assert.equal(feedFor('WTIUSD').symbol, 'WTIUSD')           // old sessions keep working
  assert.equal(feedFor('GOLD').symbol, 'XAUUSD')
  assert.equal(feedFor('BTCUSDT').kind, 'crypto')
  assert.equal(feedFor('FOOBAR'), null)
})

test('indices are priced in points ($1 per point per lot), not mistaken for forex', () => {
  for (const s of ['NAS100', 'NDXUSD', 'US30']) {
    const spec = getSpec(s)
    assert.equal(spec.kind, 'index'); assert.equal(spec.pipSize, 1); assert.equal(spec.contract, 1)
  }
  assert.equal(getSpec('USOIL').kind, 'energy')
  assert.equal(getSpec('EURUSD').kind, 'forex')
})

test('default spread follows Dukascopy levels, in price units', () => {
  assert.ok(Math.abs(defaultSpread('EURUSD') - 0.000035) < 1e-12)
  assert.ok(Math.abs(defaultSpread('XAUUSD') - 0.35) < 1e-12)
  assert.equal(defaultSpread('NAS100'), 1.5)
  assert.equal(defaultSpread('NDXUSD'), 1.5)
  assert.equal(defaultSpread('US30'), 3)
  assert.equal(defaultSpread('USOIL'), 0.04)
  assert.equal(defaultSpread('BTCUSDT'), 0)
})