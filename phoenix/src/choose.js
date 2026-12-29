/** Which window is Phoenix. Its program may be called Discord.exe like the old one, so both count, and Phoenix goes first. */
export function choose(windows, /** What someone picked in the menu, such as `Something.exe`. */ picked = '') {
  const fits = w => (picked ? w.exe.toLowerCase() === picked.toLowerCase() : /^(discord|phoenix)[\w -]*\.exe$/i.test(w.exe) && !/setup|install|update/i.test(w.exe))
  const phoenix = w => /phoenix/i.test(`${w.exe} ${w.title}`)
  return windows.filter(fits).sort((a, b) => phoenix(b) - phoenix(a) || b.area - a.area)[0] ?? null
}

export const BUTTON = 30, LEAST = 300
/** Below the title bar, so Phoenix can still be moved and closed. */
const TOP = 36, EDGE = 1
/** In the title bar, left of Discord's own icons and those of the window. Counted from the corner it's closest to. */
export const SPOT = { right: true, bottom: false, x: 262, y: 3 }
const within = (n, most) => Math.round(Math.max(0, Math.min(n, most)))
/** Where the view and its button go on a window, all in the same units. The view never takes all of it. */
export function places(f, wanted, spot = SPOT) {
  const width = Math.round(Math.max(Math.min(wanted, f.width - 200), Math.min(LEAST, f.width))), height = Math.max(f.height - TOP - EDGE, 100)
  const x = within(spot.right ? f.width - spot.x - BUTTON : spot.x, f.width - BUTTON), y = within(spot.bottom ? f.height - spot.y - BUTTON : spot.y, f.height - BUTTON)
  return { panel: { x: f.x + f.width - width - EDGE, y: f.y + TOP, width, height }, button: { x: f.x + x, y: f.y + y, width: BUTTON, height: BUTTON } }
}
/** The spot for a button whose middle was dropped at `p`. */
export function spotAt(f, p) {
  const x = within(p.x - f.x - BUTTON / 2, f.width - BUTTON), y = within(p.y - f.y - BUTTON / 2, f.height - BUTTON), right = p.x > f.x + f.width / 2, bottom = p.y > f.y + f.height / 2
  return { right, bottom, x: right ? f.width - x - BUTTON : x, y: bottom ? f.height - y - BUTTON : y }
}
