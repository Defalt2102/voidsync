/** A star clock: its rings tumble through each other, fall into place as the planets line up, and the hour strikes. In between, its dial turns on, barely visible. */
import { ease, INK, many, part, TAU, type Show } from '../stage.ts'

const RAYS = many(72, 41), STRIKE = .6
/** From the outside in: radius, strokes, every how many a long one, which way it turns. */
const RINGS = [[1, 120, 5, 1], [.83, 0, 1, -1], [.64, 72, 6, 1], [.46, 36, 3, -1], [.28, 24, 2, 1]] as const
const PLANETS = [.028, .05, .036, .03, .022]

export const clock: Show = { long: 6200, draw({ c, w, h, u, main, light, deep, glow }, p, t, rest) {
  const x = w / 2, y = h * .44, R = Math.min(w * .47, h * .4), plays = p > 0 && p < 1
  const on = plays ? ease(part(p, 0, .14)) * (1 - ease(part(p, .8, 1))) : 0, tumble = plays ? ease(part(p, .02, .28)) * (1 - ease(part(p, .3, STRIKE))) : 0, struck = plays ? part(p, STRIKE - .01, 1) : 0, hit = struck > 0 ? (1 - struck) ** 2.4 * Math.min(1, struck * 30) : 0, seen = Math.max(rest * .15, on)
  const rings = RINGS.map(([r, , , way], i) => { const tilt = tumble * (1.05 + i * .42), axis = i * 1.15 + way * ease(p) * 3.4; return { r: r * R, ca: Math.cos(axis), sa: Math.sin(axis), flat: Math.cos(tilt), deep: Math.sin(tilt), axis, spin: way * (t * .05 + TAU * ease(part(p, 0, .97))) } })
  /** A spot on a ring, `k` of its radius from the middle, and how near it is: -1 to 1. */
  const on3 = (i: number, o: number, k = 1) => { const g = rings[i], a = Math.cos(o - g.axis) * g.r * k, b = Math.sin(o - g.axis) * g.r * k, f = b * g.flat; return [x + a * g.ca - f * g.sa, y + a * g.sa + f * g.ca, b / (g.r * k) * g.deep] as const }
  const flat = (i: number, o: number, k: number): [number, number] => { const [a, b] = on3(i, o, k); return [a, b] }
  c.lineCap = 'round'
  if (on) glow(x, y, R * 1.25, on * .16 + hit * .5)
  for (const [i, [, strokes, big, way]] of RINGS.entries()) {
    const g = rings[i]
    for (const near of [-1, 1]) {
      // The far half is dimmer, so it reads as a sphere.
      const a = seen * (.62 + near * g.deep * .36)
      c.strokeStyle = near > 0 ? light : main
      for (const [k, wide, much] of [[1, i ? 1.5 : 2.2, .95], [i === 1 ? .84 : .93, .8, .5]]) { c.globalAlpha = a * much; c.lineWidth = wide * u; c.beginPath(); c.ellipse(x, y, g.r * k, g.r * k * Math.abs(g.flat), g.axis, 0, Math.PI, (near * Math.sign(g.flat || 1)) < 0); c.stroke() }
      if (strokes) { c.globalAlpha = a * .8; c.lineWidth = .95 * u; c.beginPath(); const few = u < .45 ? big : 1; for (let j = 0; j < strokes; j += few) { const o = j / strokes * TAU + g.spin; if ((Math.sin(o - g.axis) >= 0 ? 1 : -1) !== near) continue; const [x1, y1] = on3(i, o), [x2, y2] = on3(i, o, j % big ? .965 : .93); c.moveTo(x1, y1); c.lineTo(x2, y2) } c.stroke() }
    }
    if (on) { c.globalAlpha = on * .28; c.lineWidth = 7 * u; c.strokeStyle = main; c.beginPath(); c.ellipse(x, y, g.r, g.r * Math.abs(g.flat), g.axis, 0, TAU); c.stroke() }
    // The moon through a month.
    if (i === 1) for (let j = 0; j < 12; j++) {
      const o = j / 12 * TAU + g.spin * way * -1, [mx, my, near] = on3(1, o, .92), r = R * .05, phase = j / 12, a = seen * (.7 + near * .3), turn = phase < .5 ? 1 : -1, k = Math.cos(phase * TAU)
      c.save(); c.translate(mx, my); c.rotate(o + Math.PI / 2); c.globalCompositeOperation = 'source-over'; c.globalAlpha = a * .9; c.fillStyle = INK; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill()
      c.globalAlpha = a; c.fillStyle = light; c.beginPath(); c.arc(0, 0, r, -Math.PI / 2, Math.PI / 2, turn < 0); c.ellipse(0, 0, r * Math.abs(k), r, 0, Math.PI / 2, -Math.PI / 2, (k > 0) === (turn > 0)); c.fill(); c.strokeStyle = main; c.lineWidth = .8 * u; c.beginPath(); c.arc(0, 0, r, 0, TAU); c.stroke(); c.restore()
    }
  }
  // The star in the middle points everywhere, and far when it strikes.
  // Cut like a gem: one half of every point lies in shadow.
  const star = (r: number, turn: number, waist: number, a: number, lit: string, shade: string) => { c.globalCompositeOperation = 'source-over'; c.globalAlpha = a; for (let i = 0; i < 8; i++) { const tip = turn + Math.floor(i / 2) / 4 * TAU, o = tip + (i % 2 ? -1 : 1) * TAU / 8; c.fillStyle = i % 2 ? lit : shade; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(tip) * r, y + Math.sin(tip) * r); c.lineTo(x + Math.cos(o) * r * waist, y + Math.sin(o) * r * waist); c.closePath(); c.fill() } c.globalCompositeOperation = 'lighter' }
  const beat = 1 + .06 * Math.sin(t * 2), sun = R * .2 * beat
  if (on) glow(x, y, sun * (1.9 + hit * 3.4), on * .5 + hit * .5, true)
  star(sun * (.86 + hit * .5), Math.PI / 4 + ease(p) * Math.PI, .3, seen, main, deep); star(sun * (1.15 + hit * .9), ease(p) * -Math.PI, .2, seen, light, main)
  if (!on) return
  if (hit > .004) {
    // One line through all planets, up and out of sight.
    for (const [wide, a] of [[16, .16], [5, .4], [1.5, 1]]) { const g = c.createLinearGradient(0, y + R * 1.1, 0, y - R * 1.5); g.addColorStop(0, 'transparent'); g.addColorStop(.42, main); g.addColorStop(.8, light); g.addColorStop(1, 'transparent'); c.strokeStyle = g; c.lineWidth = wide * u; c.globalAlpha = a * Math.min(1, hit * 1.6); c.beginPath(); c.moveTo(x, y + R * 1.1); c.lineTo(x, y - R * 1.5); c.stroke() }
    const out = 1 - (1 - struck) ** 2.6
    for (const [k, wide, tone] of [[1, 3, light], [.8, 1.4, main], [.62, .9, main]] as const) { c.globalAlpha = Math.min(1, hit * 1.1) * k; c.strokeStyle = tone; c.lineWidth = wide * u; c.beginPath(); c.arc(x, y, R * (.2 + out * 1.55) * k, 0, TAU); c.stroke() }
    c.lineWidth = 1.3 * u; c.strokeStyle = light
    for (const [i, [a, b]] of RAYS.entries()) { const o = i / RAYS.length * TAU, r = R * (1.03 + out * (.2 + a * .55)), long = R * (.03 + b * .12) * (1 - struck); c.globalAlpha = hit * (.35 + b * .65); c.beginPath(); c.moveTo(x + Math.cos(o) * r, y + Math.sin(o) * r); c.lineTo(x + Math.cos(o) * (r + long), y + Math.sin(o) * (r + long)); c.stroke() }
  }
  for (const [i, big] of PLANETS.entries()) {
    // They slow down as they come to stand above each other, and part again.
    const way = i % 2 ? -1 : 1, left = part(p, STRIKE, 0) , then = part(p, STRIKE + .08, 1), at = (d: number) => -Math.PI / 2 - way * (Math.max(0, left + d) ** 1.7) * (4.4 + i * .8) + way * then ** 2 * (.5 + i * .22), o = at(0), ring = i === 1 ? .7 : 1
    for (const [far, a] of [[16, .2], [10, .24], [5, .28]]) { c.globalAlpha = on * a; c.fillStyle = main; c.beginPath(); for (const s of [1, -1]) for (let j = 0; j <= far; j++) { const m = s > 0 ? j : far - j; c.lineTo(...flat(i, at(m * .014), ring * (1 + s * big * .7 * (1 - m / far) / RINGS[i][0]))) } c.closePath(); c.fill() }
    const [px, py, near] = on3(i, o, ring), r = R * big * (1 + near * .22) * (1 + hit * .25)
    glow(px, py, r * 4.2, on * (.5 + hit * .5)); c.globalCompositeOperation = 'source-over'; c.globalAlpha = on
    const g = c.createRadialGradient(px - r * .4, py - r * .45, r * .1, px, py, r); g.addColorStop(0, '#fff'); g.addColorStop(.3, light); g.addColorStop(.72, main); g.addColorStop(1, deep); c.fillStyle = g; c.beginPath(); c.arc(px, py, r, 0, TAU); c.fill()
    if (i === 1) { c.strokeStyle = light; c.lineWidth = 1.3 * u; c.beginPath(); c.ellipse(px, py, r * 1.85, r * .5, -.4, -.35, Math.PI + .35); c.stroke() }
    c.globalCompositeOperation = 'lighter'
  }
} }
