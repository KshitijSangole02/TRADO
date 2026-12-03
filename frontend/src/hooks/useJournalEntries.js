import { useState, useEffect, useCallback, useMemo } from 'react'
import { supabase } from '../lib/supabaseClient'

// Day-level journal entries (one per user per calendar day) — the data behind
// the calendar Journal. Keyed by 'YYYY-MM-DD' so the page can look a day up in
// O(1) when it paints the grid.
//
// Explicit column projection (no select('*')) to keep Supabase egress low.
const COLUMNS = 'id, entry_date, title, notes, emotions, lessons_learned, rating'

export function useJournalEntries(userId) {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [tableMissing, setTableMissing] = useState(false)

  const fetchEntries = useCallback(async () => {
    if (!userId) { setRows([]); setLoading(false); return }
    const { data, error } = await supabase
      .from('journal_day_entries')
      .select(COLUMNS)
      .eq('user_id', userId)
      .order('entry_date', { ascending: false })
      .limit(2000)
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
    const payload = {
      user_id: userId,
      entry_date: dateKey,
      title: fields.title?.trim() || null,
      notes: fields.notes?.trim() || null,
      emotions: fields.emotions?.trim() || null,
      lessons_learned: fields.lessons_learned?.trim() || null,
      rating: fields.rating,
    }
    const { data, error } = await supabase
      .from('journal_day_entries')
      .upsert(payload, { onConflict: 'user_id,entry_date' })
      .select(COLUMNS)
      .single()
    if (error) {
      const missing = error.code === '42P01' || error.code === 'PGRST205'
      return {
        ok: false,
        message: missing
          ? 'Journal table not found — run migration 004_journal_day_entries.sql in Supabase.'
          : error.message,
      }
    }
    setRows(prev => [data, ...prev.filter(r => r.entry_date !== dateKey)])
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
    return { ok: true }
  }, [userId])

  return { entries: byDate, loading, tableMissing, saveEntry, deleteEntry, refetch: fetchEntries }
}