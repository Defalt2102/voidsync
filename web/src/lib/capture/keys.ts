/** Keys someone picks themselves, written like “Ctrl+Shift+J”, the way the Windows program needs them too. */
export interface Pressed { code: string; key: string; ctrlKey: boolean; altKey: boolean; shiftKey: boolean; metaKey: boolean }

/** The name of a key, or null for those that can't stand at the end. */
function named({ code, key }: Pressed) {
  // The letter that's printed on it, except where Alt turns it into something else.
  if (/^Key[A-Z]$/.test(code)) return /^[a-z]$/i.test(key) ? key.toUpperCase() : code.slice(3)
  if (/^Digit\d$/.test(code)) return code.slice(5)
  if (/^F\d{1,2}$/.test(code)) return code
  if (/^Numpad\d$/.test(code)) return `num${code.slice(6)}`
  return ({ Space: 'Space', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown', Insert: 'Insert' } as Record<string, string>)[code] ?? null
}
export function comboOf(e: Pressed) {
  const key = named(e)
  return key && [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Super', key].filter(Boolean).join('+')
}
/** Why these won't do, or null. `browser` keeps some for itself. */
export function unfit(combo: string, browser: boolean) {
  const parts = combo.split('+'), key = parts.at(-1)!
  if (!/^F\d/.test(key) && !parts.some(p => p === 'Ctrl' || p === 'Alt' || p === 'Super')) return 'Hold Ctrl or Alt as well, or use an F key.'
  if (/^Ctrl\+[ACKVXYZ]$/.test(combo) || combo === 'Ctrl+Shift+Z' || combo === 'Alt+F4') return `${combo} already does something else.`
  if (browser && /^(Ctrl\+(Shift\+)?[NTW]|F5|F11|F12)$/.test(combo)) return `Browsers keep ${combo} for themselves.`
  return null
}
