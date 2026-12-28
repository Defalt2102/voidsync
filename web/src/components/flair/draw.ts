/** What the profile effects draw. `p` runs from 0 to 1 while one plays, `t` is the time in seconds, `rest` how much of the quiet part is there: 1 between two plays. */
import type { Kind } from '../../../../shared/flair.ts'
import { dice } from '../../lib/flair.ts'

export interface Stage { c: CanvasRenderingContext2D; w: number; h: number; /** Size of things, 1 on a large profile. */ u: number; main: string; light: string; deep: string; glow: (x: number, y: number, r: number, a: number, light?: boolean) => void }
export interface Show { /** How long it plays, in ms. */ long: number; draw: (s: Stage, p: number, t: number, rest: number) => void }

const TAU = Math.PI * 2, cut = (n: number) => Math.min(1, Math.max(0, n)), ease = (n: number) => { const x = cut(n); return x * x * (3 - 2 * x) }, part = (p: number, from: number, to: number) => cut((p - from) / (to - from))
/** `n` things with four numbers each that never change. */
const many = (n: number, seed: number) => { const rnd = dice(seed); return Array.from({ length: n }, () => [rnd(), rnd(), rnd(), rnd()] as const) }

const DUST = many(170, 1), CRACK = many(26, 2), SPARKS = many(70, 3), FALLING = many(24, 4), SKY = many(60, 5), STARS = many(190, 6), ARMS = many(9, 8)

/** Everything falls into one point, which then bursts. */
const collapse: Show = { long: 5200, draw({ c, w, h, u, main, light, glow }, p, t, rest) {
  const x = w / 2, y = h * .42, far = Math.hypot(w, h) * .62, hole = Math.min(w, h) * .11
  if (rest) {
    glow(x, y, hole * 2.4, rest * (.09 + .05 * Math.sin(t * 1.3)))
    c.fillStyle = light
    for (const [a, b, d] of DUST.slice(0, 34)) { const r = hole * (1 + b * 3.4), o = a * TAU + t * .5 / (.6 + b * 1.6); c.globalAlpha = rest * (.1 + d * .18); c.beginPath(); c.arc(x + Math.cos(o) * r, y + Math.sin(o) * r * .5, (.7 + d * 1.1) * u, 0, TAU); c.fill() }
  }
  if (p <= 0 || p >= 1) return
  const fall = part(p, 0, .62), burst = part(p, .66, 1), grown = ease(part(p, .12, .55)) * (1 - ease(part(p, .6, .665)))
  if (fall < 1) for (const [i, [a, b, d, e]] of DUST.entries()) {
    const q = cut((fall - d * .4) / .6); if (q <= 0 || q >= 1) continue
    const at = (k: number) => { const r = far * (.25 + b * .75) * (1 - k ** 1.9), o = a * TAU + 3.6 * k * k; return [x + Math.cos(o) * r, y + Math.sin(o) * r * .8] as const }, [x1, y1] = at(q), [x2, y2] = at(Math.max(0, q - .035 - q * .05))
    c.globalAlpha = Math.min(1, q * 5) * (.35 + e * .6); c.strokeStyle = i % 3 ? main : light; c.lineWidth = (1 + e * 1.8) * u; c.beginPath(); c.moveTo(x2, y2); c.lineTo(x1, y1); c.stroke()
  }
  if (grown > 0) {
    const r = hole * grown * (1 + .03 * Math.sin(t * 24)); glow(x, y, r * 3.2, .75 * grown)
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = .96; c.fillStyle = '#050209'; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); c.globalCompositeOperation = 'lighter'
    c.globalAlpha = 1; c.strokeStyle = light; c.lineWidth = 2.4 * u; c.stroke(); c.strokeStyle = main; c.lineWidth = 3 * u; c.beginPath(); c.ellipse(x, y, r * 2.1, r * .42, -.25, .28, Math.PI - .28); c.stroke()
  }
  if (burst > 0) {
    const out = 1 - (1 - burst) ** 2.6, gone = (1 - burst) ** 1.5
    glow(x, y, far * (.25 + out * .7), gone * .8, true)
    for (const [k, wide] of [[1, 9], [.72, 3]]) { c.globalAlpha = gone * .85; c.strokeStyle = k === 1 ? main : light; c.lineWidth = wide * u * (1 - burst * .7); c.beginPath(); c.arc(x, y, far * 1.1 * out * k, 0, TAU); c.stroke() }
    c.fillStyle = light; for (const [a, b, d] of DUST) { const r = far * out * (.15 + b * .85); c.globalAlpha = gone * (.3 + d * .7); c.beginPath(); c.arc(x + Math.cos(a * TAU) * r, y + Math.sin(a * TAU) * r, (.8 + d * 1.8) * u, 0, TAU); c.fill() }
  }
} }

/** A crack opens from top to bottom, something shines out of it, and it closes again. */
const rift: Show = { long: 5000, draw({ c, w, h, u, main, light, deep, glow }, p, t, rest) {
  const n = CRACK.length - 1, at = (i: number) => [w * (.6 + (CRACK[i][0] - .5) * .13 + Math.sin(i * .5) * .05), h * i / n] as const
  const down = ease(part(p, 0, .22)), open = ease(part(p, .14, .4)) * (1 - ease(part(p, .72, .93))), last = p > 0 && p < 1 ? Math.max(1, Math.round(n * down)) : n, wide = w * .04 * open * (1 + .06 * Math.sin(t * 9))
  const crack = () => { c.beginPath(); for (let i = 0; i <= last; i++) { const [x, y] = at(i); c.lineTo(x, y) } }
  c.lineJoin = 'round'
  if (rest) {
    crack(); c.strokeStyle = main; for (const [size, a] of [[9, .05], [1.3, .2]]) { c.lineWidth = size * u; c.globalAlpha = rest * a * (1 + .5 * Math.sin(t * 1.5)); c.stroke() }
    c.fillStyle = light; for (const [a, b, d] of SPARKS.slice(0, 14)) { const q = (t * (.05 + d * .05) + a) % 1, [x, y] = at(Math.floor(b * n)); c.globalAlpha = rest * .32 * Math.sin(q * Math.PI); c.beginPath(); c.arc(x + (a - .5) * 90 * u * q, y - q * 70 * u, (.8 + d) * u, 0, TAU); c.fill() }
  }
  if (p <= 0 || p >= 1) return
  const lit = Math.min(1, p * 14) * (1 - part(p, .9, 1))
  if (wide > .5) {
    for (let i = 2; i < n; i += 4) glow(...at(i), wide * 6, .34 * open)
    const side = (i: number) => wide * Math.sin(i / n * Math.PI) ** .6 * (.45 + CRACK[i][1] * .9)
    c.beginPath(); for (let i = 0; i <= n; i++) { const [x, y] = at(i); c.lineTo(x - side(i), y) } for (let i = n; i >= 0; i--) { const [x, y] = at(i); c.lineTo(x + side(i) * (.6 + CRACK[i][2] * .8), y) } c.closePath()
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = .93 * lit; const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#050209'); g.addColorStop(.5, deep); g.addColorStop(1, '#050209'); c.fillStyle = g; c.fill(); c.globalCompositeOperation = 'lighter'
    c.save(); c.clip(); c.fillStyle = light; for (const [a, b, d] of SKY) { c.globalAlpha = open * (.3 + .7 * Math.abs(Math.sin(t * 2 + d * 9))); c.fillRect(w * (.45 + a * .3), b * h, (1 + d) * u, (1 + d) * u) } c.restore()
  } else crack()
  for (const [size, a, tone] of [[13, .2, main], [5, .55, main], [1.6, 1, light]] as const) { c.lineWidth = size * u; c.globalAlpha = a * lit; c.strokeStyle = tone; c.stroke() }
  if (p < .24) glow(...at(last), 46 * u, .9)
  for (const [a, b, d, e] of SPARKS) { const q = part(p, .16 + d * .5, .42 + d * .5); if (q <= 0 || q >= 1) continue; const [x, y] = at(Math.floor(b * n)), way = a > .5 ? 1 : -1, r = q * (60 + e * 200) * u; c.globalAlpha = (1 - q) * .9; c.fillStyle = e > .5 ? light : main; c.beginPath(); c.arc(x + way * r, y + (a - .5) * 90 * u * q + q * q * 60 * u, (1 + e * 1.8) * u, 0, TAU); c.fill() }
} }

/** Slanted, from the upper right. In between there's a quiet sky, with a small one now and then. */
const meteors: Show = { long: 4800, draw({ c, w, h, u, main, light, glow }, p, t, rest) {
  c.fillStyle = light
  for (const [a, b, d, e] of SKY) { const s = Math.sin(t * (.6 + e) + d * 9); c.globalAlpha = (.07 + (1 - rest) * .25) * (1 + s) + .02; const r = (.9 + d * 1.2) * u; c.fillRect(a * w - r / 2, b * h * .85 - r / 2, r, r) }
  const dx = -.62, dy = .785
  const one = (x: number, y: number, long: number, thick: number, a: number) => {
    const g = c.createLinearGradient(x, y, x - dx * long, y - dy * long); g.addColorStop(0, light); g.addColorStop(.18, main); g.addColorStop(1, 'transparent')
    c.globalAlpha = a; c.fillStyle = g; c.beginPath(); c.moveTo(x - dy * thick, y + dx * thick); c.lineTo(x + dx * thick * 1.6, y + dy * thick * 1.6); c.lineTo(x + dy * thick, y - dx * thick); c.lineTo(x - dx * long, y - dy * long); c.closePath(); c.fill(); glow(x, y, thick * 7, a * .9, true)
  }
  if (rest) { const k = Math.floor(t / 2.6), q = t / 2.6 - k, [a, b] = FALLING[k % FALLING.length]; if (q < .4) one(w * (.3 + a * .7) + dx * q * 260 * u, h * b * .4 + dy * q * 260 * u, 70 * u, .8 * u, rest * .22 * Math.sin(q / .4 * Math.PI)) }
  if (p <= 0 || p >= 1) return
  for (const [i, [a, b, d, e]] of FALLING.entries()) {
    const big = i % 6 === 0, start = (i + a * .8) / FALLING.length * .7, q = part(p, start, start + (big ? .3 : .17 + d * .08)); if (q <= 0 || q >= 1) continue
    const go = (Math.hypot(w, h) * .75 + 200 * u) * q, x = w * (.12 + ((i * .37 + b * .3) % 1) * 1.15), y = -60 * u + (e - .5) * h * .25
    one(x + dx * go, y + dy * go, (big ? 300 : 130 + e * 110) * u, (big ? 3.6 : 1.4 + d * 1.2) * u, Math.min(1, q * 6) * (1 - part(q, .75, 1)) * (big ? 1 : .8))
  }
} }

/** Stars that drift past, and for a moment rush. They end where they'd be without it, so nothing jumps. */
const warp: Show = { long: 4600, draw({ c, w, h, u, main, light, glow }, p, t, rest) {
  const x = w / 2, y = h * .45, far = Math.hypot(w, h) * .6, fast = (1 - Math.cos(p * TAU)) / 2, way = p - Math.sin(p * TAU) / TAU
  if (fast > .02) glow(x, y, far * .55 * fast, .55 * fast, true)
  c.lineCap = 'round'
  for (const [i, [a, b, d]] of STARS.entries()) {
    if (rest > .98 && i % 3) continue
    const q = (b + t * .022 + way * (1 + i % 3)) % 1, r = q ** 1.8 * far + 12 * u, long = Math.min(r * .8, fast * (40 + q * 300) * u), o = a * TAU, cx = Math.cos(o), cy = Math.sin(o)
    c.globalAlpha = Math.min(1, q * 6) * (1 - q ** 6) * (.17 + fast * .75); c.strokeStyle = i % 3 ? main : light; c.lineWidth = (.9 + d * 1.6 * (.4 + q)) * u
    c.beginPath(); c.moveTo(x + cx * (r - long), y + cy * (r - long)); c.lineTo(x + cx * r + .1, y + cy * r); c.stroke()
  }
} }

/** Arms reach up from below the edge. Between, only their tips are there. */
const tendrils: Show = { long: 6000, draw({ c, w, h, u, main, light, deep, glow }, p, t, rest) {
  const up = ease(part(p, 0, .34)) * (1 - ease(part(p, .74, 1))), seen = .15 + up * .5
  // Fewer where there's little room.
  const arms = ARMS.slice(0, w > 520 ? 9 : 6)
  c.globalCompositeOperation = 'source-over'
  for (const [i, [a, b, d]] of arms.entries()) {
    // Taller towards the sides, so the middle stays readable.
    const k = (i + .5) / arms.length, tall = h * (.07 + up * (.16 + Math.abs(k - .5) * .85 + b * .1)), foot = w * (k + (a - .5) * .06), thick = (12 + d * 9) * u * (.55 + up * .45), n = 22, left: number[][] = [], right: number[][] = [], mid: number[][] = []
    for (let j = 0; j <= n; j++) { const f = j / n, sway = Math.sin(t * (.9 + d * .5) - f * 3.4 + i * 1.7) * f * (14 + 44 * up) * u, curl = Math.sin(f * 2.6 + i) * f * 30 * up * u * (k < .5 ? 1 : -1), x = foot + sway + curl, y = h + 6 - tall * f, wide = thick * (1 - f) ** .8 + .6 * u; left.push([x - wide, y]); right.unshift([x + wide, y]); mid.push([x, y, wide]) }
    c.beginPath(); for (const [x, y] of [...left, ...right]) c.lineTo(x, y); c.closePath()
    const g = c.createLinearGradient(0, h, 0, h - tall); g.addColorStop(0, '#0a0414'); g.addColorStop(.7, deep); g.addColorStop(1, main)
    c.globalAlpha = seen; c.fillStyle = g; c.fill(); c.lineWidth = 1.5 * u; c.strokeStyle = main; c.stroke()
    c.fillStyle = light; for (let j = 2; j < n - 2; j += 2) { const [x, y, wide] = mid[j]; c.globalAlpha = seen * (.35 + .4 * Math.sin(t * 2 - j * .6 + i) ** 2); c.beginPath(); c.arc(x + wide * (k < .5 ? .45 : -.45), y, wide * .26, 0, TAU); c.fill() }
  }
  c.globalCompositeOperation = 'lighter'
  const eyes = ease(part(p, .3, .4)) * (1 - ease(part(p, .68, .74))), blink = Math.abs(p - .54) < .012 ? .1 : 1
  if (rest) glow(w / 2, h, w * .3, rest * .1 * (1 + .4 * Math.sin(t)))
  if (eyes > 0) for (const s of [-1, 1]) { const x = w / 2 + s * 34 * u, y = h - 46 * u; glow(x, y, 52 * u, eyes * .8); c.globalAlpha = eyes; c.fillStyle = light; c.beginPath(); c.ellipse(x, y, 13 * u, 7.5 * u * eyes * blink, s * .28, 0, TAU); c.fill(); c.globalCompositeOperation = 'source-over'; c.fillStyle = '#0a0414'; c.beginPath(); c.ellipse(x, y, 2.6 * u, 6.6 * u * eyes * blink, 0, 0, TAU); c.fill(); c.globalCompositeOperation = 'lighter' }
} }
export const SHOWS: Record<Kind<'effect'>, Show> = { collapse, rift, meteors, warp, tendrils }
