/** For src/beside.js: which window is Discord's, and where VoidSync goes beside it. All in the same units. */

/** Anyone can open a link, so it says nothing but this one thing. */
export const called = args => args.some(a => /^voidsync:\/\/beside\/?$/.test(a))

/** Phoenix and the old Discord are both called Discord.exe. The old one is a browser inside, so its window has the name of one, and Phoenix goes first. */
export function choose(windows) {
  const old = w => /^Chrome_/.test(w.kind)
  return windows.filter(w => /^(discord|phoenix)[\w -]*\.exe$/i.test(w.exe) && !/setup|install|update/i.test(w.exe)).sort((a, b) => old(a) - old(b) || b.area - a.area)[0] ?? null
}

const LEAST = { width: 380, height: 480 }
/** Below the title bar, so Discord can still be moved and closed, and its server list stays free. */
const TOP = 36, FREE = 320
const between = (n, low, high) => Math.max(low, Math.min(n, high))

/** Where someone put it, as distances from Discord's edges. Negative ones lie outside. */
export const anchors = (f, b) => ({ right: f.x + f.width - b.x - b.width, top: b.y - f.y, bottom: f.y + f.height - b.y - b.height, width: b.width })
/** `f` is Discord's window, `area` its screen without the taskbar. */
export function spot(f, area, kept = null) {
  const room = area.x + area.width - f.x - f.width
  const at = kept ?? (room >= 480 ? { right: -Math.min(room, 1000), top: 0, bottom: 0, width: Math.min(room, 1000) } : { right: 0, top: TOP, bottom: 0, width: f.width * 0.6 })
  const width = between(at.right < 0 ? at.width : Math.min(at.width, f.width - FREE), LEAST.width, area.width), height = between(f.height - at.top - at.bottom, LEAST.height, area.height)
  const x = between(f.x + f.width - at.right - width, area.x, area.x + area.width - width), y = between(f.y + at.top, area.y, area.y + area.height - height)
  return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) }
}
