import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { supabase } from '../lib/supabaseClient'
import { invalidateTraderRules } from '../lib/traderRules'

// Day-level journal entries (one per user per calendar day) — the data behind
// the calendar Journal. Keyed by 'YYYY-MM-DD' so the page can look a day up in
// O(1) when it paints the grid.
//
// Explicit column projection (no select('*')) to keep Supabase egress low.
//
// `notes` is no longer part of the journal form, so it is neither read nor
// written here — any older note stays untouched in the table.
// `dos` / `donts` come from migration 005; until it has been run the hook falls
// back to BASE_COLUMNS so the calendar keeps working.
const BASE_COLUMNS = 'id, entry_date, title, emotions, lessons_learned, rating'
const COLUMNS = `${BASE_COLUMNS}, dos, donts`

// 42703 = Postgres "column does not exist", PGRST204 = PostgREST's schema-cache version of it.
const isMissingColumn = err => !!err && (err.code === '42703' || err.code === 'PGRST204' || /column .* does not exist/i.test(err.message || ''))

export function useJournalEntries(userId) {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [tableMissing, setTableMissing] = useState(false)
  const [rulesColumnsMissing, setRulesColumnsMissing] = useState(false)
  const rulesColumnsMissingRef = useRef(false)

  const fetchEntries = useCallback(async () => {
    if (!userId) { setRows([]); setLoading(false); return }
    const read = cols => supabase
      .from('journal_day_entries')
      .select(cols)
      .eq('user_id', userId)
      .order('entry_date', { ascending: false })
      .limit(2000)
    let { data, error } = await read(rulesColumnsMissingRef.current ? BASE_COLUMNS : COLUMNS)
    if (isMissingColumn(error)) {
      // Migration 005 (Do's & Don'ts columns) hasn't been run — keep the journal usable without them.
      rulesColumnsMissingRef.current = true
      setRulesColumnsMissing(true)
      ;({ data, error } = await read(BASE_COLUMNS))
    } else if (!error && rulesColumnsMissingRef.current) {
      rulesColumnsMissingRef.current = false
      setRulesColumnsMissing(false)
    }
    if (error) {
      // 42P01 / PGRST205 = relation not found → migration 004 hasn't been run yet.
      setTableMissing(error.code === '42P01' || error.code === 'PGRST205')
      setRows([])
    } else {
      setTableMissing(false)
      setRows(data || [])
    }
    setLoading(false)
  }, [userId])

  useEffect(() => { fetchEntries() }, [fetchEntries])

  const byDate = useMemo(() => {
    const m = {}
    rows.forEach(r => { m[r.entry_date] = r })
    return m
  }, [rows])

  // Insert-or-update the entry for one day. Returns { ok, message? }.
  const saveEntry = useCallback(async (dateKey, fields) => {
    if (!userId) return { ok: false, message: 'Not signed in.' }
    const dos = fields.dos?.trim() || null
    const donts = fields.donts?.trim() || null
    const RULES_MIGRATION_MSG = "Do's & Don'ts can't be saved yet — run migration 005_journal_dos_donts.sql in Supabase."
    // Never silently drop what the trader typed.
    if (rulesColumnsMissingRef.current && (dos || donts)) return { ok: false, message: RULES_MIGRATION_MSG }

    const payload = {
      user_id: userId,
      entry_date: dateKey,
      title: fields.title?.trim() || null,
      emotions: fields.emotions?.trim() || null,
      lessons_learned: fields.lessons_learned?.trim() || null,
      rating: fields.rating,
      ...(rulesColumnsMissingRef.current ? {} : { dos, donts }),
    }
    const { data, error } = await supabase
      .from('journal_day_entries')
      .upsert(payload, { onConflict: 'user_id,entry_date' })
      .select(rulesColumnsMissingRef.current ? BASE_COLUMNS : COLUMNS)
      .single()
    if (error) {
      const missing = error.code === '42P01' || error.code === 'PGRST205'
      return {
        ok: false,
        message: missing
          ? 'Journal table not found — run migration 004_journal_day_entries.sql in Supabase.'
          : isMissingColumn(error) ? RULES_MIGRATION_MSG : error.message,
      }
    }
    setRows(prev => [data, ...prev.filter(r => r.entry_date !== dateKey)])
    invalidateTraderRules()   // Trado AI picks up the new Do's & Don'ts on its very next request
    return { ok: true, entry: data }
  }, [userId])

  // Remove a day's entry. Chains .select() and checks for an empty result:
  // a missing RLS DELETE policy makes .delete() return no error while matching
  // zero rows, which would otherwise look like success.
  const deleteEntry = useCallback(async (dateKey) => {
    if (!userId) return { ok: false, message: 'Not signed in.' }
    const { data, error } = await supabase
      .from('journal_day_entries')
      .delete()
      .eq('user_id', userId)
      .eq('entry_date', dateKey)
      .select('id')
    if (error) return { ok: false, message: error.message }
    if (!data || data.length === 0) return { ok: false, message: 'Could not remove the entry (no matching row).' }
    setRows(prev => prev.filter(r => r.entry_date !== dateKey))
    invalidateTraderRules()
    return { ok: true }
  }, [userId])

  return { entries: byDate, loading, tableMissing, rulesColumnsMissing, saveEntry, deleteEntry, refetch: fetchEntries }
}