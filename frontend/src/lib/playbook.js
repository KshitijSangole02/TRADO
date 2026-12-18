// Pure helpers for the trader's personal playbook — the Do's and Don'ts they
// write in the Journal. No Supabase / browser access here so it can be unit
// tested under plain Node (see frontend/tests/playbook.test.mjs).

export const MAX_RULES_PER_LIST = 12   // what the AI is ever shown, per list
export const MAX_RULE_CHARS = 160

// One rule per line. Strips pasted bullets / numbering ("- ", "• ", "1. ", "2) ").
export function splitRules(text) {
  return String(text || '')
    .split(/\r?\n/)
    .map(line => line.replace(/^\s*(?:[-*•·]+|\d+[.)])\s*/, '').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
}

const keyOf = text => text.toLowerCase().replace(/[.!\s]+$/g, '')

// rows: journal day entries, NEWEST FIRST, each { dos, donts } (free text).
// → { dos: [{ text, count }], donts: [{ text, count }] }
// `count` = on how many different days the trader wrote the same rule. A rule
// they keep rewriting is one they keep needing, so those rank first; ties go
// to the most recently written.
export function aggregateRules(rows = []) {
  const build = field => {
    const seen = new Map()
    rows.forEach((row, i) => {
      const inThisEntry = new Set()
      splitRules(row?.[field]).forEach(raw => {
        const text = raw.slice(0, MAX_RULE_CHARS)
        const key = keyOf(text)
        if (!key || inThisEntry.has(key)) return        // same rule twice in one day counts once
        inThisEntry.add(key)
        const cur = seen.get(key)
        if (cur) cur.count += 1
        else seen.set(key, { text, count: 1, recency: i })
      })
    })
    return [...seen.values()]
      .sort((a, b) => b.count - a.count || a.recency - b.recency)
      .slice(0, MAX_RULES_PER_LIST)
      .map(({ text, count }) => ({ text, count }))
  }
  return { dos: build('dos'), donts: build('donts') }
}

export const EMPTY_RULES = Object.freeze({ dos: [], donts: [] })