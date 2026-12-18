// Run (backend/):  node --test tests/traderRules.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import { sanitizeTraderRules, buildTraderRulesBlock, applyTraderRules } from '../services/traderRules.js'

test('no rules → prompts are untouched', () => {
  assert.equal(buildTraderRulesBlock(sanitizeTraderRules(undefined)), '')
  assert.equal(applyTraderRules('PROMPT', sanitizeTraderRules({ dos: [], donts: [] })), 'PROMPT')
})

test('sanitize: caps, flattens newlines/quotes, ignores junk', () => {
  const r = sanitizeTraderRules({
    dos: [{ text: 'Wait\nfor "close"', count: 500 }, 42, { text: '   ' }, ...Array.from({ length: 30 }, (_, i) => `r${i}`)],
    donts: 'not-an-array',
  })
  assert.equal(r.dos[0].text, "Wait for 'close'")
  assert.equal(r.dos[0].count, 99)
  assert.equal(r.dos.length, 12)
  assert.deepEqual(r.donts, [])
  assert.ok(sanitizeTraderRules({ dos: ['x'.repeat(999)] }).dos[0].text.length <= 160)
})

test('block lists Do and DON\'T, marks repeated rules, prepends to strings and arrays', () => {
  const rules = sanitizeTraderRules({ dos: [{ text: 'Wait for close', count: 3 }], donts: [{ text: 'Revenge trade', count: 1 }] })
  const block = buildTraderRulesBlock(rules)
  assert.match(block, /DO:\n- "Wait for close" \(written on 3 different days\)/)
  assert.match(block, /DON'T:\n- "Revenge trade"\n/)
  assert.ok(applyTraderRules('PROMPT', rules).endsWith('\n\nPROMPT'))
  const arr = applyTraderRules(['IMG', 'PROMPT'], rules)
  assert.equal(arr.length, 3); assert.equal(arr[0], block); assert.equal(arr[2], 'PROMPT')
})

// End to end: the playbook sent by the browser must reach the actual Gemini request on
// every AI route — except the chart-routing planner, which writes no coaching text.
test('every Gemini call carries the playbook (planner excluded)', async () => {
  process.env.GEMINI_API_KEY = 'test-key'
  const sent = []
  const realFetch = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    const u = String(url)
    if (!u.includes('generativelanguage.googleapis.com')) return realFetch(url, init)
    sent.push(String(init?.body || ''))
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"title":"t"}' }] }, finishReason: 'STOP' }] }),
      { status: 200, headers: { 'Content-Type': 'application/json' } })
  }
  const { default: router } = await import('../routes/ai.js')
  const app = express(); app.use(express.json()); app.use('/api/ai', router)
  const server = app.listen(0)
  const base = `http://127.0.0.1:${server.address().port}/api/ai`
  const traderRules = { dos: [{ text: 'Wait for the candle to close', count: 2 }], donts: [{ text: 'Revenge trade after a loss', count: 1 }] }
  const post = (path, body) => realFetch(`${base}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  try {
    await post('/chat', { message: 'hi', traderRules })
    await post('/patterns-narrate', { patterns: [{ id: 'p1', category: 'timing', facts: {} }], traderRules })
    await post('/weekly-narrative', { context: { rangeLabel: 'x', week: { totalPnl: 1, tradeCount: 3 }, delta: {}, grade: 'B' }, traderRules })
    assert.equal(sent.length, 3)
    for (const body of sent) {
      assert.match(body, /Wait for the candle to close/)
      assert.match(body, /Revenge trade after a loss/)
    }
    sent.length = 0
    await post('/coach-plan', { message: 'show pnl', traderRules })
    assert.equal(sent.length, 1)
    assert.doesNotMatch(sent[0], /Wait for the candle to close/)
    sent.length = 0
    await post('/chat', { message: 'hi' })            // no rules written yet → unchanged prompt
    assert.doesNotMatch(sent[0], /PLAYBOOK/)
  } finally { server.close(); globalThis.fetch = realFetch }
})