import { supabase } from './supabaseClient'
import { aggregateRules, EMPTY_RULES } from './playbook'

// The trader's personal playbook (Do's & Don'ts from the Journal) as every AI
// request carries it. Rules are read from the journal entries, cached for a few
// minutes (they change rarely — keeps Supabase egress negligible) and dropped
// the moment the Journal saves or clears an entry.

const MAX_ROWS = 120                // most recent journal days that have rules
const TTL_MS = 5 * 60_000
const RETRY_MS = 30_000             // after a failed read (e.g. migration 005 not run yet)

let gen = 0                         // bumped by invalidate so a stale in-flight read can't repopulate the cache
let cache = { uid: null, until: 0, rules: EMPTY_RULES, promise: null }

export function invalidateTraderRules() {
  gen += 1
  cache = { uid: null, until: 0, rules: EMPTY_RULES, promise: null }
}

export async function getTraderRules() {
  try {
    const { data: { session } } = await supabase.auth.getSession()
    const uid = session?.user?.id
    if (!uid) return EMPTY_RULES
    if (cache.uid === uid) {
      if (cache.promise) return cache.promise
      if (Date.now() < cache.until) return cache.rules
    }

    const myGen = gen
    const promise = (async () => {
      const { data, error } = await supabase
        .from('journal_day_entries')
        .select('entry_date, dos, donts')
        .eq('user_id', uid)
        .or('dos.not.is.null,donts.not.is.null')
        .order('entry_date', { ascending: false })
        .limit(MAX_ROWS)
      const rules = error ? EMPTY_RULES : aggregateRules(data || [])
      if (myGen === gen) cache = { uid, until: Date.now() + (error ? RETRY_MS : TTL_MS), rules, promise: null }
      return rules
    })().catch(() => {
      if (myGen === gen) cache = { uid, until: Date.now() + RETRY_MS, rules: EMPTY_RULES, promise: null }
      return EMPTY_RULES
    })
    cache = { uid, until: 0, rules: EMPTY_RULES, promise }
    return promise
  } catch {
    return EMPTY_RULES
  }
}

// Adds `traderRules` to a JSON request body. Anything that isn't a JSON object
// body (or when the trader hasn't written any rules yet) is passed through untouched.
export async function withTraderRules(init = {}) {
  try {
    if (typeof init.body !== 'string') return init
    const body = JSON.parse(init.body)
    if (!body || typeof body !== 'object' || Array.isArray(body) || body.traderRules) return init
    const rules = await getTraderRules()
    if (!rules.dos.length && !rules.donts.length) return init
    return { ...init, body: JSON.stringify({ ...body, traderRules: rules }) }
  } catch {
    return init
  }
}

// Drop-in replacement for fetch() on every /api/ai/* call, so Trado AI sees the
// trader's own Do's & Don'ts wherever it speaks.
export async function aiFetch(url, init) {
  return fetch(url, await withTraderRules(init))
}