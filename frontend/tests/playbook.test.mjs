// Run (repo root):  node --test frontend/tests/playbook.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { splitRules, aggregateRules, MAX_RULES_PER_LIST } from '../src/lib/playbook.js'

test('splitRules: one rule per line, bullets and numbering stripped, blanks dropped', () => {
  assert.deepEqual(splitRules('- Wait for close\n\n2) Risk 1% max\r\n• Journal every trade  '),
    ['Wait for close', 'Risk 1% max', 'Journal every trade'])
  assert.deepEqual(splitRules(null), [])
})

test('aggregateRules: repeats across days rank first, case/punctuation-insensitive, once per day', () => {
  const rows = [  // newest first
    { dos: 'Wait for close\nTake partials', donts: 'Revenge trade' },
    { dos: 'wait for close.\nwait for close', donts: null },
    { dos: 'Wait for close', donts: 'Move my stop\nRevenge trade!' },
  ]
  const { dos, donts } = aggregateRules(rows)
  assert.deepEqual(dos, [{ text: 'Wait for close', count: 3 }, { text: 'Take partials', count: 1 }])
  assert.deepEqual(donts, [{ text: 'Revenge trade', count: 2 }, { text: 'Move my stop', count: 1 }])
})

test('aggregateRules: ties go to the most recent, lists are capped, empty input is empty', () => {
  const rows = [{ dos: 'newer' }, { dos: 'older' }]
  assert.deepEqual(aggregateRules(rows).dos.map(r => r.text), ['newer', 'older'])
  const many = [{ dos: Array.from({ length: 40 }, (_, i) => `rule ${i}`).join('\n') }]
  assert.equal(aggregateRules(many).dos.length, MAX_RULES_PER_LIST)
  assert.deepEqual(aggregateRules([]), { dos: [], donts: [] })
})