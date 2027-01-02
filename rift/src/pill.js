/** For src/phoenix.js: which window is Discord's, and where Sunbird's plugin made room for the button. */

/** Anyone can open a link, so it says nothing but this one thing. */
export const called = args => args.some(a => /^voidsync-rift:\/\/toggle\/?$/.test(a))

/** Phoenix and the old Discord are both called Discord.exe. The old one is a browser inside, and isn't meant. */
export const choose = windows => windows.filter(w => /^(discord|phoenix)[\w -]*\.exe$/i.test(w.exe) && !/setup|install|update/i.test(w.exe) && !/^Chrome_/.test(w.kind)).sort((a, b) => b.area - a.area)[0] ?? null

/**
 * The plugin's own button holds three bars below each other, a short one, one twice as long and another short one, and then room for the dock.
 * Nothing else in the list looks like that, whatever the theme. The pixels are BGRA, `scale` says how many make one unit. Returned are the place for an icon
 * of 40, in units, the colour of the list beside it, and how much `room` is left below. Or null, such as when the list was scrolled or something lies over it.
 */
export function findPill(pixels, width, height, scale) {
  const at = (x, y) => (Math.round(y) * width + Math.round(x)) * 4, near = (i, k, off = 10) => Math.abs(pixels[i] - pixels[k]) <= off && Math.abs(pixels[i + 1] - pixels[k + 1]) <= off && Math.abs(pixels[i + 2] - pixels[k + 2]) <= off
  /** The bar at `x`, `y`: how far it goes to each side and down in its own colour. Between two letters there may be a few fainter pixels. */
  const bar = (x, y) => {
    const i = at(x, y)
    let left = x, right = x, end = y
    for (let n = 1; n <= 2 + scale && left - n >= 0; n++) if (near(at(left - n, y), i)) { left -= n; n = 0 }
    for (let n = 1; n <= 2 + scale && right + n < width; n++) if (near(at(right + n, y), i)) { right += n; n = 0 }
    while (end < height - 1 && near(at(x, end + 1), i)) end++
    return { i, left, right, top: y, end, wide: right - left + 1, high: end - y + 1 }
  }
  const fits = (b, least, most) => b.wide >= least * scale && b.wide <= most * scale && b.high >= 5 * scale && b.high <= 18 * scale
  for (let y = 1; y < height; y++) for (let x = Math.round(14 * scale); x < Math.min(width, 50 * scale); x += Math.max(1, Math.round(3 * scale))) {
    // Only where a colour begins.
    if (near(at(x, y - 1), at(x, y))) continue
    const one = bar(x, y)
    if (!fits(one, 7, 24)) continue
    // The next ones begin below the gap, in the same colour.
    const next = b => { for (let to = b.end + 1; to < Math.min(height, b.end + 11 * scale); to++) if (near(at(x, to), one.i)) return bar(x, to); return null }
    const two = next(one)
    if (!two || !fits(two, 14, 48) || Math.abs(two.wide / one.wide - 2) > .3 || two.top - one.end < 2) continue
    const three = next(two)
    if (!three || !fits(three, 7, 24) || Math.abs(three.wide - one.wide) > 2 * scale || Math.abs(three.left - one.left) > 2 * scale || three.top - two.end < 2) continue
    if (Math.abs((three.top - two.top) - (two.top - one.top)) > 2 * scale) continue
    const bars = (two.left + two.right + 1) / 2, ground = at(bars, three.end + 2)
    let low = three.end + 2, top = one.top - 2, left = Math.round(bars), right = left
    while (left > 0 && near(at(left - 1, three.end + 2), ground, 3)) left--
    while (right < width - 1 && near(at(right + 1, three.end + 2), ground, 3)) right++
    while (low < height - 1 && near(at(bars, low + 1), ground, 3)) low++
    while (top > 0 && near(at(bars, top - 1), ground, 3)) top--
    // The button has the upper 50 of the plugin's. Should that one have no edge, the bars say where it is.
    const middle = (two.top + two.end + 1) / 2 + 3 * scale, cy = Math.abs(top + 25 * scale - middle) < 8 * scale ? top + 25 * scale : middle
    const cx = Math.abs((right - left + 1) / scale - 48) < 5 ? (left + right + 1) / 2 : bars, k = at(Math.max(0, cx - 30 * scale), cy)
    return { x: Math.round(cx / scale) - 20, y: Math.round(cy / scale) - 20, size: 40, list: `rgb(${[pixels[k + 2], pixels[k + 1], pixels[k]]})`, room: Math.max(0, Math.round((low + 1 - cy) / scale) - 25) }
  }
  return null
}
