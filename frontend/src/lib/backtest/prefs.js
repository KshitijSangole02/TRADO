// ─────────────────────────────────────────────────────────────────────────
// Backtesting — chart preferences that are kept for good.
//
// Everything the user customises on the backtest chart (Chart Settings, settings / chart / drawing
// templates, the last style used for each drawing tool, custom colours, favourite timeframes, emoji)
// is written to localStorage immediately AND mirrored to the account (table `backtest_prefs`), so it
// is the same on every browser and device and survives clearing site data.
//
// It goes back to the defaults only when the user disconnects their MT5 account (`resetPrefs`).
// If the table is not there yet (migration not run) everything keeps working from localStorage.
// ─────────────────────────────────────────────────────────────────────────
import { supabase } from '../supabaseClient'

/** localStorage keys that make up the synced preferences. Panel sizes stay per-device on purpose. */
export const PREF_KEYS = [
  'trado_bt_settings', 'trado_bt_settings_templates', 'trado_bt_chart_templates',
  'trado_bt_drawing_templates', 'trado_bt_drawing_last',
  'trado_bt_custom_colors', 'trado_bt_fav_tfs', 'trado_bt_custom_tfs', 'trado_bt_emoji', 'trado_bt_recent_emoji',
  'trado_bt_fav_tools', 'trado_bt_fav_bar',
]
const DIRTY = 'trado_bt_prefs_dirty'
export const PREFS_EVENT = 'trado-bt-prefs'

let userId = null
let timer = null
let hydrating = null

const emit = () => { try { window.dispatchEvent(new Event(PREFS_EVENT)) } catch { /* no window */ } }

export function readPref(key, fallback) {
  try { const raw = localStorage.getItem(key); return raw == null ? fallback : JSON.parse(raw) } catch { return fallback }
}

/** Save a preference locally and queue the upload. */
export function writePref(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* private mode */ }
  if (PREF_KEYS.includes(key)) {
    try { localStorage.setItem(DIRTY, '1') } catch { /* private mode */ }
    queuePush()
  }
}

const collect = () => {
  const out = {}
  for (const k of PREF_KEYS) { const raw = localStorage.getItem(k); if (raw != null) { try { out[k] = JSON.parse(raw) } catch { /* skip */ } } }
  return out
}

function queuePush() {
  if (!userId) return
  clearTimeout(timer)
  timer = setTimeout(pushNow, 900)
}

export async function pushNow() {
  clearTimeout(timer)
  if (!userId) return false
  try {
    const { error } = await supabase.from('backtest_prefs').upsert({ user_id: userId, prefs: collect(), updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
    if (error) return false
    localStorage.removeItem(DIRTY)
    return true
  } catch { return false }
}

/**
 * Called once the user is known. The account's saved preferences are loaded into this browser; a browser
 * that has changes the account has not seen yet (offline, or first run after this feature shipped) uploads them instead.
 */
export function hydratePrefs(uid) {
  if (!uid) return Promise.resolve()
  userId = uid
  if (hydrating?.uid === uid) return hydrating.p
  const p = (async () => {
    try {
      const { data, error } = await supabase.from('backtest_prefs').select('prefs').eq('user_id', uid).maybeSingle()
      if (error) return                                           // table missing / offline → stay on the local copy
      const local = collect()
      const hasLocal = Object.keys(local).length > 0
      if (!data) { if (hasLocal) await pushNow(); return }       // first time: upload what this browser already has
      if (localStorage.getItem(DIRTY)) { await pushNow(); return }   // unsent local edits win
      const remote = data.prefs || {}
      for (const k of PREF_KEYS) {
        if (k in remote) { try { localStorage.setItem(k, JSON.stringify(remote[k])) } catch { /* ignore */ } }
      }
      emit()
    } catch { /* offline — fine */ }
  })()
  hydrating = { uid, p }
  return p
}

/** Back to the defaults: this browser and the account. Used when the MT5 account is disconnected. */
export async function resetPrefs(uid = userId) {
  clearTimeout(timer)
  for (const k of PREF_KEYS) { try { localStorage.removeItem(k) } catch { /* ignore */ } }
  try { localStorage.removeItem(DIRTY) } catch { /* ignore */ }
  hydrating = null
  if (uid) { try { await supabase.from('backtest_prefs').delete().eq('user_id', uid) } catch { /* ignore */ } }
  emit()
}

// ── the last style used for each drawing tool ────────────────────────────
// TradingView remembers the look of the last drawing you changed and gives it to the next one of that
// tool; "Save as default" in the template menu is the starting point underneath that.
const LAST = 'trado_bt_drawing_last', TPL = 'trado_bt_drawing_templates'

export const stickyStyleFor = (type) => ({ ...(readPref(TPL, {})[type] || {}), ...(readPref(LAST, {})[type] || {}) })

export function rememberStyle(type, style) {
  if (!type || !style) return
  const all = readPref(LAST, {})
  all[type] = { ...style }
  writePref(LAST, all)
}