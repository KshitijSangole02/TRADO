// ─── StableClock ─────────────────────────────────────────────────────────────
// Renders a live time string ("01:29:54 PM" / "13:29:54") so that its width
// NEVER changes from one second to the next.
//
// Why: the Topbar re-renders the clock every second. `tabular-nums` only works
// if the font ships a tabular-figure feature, and Poppins does not — so narrow
// digits ("1") made the clock pill shrink/grow every tick, and because the
// right-hand cluster is right-aligned, every control to the LEFT of the clock
// (+, theme toggle, account switcher) slid sideways with it.
//
// Fix: every digit sits in its own fixed-width cell (1ch = the width of "0"),
// colons get a fixed cell, and AM/PM gets a fixed-width slot. The pill's width
// is therefore identical at every second, in any font, in 12h and 24h mode.
const digitCell = {
  display: 'inline-block', width: '1ch', textAlign: 'center', flexShrink: 0,
}
const sepCell = {
  display: 'inline-block', width: '0.5ch', textAlign: 'center', flexShrink: 0,
}

export default function StableClock({ text, className, style }) {
  // Split "01:29:54 PM" → time part + optional meridiem. `\s` also matches the
  // narrow no-break space that newer ICU puts before AM/PM.
  const m = String(text || '').match(/^(.*?)\s*([AaPp][Mm])$/)
  const timePart = m ? m[1] : String(text || '')
  const meridiem = m ? m[2].toUpperCase() : null

  return (
    <span className={className} style={{ display: 'inline-flex', alignItems: 'baseline', whiteSpace: 'nowrap', ...style }}
          aria-label={text}>
      {[...timePart].map((ch, i) => (
        <span key={i} aria-hidden="true" style={/\d/.test(ch) ? digitCell : sepCell}>{ch}</span>
      ))}
      {meridiem && (
        // "AM" and "PM" differ in glyph widths — reserve the same slot for both.
        <span aria-hidden="true" style={{ display: 'inline-block', width: '1.6em', marginLeft: '0.35em', textAlign: 'left', flexShrink: 0 }}>
          {meridiem}
        </span>
      )}
    </span>
  )
}