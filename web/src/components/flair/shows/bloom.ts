/** Flowers open at the edges, and a gust carries their petals across. In between, a few petals drift by. */
import { cut, ease, INK, many, part, TAU, thin, type Show } from '../stage.ts'

/** Away from the picture and the name. Where (of the width and height), how large, when it opens, and how it leans. */
const FLOWERS = [[.83, .8, .36, 0, -.5], [.93, .09, .21, .09, .7], [.2, .97, .17, .05, -1.2]] as const
/** From the outside in: how long, how many, how wide. */
const WHORLS = [[1, 9, .84], [.84, 9, .86], [.64, 8, .9], [.44, 6, .95]] as const
const LOOSE = many(FLOWERS.length * 32, 51), DRIFT = many(7, 52), POLLEN = many(44, 53)
let leaf: Path2D | undefined, veins: Path2D | undefined

export const bloom: Show = { long: 6200, draw({ c, w, h, u, main, light, deep, glow }, p, t, rest) {
  // One petal, a unit long: from its root at 0 to its tip at 1.
  leaf ??= new Path2D('M0 0C.16 .2 .46 .34 .74 .25C.88 .2 .95 .08 1 0C.95 -.08 .88 -.2 .74 -.25C.46 -.34 .16 -.2 0 0Z'); veins ??= new Path2D('M.08 0Q.5 .025 .9 0M.14 .03Q.5 .15 .8 .13M.14 -.03Q.5 -.15 .8 -.13')
  const skin = c.createRadialGradient(0, 0, 0, 0, 0, 1); skin.addColorStop(0, INK); skin.addColorStop(.34, deep); skin.addColorStop(.86, main); skin.addColorStop(1, light)
  const petal = (long: number, wide: number, a: number) => {
    c.save(); c.scale(long, long * wide); c.globalCompositeOperation = 'source-over'; c.globalAlpha = a * .93; c.fillStyle = skin; c.fill(leaf!)
    c.lineWidth = 1.1 * u / long; c.strokeStyle = light; c.globalAlpha = a * .75; c.stroke(leaf!); if (long > 22) { c.lineWidth = .7 * u / long; c.globalAlpha = a * .3; c.stroke(veins!) } c.restore()
  }
  const m = Math.min(w * 1.05, h)
  if (rest) for (const [a, b, d, e] of DRIFT) {
    const q = (t * (.035 + d * .02) + a) % 1, x = w * (1.1 - q * 1.2), y = h * (.12 + b * .8 - q * .16 + .035 * Math.sin(t * .7 + e * 9))
    c.save(); c.translate(x, y); c.rotate(2.6 + e * 3 + Math.sin(t * .5 + e * 7) * .8); petal(m * (.035 + d * .03), .35 + .65 * Math.abs(Math.cos(t * .6 + e * 5)), rest * .3 * Math.sin(q * Math.PI)); c.restore()
  }
  c.globalCompositeOperation = 'lighter'
  if (p <= 0 || p >= 1) return
  const loose: (() => void)[] = []
  for (const [n, [fx, fy, much, wait, lean]] of FLOWERS.entries()) {
    const x = w * fx, y = h * fy, size = m * much, grown = ease(part(p, wait, wait + .2)), full = ease(part(p, wait + .2, wait + .46)), bare = ease(part(p, .6, .84)), sway = Math.sin(t * .9 + n * 2) * .03 + (ease(part(p, .5, .62)) - bare) * -.12
    c.globalCompositeOperation = 'lighter'; glow(x, y, size * 1.7, (.2 * grown + .28 * full) * (1 - bare))
    c.save(); c.translate(x, y); c.rotate(lean + sway); c.scale(1, .84)
    // Long thin leaves behind it, just their outline lit.
    c.globalCompositeOperation = 'source-over'
    for (let i = 0; i < 7; i++) { const a = grown * (1 - bare); c.save(); c.rotate(i / 7 * TAU + .3); const long = size * 1.3 * grown; c.scale(Math.max(1, long), Math.max(1, long * .36)); c.globalAlpha = a * .8; c.fillStyle = INK; c.fill(leaf); c.globalAlpha = a; c.strokeStyle = main; c.lineWidth = 1 * u / Math.max(1, long); c.stroke(leaf); c.restore() }
    let k = n * 32
    for (const [v, [long, count, wide]] of WHORLS.entries()) {
      // Each ring of petals lies in the shade of the next.
      if (v && full) { c.globalCompositeOperation = 'source-over'; c.globalAlpha = .55 * full * (1 - bare); const r = size * long * 1.12, g = c.createRadialGradient(0, 0, r * .3, 0, 0, r); g.addColorStop(0, INK); g.addColorStop(1, thin(deep, 0)); c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill() }
      for (let i = 0; i < count; i++) {
      const [a, b, d, e] = LOOSE[k++], open = ease(part(p, wait + .04 + v * .045 + a * .03, wait + .36 + v * .05 + a * .03)), off = .55 + (3 - v) * .03 + b * .1, q = part(p, off, off + .26)
      const o = (i + v * .5) / count * TAU + v * .26 + (1 - open) * (1.1 - v * .12), far = size * long * (.16 + .84 * open) * (.95 + .1 * d), slim = wide * (.3 + .7 * open) * (1 + .03 * Math.sin(t * 1.6 + i))
      if (!q) { c.save(); c.rotate(o); petal(far, slim, cut(grown * 2)); c.restore(); continue }
      if (q >= 1) continue
      // They all ride the same gust, a long bow to the upper left.
      loose.push(() => {
        const g = q ** 1.3, off = ease(q * 4) * (1 - g) * far * .2, bx = x + Math.cos(lean + o) * off - w * (1.05 + d * .25) * g, by = y + Math.sin(lean + o) * off - h * (.62 * Math.sin(g * 1.9) + (b - .5) * .34 * g) + Math.sin(q * 7 + e * 6) * 16 * u * q
        c.save(); c.translate(bx, by); c.rotate(lean + sway); c.scale(1, .84 + .16 * ease(q * 3)); c.rotate(o + g * (1.8 + e * 3.4)); petal(far * (1 - .55 * ease(q * 1.6)), slim * (1 - .75 * ease(q * 3) * Math.abs(Math.sin(q * 8 + e * 6))), 1 - part(q, .72, 1)); c.restore()
      })
    }}
    // What glows inside.
    const inside = full * (1 - bare); c.globalCompositeOperation = 'lighter'
    if (inside > 0) { glow(0, 0, size * .42, inside * .8, true); for (let i = 0; i < 17; i++) { const o = i * 2.4, r = size * (.07 + .012 * i) * inside, sx = Math.cos(o) * r, sy = Math.sin(o) * r; c.globalAlpha = inside * .55; c.strokeStyle = light; c.lineWidth = .9 * u; c.beginPath(); c.moveTo(0, 0); c.lineTo(sx, sy); c.stroke(); c.globalAlpha = inside; c.fillStyle = light; c.beginPath(); c.arc(sx, sy, Math.max(.7, size * .012), 0, TAU); c.fill() } }
    c.restore()
  }
  for (const go of loose) go()
  c.globalCompositeOperation = 'lighter'
  for (const [i, [a, b, d, e]] of POLLEN.entries()) { const q = part(p, .3 + a * .36, .6 + a * .38); if (q <= 0 || q >= 1) continue; const [fx, fy, much] = FLOWERS[i % 5 > 2 ? 1 : i % 5 === 2 ? 2 : 0], g = q * q; c.globalAlpha = Math.sin(q * Math.PI) * (.4 + e * .6); c.fillStyle = e > .4 ? light : main; c.beginPath(); c.arc(w * fx + (b - .5) * m * much - g * w * .5, h * fy + (d - .5) * m * much - q * h * .22, (.8 + e * 1.8) * u, 0, TAU); c.fill() }
} }
