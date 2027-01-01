/** Two koi, one dark and one light, swim in, circle each other and leave. In between, a drop falls on the water now and then. */
import { ease, INK, many, part, TAU, thin, type Show, type Stage } from '../stage.ts'

type Spot = readonly [number, number]
const WAKE = many(46, 31), DROPS = many(23, 32)
/** Along the back, to the side, how long and how wide. */
const BLOTS = [[[.1, .15, .07, .5], [.36, -.5, .13, .75], [.58, .55, .1, .6], [.8, -.1, .09, .5]], [[.12, -.1, .08, .55], [.4, .45, .15, .8], [.7, -.35, .13, .6], [.97, .1, .05, .5]]]
const TURNS = 1.3, BACK = 30
/** Where one is: `q` runs from 0 to 1, and a little outside of it too. */
const swim = (w: number, h: number, q: number, who: number): Spot => {
  const e = Math.max(0, (Math.abs(2 * q - 1) - .42) / .58), r = 1 + 4.2 * e ** 1.7, o = who * Math.PI - .5 + TAU * TURNS * (q + .1 * Math.sin(TAU * q) * -1), a = Math.min(w * .29, h * .34), b = Math.min(h * .25, w * .4)
  return [w / 2 + Math.cos(o) * a * r, h * .45 + Math.sin(o) * b * r]
}
/** Half as wide as it is there, seen from above: 0 is the nose, 1 where the tail begins. */
const girth = (f: number) => f < .3 ? (1 - (1 - f / .3) ** 2.2) ** .62 : .15 + .85 * Math.cos((f - .3) / .7 * Math.PI / 2) ** .8

function fish({ c, w, h, u, main, light, deep, glow }: Stage, q: number, t: number, who: number, size: number) {
  // Its back follows the way it swam, so it bends into every turn.
  const back: Spot[] = [], step = size * 1.5 / BACK; let at = q
  for (let i = 0; i <= BACK; i++) { const a = swim(w, h, at, who), b = swim(w, h, at - .002, who); back.push(a); at -= .002 * step / Math.max(.01, Math.hypot(a[0] - b[0], a[1] - b[1])) }
  const line = back.map((here, i) => {
    const f = i / BACK * 1.5, a = back[Math.max(0, i - 1)], b = back[Math.min(BACK, i + 1)], dx = a[0] - b[0], dy = a[1] - b[1], d = Math.hypot(dx, dy) || 1, sway = size * .052 * (.12 + f ** 1.7) * Math.sin(t * 6.5 - f * 4.6 + who * 2)
    return { x: here[0] - dy / d * sway, y: here[1] + dx / d * sway, nx: -dy / d, ny: dx / d, dx: dx / d, dy: dy / d }
  })
  const on = (f: number, off = 0): Spot => { const k = Math.min(BACK - .001, Math.max(0, f / 1.5 * BACK)), i = Math.floor(k), m = k - i, a = line[i], b = line[i + 1]; return [a.x + (b.x - a.x) * m + a.nx * off, a.y + (b.y - a.y) * m + a.ny * off] }
  const pale = who === 1, skin = pale ? light : INK, mark = pale ? deep : main, edge = pale ? light : main, fat = size * .115
  const through = (spots: Spot[]) => { for (let i = 1; i < spots.length - 1; i++) c.quadraticCurveTo(...spots[i], (spots[i][0] + spots[i + 1][0]) / 2, (spots[i][1] + spots[i + 1][1]) / 2); c.lineTo(...spots.at(-1)!) }
  c.lineCap = c.lineJoin = 'round'
  c.globalCompositeOperation = 'lighter'; glow(...on(.45), size * .6, pale ? .34 : .3, false)
  c.globalCompositeOperation = 'source-over'
  /** A veil between rays that start at one spot. */
  const fan = (rays: Spot[][], a: number) => {
    c.beginPath(); c.moveTo(...rays[0][0]); through(rays[0]); for (const r of rays) c.lineTo(...r.at(-1)!); through([...rays.at(-1)!].reverse()); c.closePath()
    const [x, y] = rays[0][0], far = Math.max(...rays.map(r => Math.hypot(r.at(-1)![0] - x, r.at(-1)![1] - y))), g = c.createRadialGradient(x, y, 0, x, y, far || 1); g.addColorStop(0, thin(mark, .75)); g.addColorStop(.55, thin(main, .34)); g.addColorStop(1, thin(light, .1))
    c.globalAlpha = a; c.fillStyle = g; c.fill(); c.strokeStyle = light; c.lineWidth = .8 * u; c.globalAlpha = a * .55; c.beginPath(); for (const r of rays) { c.moveTo(...r[0]); through(r) } c.stroke()
  }
  // The tail: two long lobes that trail behind.
  for (const s of [-1, 1]) fan(Array.from({ length: 7 }, (_, j) => { const k = j / 6, end = 1.2 + .29 * k ** 1.6; return Array.from({ length: 6 }, (_, i) => { const m = i / 5; return on(.95 + (end - .95) * m, s * size * (.006 + .235 * k ** .9 * m ** 1.15 * (1 + .12 * Math.sin(t * 4 - m * 3)))) }) }), .95)
  // Fins at the sides, the front ones row.
  for (const [f, long, seed] of [[.3, .25, 0], [.66, .12, 2]] as const) for (const s of [-1, 1]) {
    const a = line[Math.round(f / 1.5 * BACK)], row = .2 * Math.sin(t * 3.2 + seed + s * .5), base = on(f, s * fat * girth(f) * .8)
    fan(Array.from({ length: 7 }, (_, j) => { const o = (.42 + row + j * .15) * s, far = size * long * (1 - .07 * (6 - j) * .6 - (j === 6 ? .06 : 0)), x = -a.dx * Math.cos(o) + a.nx * Math.sin(o), y = -a.dy * Math.cos(o) + a.ny * Math.sin(o); return [base, [base[0] + x * far * .55 + a.nx * s * far * .07, base[1] + y * far * .55 + a.ny * s * far * .07], [base[0] + x * far - a.dx * far * .12, base[1] + y * far - a.dy * far * .12]] as Spot[] }), .9)
  }
  const side = (s: number) => Array.from({ length: 25 }, (_, i) => { const f = (i / 24) ** 1.8; return on(f, s * fat * girth(f)) })
  const body = new Path2D(), all = [...side(1), ...side(-1).reverse()]; all.forEach(([x, y], i) => i ? body.lineTo(x, y) : body.moveTo(x, y)); body.closePath()
  c.globalAlpha = .96; c.fillStyle = skin; c.fill(body)
  c.save(); c.clip(body)
  // Its markings: uneven blots, never the same on both sides.
  for (const [n, [f, off, long, wide]] of BLOTS[who].entries()) {
    const rim = Array.from({ length: 12 }, (_, i) => { const o = i / 12 * TAU, r = 1 + .2 * Math.sin(o * 2 + n * 2.4 + who) + .15 * Math.sin(o * 3 + n * 4.1); return on(Math.max(0, f + Math.cos(o) * long * r), (off + Math.sin(o) * wide * r) * fat) }), mid = (i: number): Spot => { const a = rim[i % 12], b = rim[(i + 1) % 12]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }
    c.fillStyle = mark; c.globalAlpha = .86; c.beginPath(); c.moveTo(...mid(0)); for (let i = 1; i <= 12; i++) c.quadraticCurveTo(...rim[i % 12], ...mid(i)); c.fill()
  }
  // Scales catch the light in passing.
  if (size > 90) { c.strokeStyle = pale ? main : light; c.lineWidth = .7 * u; for (let i = 0; i < 15; i++) for (let j = -2; j <= 2; j++) { const f = .27 + i * .045, [x, y] = on(f, (j + (i % 2) / 2) * fat * .38), a = line[Math.round(f / 1.5 * BACK)], o = Math.atan2(a.dy, a.dx); c.globalAlpha = .16 + .5 * Math.max(0, Math.sin(t * 3 - i * .55 + j * .4)) ** 6; c.beginPath(); c.arc(x, y, fat * .23, o - 1.2, o + 1.2); c.stroke() } }
  c.restore()
  c.globalAlpha = 1; c.strokeStyle = edge; c.lineWidth = 1.5 * u; c.stroke(body)
  // The fin along its back, whiskers and eyes.
  c.lineWidth = 2.2 * u; c.globalAlpha = .9; c.strokeStyle = pale ? main : light; c.beginPath(); c.moveTo(...on(.36)); through([.36, .44, .52, .6, .68, .76].map(f => on(f, fat * .1 * Math.sin(t * 5 - f * 8)))); c.stroke()
  const head = line[0]; c.lineWidth = 1 * u; c.strokeStyle = edge; for (const s of [-1, 1]) { const [x, y] = on(.03, s * fat * .4); c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + head.dx * size * .03 + head.nx * s * size * .03, y + head.dy * size * .03 + head.ny * s * size * .03, x + head.nx * s * size * .062, y + head.ny * s * size * .062); c.stroke(); c.fillStyle = pale ? INK : light; c.beginPath(); c.arc(...on(.115, s * fat * .6), Math.max(.8, size * .0095), 0, TAU); c.fill() }
  c.globalCompositeOperation = 'lighter'
}

/** How far along its way one is while the effect plays. */
const along = (p: number) => .06 + p * 1.07
export const koi: Show = { long: 6200, draw(s, p, t, rest) {
  const { c, w, h, u, main, light, glow } = s, m = Math.min(w, h)
  const ring = (x: number, y: number, r: number, a: number) => { if (a <= .003 || r <= 0) return; c.globalAlpha = a; c.beginPath(); c.ellipse(x, y, r, r * .8, 0, 0, TAU); c.stroke() }
  if (rest) for (const k of [0, 1]) {
    const now = t / 3.6 + .38 + k / 2, i = Math.floor(now), q = now - i, [a, b] = DROPS[(i * 2 + k) % DROPS.length], x = w * (.15 + a * .7), y = h * (.14 + b * .72)
    c.strokeStyle = light; c.lineWidth = 1.1 * u; for (let j = 0; j < 4; j++) { const z = q * 1.25 - j * .11; if (z > 0) ring(x, y, m * .24 * z ** .8, rest * .24 * Math.max(0, 1 - z) ** 1.3 * (1 - j * .17)) }
    if (q < .25) glow(x, y, 15 * u, rest * .35 * Math.sin(q * 4 * Math.PI), true)
  }
  if (p <= 0 || p >= 1) return
  const here = ease(part(p, .18, .42)) * (1 - ease(part(p, .62, .86))), size = m * .43
  glow(w / 2, h * .45, m * .62, here * .26)
  for (const who of [0, 1]) {
    // Rings where it swam, and light that stays behind for a moment.
    c.strokeStyle = main; c.lineWidth = 1.4 * u
    for (let i = 0; i < 11; i++) { const born = .08 + i * .08, age = p - born; if (age <= .03 || age > .3) continue; const q = (age - .03) / .27, [x, y] = swim(w, h, along(born) - .03, who); ring(x, y, m * (.04 + .2 * q), .6 * (1 - q) ** 1.5); ring(x, y, m * (.02 + .13 * q), .38 * (1 - q) ** 1.5) }
    for (const [a, b, d, e] of WAKE) { const q = (p - .1 - a * .85) / .2; if (q <= 0 || q >= 1) continue; const [x, y] = swim(w, h, along(.06 + a * .85), who); c.globalAlpha = Math.sin(q * Math.PI) * (.3 + e * .6); c.fillStyle = e > .5 ? light : main; c.beginPath(); c.arc(x + (b - .5) * m * .16 * (.4 + q), y + (d - .5) * m * .16 * (.4 + q), (.8 + e * 1.7) * u, 0, TAU); c.fill() }
  }
  for (const who of [0, 1]) fish(s, along(p), t, who, size)
} }
