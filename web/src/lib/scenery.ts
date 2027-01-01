/**
 * The pictures in the backgrounds Galaxy, Moonrise, Jellyfish and Blossom. Each function paints one layer, once: components/Scenery.tsx
 * puts them on top of each other, and styles/scenery.css moves them. Chance is always the same, so a scene looks the same each time.
 */
type G = CanvasRenderingContext2D
/** What a scene takes its colours from: the accent's hue, that of the background and how strong it is, dark or light. */
export interface Tone { hue: number; base: number; strong: number; light: boolean }
export type Painter = (g: G, w: number, h: number, t: Tone) => void

const TAU = Math.PI * 2
const ok = (l: number, c: number, h: number, a = 1) => `oklch(${l.toFixed(3)} ${c.toFixed(3)} ${(((h % 360) + 360) % 360).toFixed(1)} / ${Math.max(0, a).toFixed(3)})`
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const mix = (a: number, b: number, k: number) => a + (b - a) * k
/** Between two hues, the short way around. */
const turn = (a: number, b: number, k: number) => a + ((((b - a) % 360) + 540) % 360 - 180) * k
function dice(seed: number) {
  const next = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  return { next, in: (a: number, b: number) => a + (b - a) * next(), bell: () => (next() + next() + next() + next() - 2) / 2 }
}
/** Smooth noise from 0 to 1, in one or two directions. */
function noise(seed: number) {
  const at = (x: number, y: number) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1274126177); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296 }
  const one = (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), f = x - xi, k = y - yi, u = f * f * (3 - 2 * f), v = k * k * (3 - 2 * k)
    return mix(mix(at(xi, yi), at(xi + 1, yi), u), mix(at(xi, yi + 1), at(xi + 1, yi + 1), u), v)
  }
  return (x: number, y = 0, octaves = 5) => { let s = 0, a = 0.5, all = 0; for (let i = 0; i < octaves; i++) { s += a * one(x, y + i * 17); all += a; x *= 2.03; y *= 2.03; a *= 0.5 } return s / all }
}
function sheet(w: number, h: number, draw: (g: G) => void) { const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h); draw(c.getContext('2d')!); return c }
/** A soft round spot, as a stamp. */
const spot = (color: (a: number) => string, side = 64) => sheet(side, side, g => {
  const r = side / 2, k = g.createRadialGradient(r, r, 0, r, r, r)
  for (const [at, a] of [[0, 1], [0.2, 0.78], [0.45, 0.36], [0.7, 0.1], [1, 0]]) k.addColorStop(at, color(a))
  g.fillStyle = k; g.fillRect(0, 0, side, side)
})
const stamp = (g: G, s: HTMLCanvasElement, x: number, y: number, r: number, a: number, ry = r) => { g.globalAlpha = clamp(a); g.drawImage(s, x - r, y - ry, r * 2, ry * 2); g.globalAlpha = 1 }

// Galaxy

/** Its disk from above. The page tips it over and turns it. */
export const disk: Painter = (g, w, h, { hue, light }) => {
  const R = Math.min(w, h) / 2, d = dice(11), n = noise(5)
  g.translate(w / 2, h / 2)
  /** Where an arm is at this distance from the middle (0 to 1). The second pair is fainter. */
  const arm = (i: number, r: number) => i * (TAU / 4) + Math.log(r / 0.05) * 2.15
  const warm = (r: number) => clamp(1 - (r - 0.06) / 0.34)
  const tint = (r: number) => (r < 0.2 ? mix(62, 20, r / 0.2) : mix(hue + 42, hue - 48, clamp((r - 0.2) / 0.62)))
  const gas = Array.from({ length: 12 }, (_, i) => spot(a => ok(light ? 0.66 : 0.62, light ? 0.15 : 0.17, tint(i / 11), a)))
  // The disk as a whole glows a little, between the arms too.
  stamp(g, gas[8], 0, 0, R * 0.98, light ? 0.2 : 0.17); stamp(g, gas[4], 0, 0, R * 0.6, light ? 0.22 : 0.2); stamp(g, gas[1], 0, 0, R * 0.3, light ? 0.3 : 0.3)
  if (!light) g.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 1700; i++) {
    const r = 0.11 + 0.78 * d.next() ** 1.2, main = d.next() > 0.3, a = arm(main ? (d.next() > 0.5 ? 0 : 2) : d.next() > 0.5 ? 1 : 3, r) + (d.bell() * 0.8) / (0.5 + r), x = Math.cos(a) * r * R, y = Math.sin(a) * r * R
    const cloud = n(x / R * 5 + 9, y / R * 5 + 9)
    stamp(g, gas[Math.round(clamp(r + d.bell() * 0.08) * 11)], x, y, R * d.in(0.035, 0.115), (light ? 0.1 : 0.088) * (main ? 1 : 0.5) * (1 - r) ** 0.8 * 1.15 * clamp((cloud - 0.28) * 2.6))
  }
  // Dust on the inner side of the arms takes light away.
  g.globalCompositeOperation = 'destination-out'
  const dust = spot(a => `rgb(0 0 0 / ${a})`)
  for (let i = 0; i < 900; i++) {
    const r = 0.1 + 0.68 * d.next(), a = arm(d.next() > 0.5 ? 0 : 2, r) + 0.3 + d.bell() * 0.13 + (n(r * 14, i % 2 * 40, 3) - 0.5) * 0.5
    stamp(g, dust, Math.cos(a) * r * R, Math.sin(a) * r * R, R * d.in(0.008, 0.032), 0.2 * (1 - r))
  }
  g.globalCompositeOperation = light ? 'source-over' : 'lighter'
  // Stars of about the same colour are drawn at once: thousands of single ones take far longer.
  const px = R / 620, alike = new Map<string, Path2D>(), few = (v: number, n: number) => Math.round(v * n) / n
  for (let i = 0; i < 15000; i++) {
    const loose = d.next() < 0.3, r = 0.03 + 0.95 * d.next() ** (loose ? 0.9 : 1.15), a = loose ? d.next() * TAU : arm(Math.floor(d.next() * 4), r) - 0.1 + (d.bell() * 0.5) / (0.45 + r), big = d.next()
    const x = Math.cos(a) * r * R, y = Math.sin(a) * r * R, s = px * (big > 0.985 ? d.in(1.4, 1.9) : big > 0.85 ? d.in(0.85, 1.25) : d.in(0.45, 0.85))
    const q = few(r, 14), a1 = few((1 - r * 0.72) * d.in(0.25, 0.95), 8) || 0.1, color = light ? ok(0.46, 0.17, tint(q), a1 * 0.8) : ok(0.9, warm(q) * 0.05 + 0.045, d.next() > 0.9 ? 65 : tint(q), a1)
    let path = alike.get(color); if (!path) alike.set(color, (path = new Path2D()))
    path.moveTo(x + s, y); path.arc(x, y, s, 0, TAU)
  }
  for (const [color, path] of alike) { g.fillStyle = color; g.fill(path) }
  // Where stars are born: small pink knots along the arms.
  const knot = spot(a => ok(light ? 0.62 : 0.76, 0.17, hue + 48, a)), white = spot(a => ok(light ? 0.55 : 0.97, light ? 0.18 : 0.03, hue + 30, a))
  for (let i = 0; i < 70; i++) {
    const r = d.in(0.22, 0.82), a = arm(d.next() > 0.5 ? 0 : 2, r) + d.bell() * 0.16, x = Math.cos(a) * r * R, y = Math.sin(a) * r * R, s = R * d.in(0.008, 0.02)
    stamp(g, knot, x, y, s, 0.55 * (1 - r * 0.5)); stamp(g, white, x, y, s * 0.3, 0.8)
  }
}
/** The bright middle, which stays round. */
export const bulge: Painter = (g, w, h, { hue, light }) => {
  const r = w / 2, k = g.createRadialGradient(r, h / 2, 0, r, h / 2, r)
  const stops: [number, number, number, number, number][] = light
    ? [[0, 0.99, 0.02, 80, 1], [0.07, 0.95, 0.06, 75, 0.95], [0.17, 0.84, 0.12, 45, 0.62], [0.36, 0.76, 0.14, hue + 30, 0.28], [0.66, 0.7, 0.13, hue, 0.08], [1, 0.7, 0.13, hue, 0]]
    : [[0, 0.99, 0.02, 80, 1], [0.06, 0.95, 0.06, 75, 0.94], [0.15, 0.8, 0.12, 55, 0.56], [0.34, 0.66, 0.17, hue + 40, 0.24], [0.64, 0.55, 0.17, hue, 0.07], [1, 0.5, 0.16, hue, 0]]
  for (const [at, l, c, hh, a] of stops) k.addColorStop(at, ok(l, c, hh, a))
  g.fillStyle = k; g.translate(0, h / 2); g.scale(1, h / w); g.translate(0, -h / 2); g.fillRect(0, -h, w, h * 3)
}
/** The space around it, and a second galaxy far away. */
export const deepSpace: Painter = (g, w, h, { hue, light }) => {
  const d = dice(3), veil = spot(a => ok(light ? 0.72 : 0.5, 0.14, hue - 30, a), 128), rose = spot(a => ok(light ? 0.78 : 0.52, 0.13, hue + 45, a), 128)
  stamp(g, veil, w * 0.6, h * 0.46, w * 0.62, light ? 0.2 : 0.24, h * 0.66); stamp(g, rose, w * 0.1, h * 0.95, w * 0.42, light ? 0.13 : 0.13, h * 0.5)
  g.save(); g.translate(w * 0.13, h * 0.74); g.rotate(0.6); g.scale(1, 0.3)
  const s = Math.min(w, h) * 0.05, far = spot(a => ok(light ? 0.6 : 0.8, 0.1, hue + 20, a)), heart = spot(a => ok(light ? 0.5 : 0.97, light ? 0.12 : 0.04, 70, a))
  stamp(g, far, 0, 0, s, 0.34); stamp(g, far, 0, 0, s * 0.5, 0.5); stamp(g, heart, 0, 0, s * 0.2, 0.9, s * 0.4)
  for (let i = 0; i < 130; i++) { const r = d.next() ** 0.8, a = (i % 2) * Math.PI + r * 5 + d.bell() * 0.5; stamp(g, far, Math.cos(a) * r * s * 0.9, Math.sin(a) * r * s * 0.9, s * 0.07, 0.35 * (1 - r)) }
  g.restore()
}

// Moonrise

/** Where the moon is, as parts of the picture. */
export const MOON = { x: 0.67, y: 0.3 }
export const sky: Painter = (g, w, h, { hue, base, strong, light }) => {
  const k = g.createLinearGradient(0, 0, 0, h * 0.86)
  const stops: [number, string][] = light
    ? [[0, ok(0.93, 0.035 * strong, base)], [0.35, ok(0.93, 0.045, hue - 20)], [0.62, ok(0.94, 0.05, hue + 35)], [0.84, ok(0.95, 0.05, 55)], [1, ok(0.95, 0.03, 70)]]
    : [[0, ok(0.145, 0.035 * strong, base)], [0.34, ok(0.205, 0.07, hue - 18)], [0.62, ok(0.33, 0.115, hue + 8)], [0.84, ok(0.46, 0.125, hue + 42)], [1, ok(0.54, 0.11, hue + 62)]]
  for (const [at, c] of stops) k.addColorStop(at, c)
  g.fillStyle = k; g.fillRect(0, 0, w, h)
  const halo = spot(a => (light ? ok(0.99, 0.03, 80, a) : ok(0.72, 0.13, hue + 20, a)), 128)
  stamp(g, halo, w * MOON.x, h * MOON.y, h * 0.62, light ? 0.95 : 0.3); stamp(g, halo, w * MOON.x, h * MOON.y, h * 0.27, light ? 0.8 : 0.34)
  if (light) return
  const d = dice(21)
  for (let i = 0; i < w / 7; i++) { const y = d.next() ** 1.5 * 0.55; g.fillStyle = ok(0.95, 0.03, d.next() > 0.85 ? 70 : hue, (1 - y / 0.56) * d.in(0.25, 0.9)); g.beginPath(); g.arc(d.next() * w, y * h, d.in(0.4, 1.15), 0, TAU); g.fill() }
}
export const moon: Painter = (g, w, h, { hue, light }) => {
  const R = w / 2, r = R * 0.94, n = noise(77), d = dice(5), pits = Array.from({ length: 15 }, () => { const a = d.next() * TAU, r = Math.sqrt(d.next()) * 0.86; return [Math.cos(a) * r, Math.sin(a) * r, d.in(0.02, 0.085) * (1 - r * 0.4)] }), side = Math.min(420, Math.ceil(w * 2)), c = sheet(side, side, m => {
    const img = m.createImageData(side, side)
    if (!light) for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
      const u = (x / side) * 2 - 1, v = (y / side) * 2 - 1, q = u * u + v * v, i = (y * side + x) * 4
      if (q > 1) continue
      const z = Math.sqrt(1 - q), px = u / (0.55 + z * 0.6), py = v / (0.55 + z * 0.6)
      const sea = clamp((n(px * 1.5 + 4.2, py * 1.5 + 8.1, 3) - 0.5) * 7) * clamp((0.86 - q) * 4), rough = n(px * 12 + 3, py * 12 + 5, 3) - 0.5
      let pit = 0
      for (const [cx, cy, cr] of pits) { const f = Math.hypot(u - cx, v - cy) / cr; if (f < 1.25) pit += f < 0.82 ? -0.03 : 0.05 * (1 - Math.abs(f - 1) / 0.25) }
      const lit = 0.9 + z * 0.1 - sea * 0.17 + rough * 0.1 + pit
      img.data[i] = 255 * clamp(lit * 0.99); img.data[i + 1] = 247 * clamp(lit * 0.965); img.data[i + 2] = 250 * clamp(lit); img.data[i + 3] = 255
    }
    if (!light) return m.putImageData(img, 0, 0)
    // By day it's the sun, low and pale.
    const k = m.createLinearGradient(0, 0, 0, side); k.addColorStop(0, ok(0.995, 0.02, 90)); k.addColorStop(1, ok(0.93, 0.08, 75)); m.fillStyle = k; m.fillRect(0, 0, side, side)
  })
  g.save(); g.beginPath(); g.arc(R, h / 2, r, 0, TAU); g.clip(); g.drawImage(c, R - r, h / 2 - r, r * 2, r * 2)
  // Haze in front of its lower half.
  const k = g.createLinearGradient(0, h / 2 - r, 0, h / 2 + r); k.addColorStop(0.25, ok(0.6, 0.13, hue + 25, 0)); k.addColorStop(1, light ? ok(0.88, 0.1, 50, 0.35) : ok(0.6, 0.15, hue + 30, 0.62))
  g.fillStyle = k; g.fillRect(0, 0, w, h); g.restore()
}
/** One mountain range, from the farthest (0) to the nearest (4). Near ones carry a forest. */
export const range = (k: number): Painter => (g, w, h, { hue, base, strong, light }) => {
  const n = noise(31 + k * 13), d = dice(50 + k), near = k / 4, top = h * [0.53, 0.6, 0.69, 0.79, 0.9][k], tall = h * [0.2, 0.19, 0.16, 0.12, 0.07][k], wide = h * [0.62, 0.55, 0.62, 0.8, 1][k]
  const line = (x: number) => {
    const broad = n(x / wide + 7, 0, 2), fine = 1 - Math.abs(n(x / (wide * 0.42) + 30, 3, 5) * 2 - 1)
    return top - tall * ((broad - 0.5) * 1.5 + (k < 3 ? (fine - 0.72) * 1.35 : (n(x / 60, 9, 3) - 0.5) * 0.35))
  }
  const ink = (l: number, a = 1) => ok(l, mix(light ? 0.08 : 0.105, (light ? 0.065 : 0.036) * strong, near), turn(hue + 22, base, near), a)
  const rock = light ? mix(0.85, 0.66, near ** 0.85) : mix(0.37, 0.115, near ** 0.7), mist = light ? mix(0.94, 0.8, near) : mix(0.47, 0.13, near)
  const shape = () => { g.beginPath(); g.moveTo(-2, h + 2); for (let x = -2; x <= w + 2; x += 1.5) g.lineTo(x, line(x)); g.lineTo(w + 2, h + 2); g.closePath() }
  const fill = g.createLinearGradient(0, top - tall, 0, Math.min(h, top + tall * 1.7))
  fill.addColorStop(0, ink(rock)); fill.addColorStop(0.45, ink(mix(rock, mist, 0.25))); fill.addColorStop(1, ink(mist))
  shape(); g.fillStyle = fill; g.fill()
  if (k < 3) {
    // Rock with the light of the moon on it, worked out on a coarse grid: ribs run down from the line of the peaks, and mist swallows them further below.
    const cell = Math.max(1.6, w / 900), y0 = top - tall * 1.5, deep = tall * 2.5, W = Math.ceil(w / cell), H = Math.ceil(deep / cell), m = noise(90 + k), s = tall * 0.5
    const ribs = (x: number, y: number) => 1 - Math.abs(m(x / s + 40, y / (s * 1.9), 4) * 2 - 1)
    const relief = (color: string, pick: (v: number) => number, all: Float32Array) => sheet(W, H, q => { q.fillStyle = color; q.fillRect(0, 0, W, H); const img = q.getImageData(0, 0, W, H); for (let i = 0; i < all.length; i++) img.data[i * 4 + 3] = 255 * clamp(pick(all[i])); q.putImageData(img, 0, 0) })
    const face = new Float32Array(W * H)
    for (let i = 0; i < W; i++) {
      const x = i * cell, y1 = line(x), lean = clamp((line(x + 10) - line(x - 10)) / 20, -1, 1), sun = clamp((w * MOON.x - x) / (h * 0.09), -1, 1)
      for (let j = Math.max(0, Math.floor((y1 - y0) / cell) - 1); j < H; j++) {
        // Following the slope sideways makes the ribs fan out from the peaks.
        const down = Math.max(0, y0 + j * cell - y1)
        if (down > tall * 1.1) break
        const xx = x - lean * down * 0.55, rib = (ribs(xx + 4, down) - ribs(xx - 4, down)) * 3.4
        face[j * W + i] = clamp(sun * (lean * 1.05 * Math.exp(-down / (tall * 0.55)) - rib), -1, 1) * clamp(1 - down / (tall * 1.15)) ** 1.2
      }
    }
    g.save(); shape(); g.clip(); g.imageSmoothingQuality = 'high'
    const l = light ? 0.985 : mix(0.66, 0.4, k / 2)
    g.drawImage(relief(ok(l, light ? 0.015 : 0.085, hue + 35), v => v * (light ? 0.8 : 0.62), face), 0, y0, W * cell, H * cell)
    g.drawImage(relief(ink(rock * (light ? 0.8 : 0.55)), v => -v * 0.7, face), 0, y0, W * cell, H * cell)
    g.restore()
  } else {
    g.fillStyle = ink(rock)
    const size = h * (k === 3 ? 0.03 : 0.072)
    for (let x = -10; x < w + 10; x += size * d.in(0.1, 0.34)) {
      if (n(x / (size * 7), 40, 2) < 0.26) continue
      const s = size * d.in(0.5, 1.15) * (0.6 + n(x / (size * 6), 44, 2) * 0.8), y = line(x) + s * 0.12, tiers = k === 3 ? 4 : 8
      g.beginPath(); g.moveTo(x, y - s)
      for (const side of [1, -1]) for (let j = 1; j <= tiers; j++) { const t = side > 0 ? j / tiers : 1 - (j - 1) / tiers, reach = s * 0.2 * t ** 0.85 * (0.85 + d.next() * 0.3); if (side > 0) { g.lineTo(x + reach, y - s * (1 - t) + s * 0.035); g.lineTo(x + reach * 0.45, y - s * (1 - t)) } else { g.lineTo(x - reach * 0.45, y - s * (1 - t)); g.lineTo(x - reach, y - s * (1 - t) + s * 0.035) } }
      g.closePath(); g.fill()
    }
  }
}
/** Mist between two ranges. */
export const mist = (seed: number): Painter => (g, w, h, { hue, light }) => {
  const n = noise(seed), W = 220, H = 48, c = sheet(W, H, m => {
    m.fillStyle = light ? ok(0.98, 0.015, hue + 30) : ok(0.58, 0.11, hue + 28); m.fillRect(0, 0, W, H)
    const img = m.getImageData(0, 0, W, H)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = y / (H - 1), edge = Math.sin(Math.PI * v) ** 1.3 * Math.sin(Math.PI * clamp(x / (W - 1))) ** 0.5; img.data[(y * W + x) * 4 + 3] = 255 * clamp((n(x / 34, y / 9, 4) - 0.34) * 2.1) * edge }
    m.putImageData(img, 0, 0)
  })
  g.imageSmoothingQuality = 'high'; g.globalAlpha = light ? 0.85 : 0.5; g.drawImage(c, 0, 0, w, h)
}

// Jellyfish

export const water: Painter = (g, w, h, { hue, light }) => {
  const a = spot(x => (light ? ok(0.99, 0.02, hue - 30, x) : ok(0.6, 0.15, hue - 22, x)), 128), b = spot(x => ok(light ? 0.76 : 0.42, 0.13, hue - 45, x), 128)
  stamp(g, b, w * 0.5, h * 0.2, w * 0.85, light ? 0.45 : 0.42, h * 0.95); stamp(g, a, w * 0.56, -h * 0.05, w * 0.5, light ? 0.9 : 0.42, h * 0.5)
  const k = g.createLinearGradient(0, h * 0.5, 0, h); k.addColorStop(0, ok(light ? 0.72 : 0.1, 0.07, hue - 30, 0)); k.addColorStop(1, ok(light ? 0.72 : 0.1, light ? 0.09 : 0.05, hue - 30, light ? 0.42 : 0.7))
  g.fillStyle = k; g.fillRect(0, 0, w, h)
}
/** Light that falls in from above. */
export const rays = (seed: number): Painter => (g, w, h, { hue, light }) => {
  const d = dice(seed), W = 420, H = Math.round((W * h) / w), x0 = W * 0.56, y0 = -H * 0.5, beams = Array.from({ length: 9 }, () => [d.in(-0.62, 0.62), d.in(0.015, 0.06), d.in(0.3, 1)])
  g.imageSmoothingQuality = 'high'
  g.drawImage(sheet(W, H, q => {
    q.fillStyle = light ? '#fff' : ok(0.8, 0.1, hue - 15); q.fillRect(0, 0, W, H)
    const img = q.getImageData(0, 0, W, H)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const a = Math.atan2(x - x0, y - y0), far = Math.hypot(x - x0, y - y0) / H
      let v = 0; for (const [at, half, power] of beams) v += power * Math.exp(-(((a - at) / half) ** 2) * 1.6)
      // A grain of chance keeps such faint light from showing steps.
      img.data[(y * W + x) * 4 + 3] = 255 * v * (light ? 0.6 : 0.17) * clamp((1.42 - far) / 0.92) ** 1.5 + d.next()
    }
    q.putImageData(img, 0, 0)
  }), 0, 0, w, h)
}
/** Its bell. One unit is half its width, and its rim is at 0. */
export const bell: Painter = (g, w, h, { hue, light }) => {
  const u = w / 2.6, d = dice(8), H = hue + 14
  g.translate(w / 2, h * 0.74); g.scale(u, u)
  const glow = spot(a => ok(light ? 0.8 : 0.66, 0.16, H, a), 128)
  stamp(g, glow, 0, -0.35, 1.28, light ? 0.3 : 0.34, 1.1)
  const dome = () => {
    g.beginPath(); g.moveTo(-1, 0.02); g.bezierCurveTo(-1.06, -0.62, -0.62, -1.06, 0, -1.06); g.bezierCurveTo(0.62, -1.06, 1.06, -0.62, 1, 0.02)
    const n = 12; for (let i = 0; i < n; i++) { const a = 1 - (i * 2) / n, b = 1 - ((i + 1) * 2) / n, sag = (x: number) => 0.02 + 0.13 * (1 - x * x); g.quadraticCurveTo((a + b) / 2, sag((a + b) / 2) + 0.085, b, sag(b)) }
    g.closePath()
  }
  // The far side of the rim, seen through the bell.
  const body = g.createRadialGradient(0, -0.2, 0.05, 0, -0.3, 1.1), B = (l: number, c: number, hh: number, a: number) => ok(light ? 1 - (1 - l) * 0.75 : l, c, hh, a)
  body.addColorStop(0, B(0.72, 0.15, H + 22, 0.5)); body.addColorStop(0.45, B(0.6, 0.17, H, 0.34)); body.addColorStop(0.8, B(0.68, 0.16, H - 14, 0.44)); body.addColorStop(1, B(0.88, 0.09, H - 20, 0.85))
  dome(); g.fillStyle = body; g.fill()
  g.save(); dome(); g.clip()
  const rim = light ? (a: number) => ok(0.5, 0.17, H, a) : (a: number) => ok(0.93, 0.06, H, a)
  g.lineCap = 'round'
  for (let i = -7; i <= 7; i++) {
    const t = i / 7.4, x = Math.sin(t * 1.5), k = g.createLinearGradient(0, -1, 0, 0.1); k.addColorStop(0, rim(0)); k.addColorStop(0.45, rim(0.1)); k.addColorStop(1, rim(0.5))
    g.strokeStyle = k; g.lineWidth = 0.011; g.beginPath(); g.moveTo(x * 0.1, -1.02); g.bezierCurveTo(x * 0.72, -0.9, x * 1.06, -0.5, x * 1.0, 0.16); g.stroke()
  }
  for (let i = 0; i < 90; i++) { const a = d.next() * TAU, r = Math.sqrt(d.next()), x = Math.cos(a) * r * 0.9, y = -0.5 + Math.sin(a) * r * 0.5; g.fillStyle = rim(d.in(0.1, 0.45)); g.beginPath(); g.arc(x, y, d.in(0.004, 0.012), 0, TAU); g.fill() }
  g.restore()
  // Four glowing rings in the middle, like a moon jelly has.
  const ring = light ? (a: number) => ok(0.58, 0.2, H + 30, a) : (a: number) => ok(0.86, 0.13, H + 36, a)
  for (const [x, y, s] of [[-0.3, -0.46, 1], [0.3, -0.46, 1], [-0.11, -0.66, 0.72], [0.11, -0.66, 0.72]]) {
    stamp(g, spot(a => ring(a)), x, y, 0.3 * s, 0.34)
    for (const [lw, a] of [[0.085, 0.22], [0.045, 0.45], [0.016, 0.9]]) { g.strokeStyle = ring(a); g.lineWidth = lw * s; g.beginPath(); g.ellipse(x, y, 0.17 * s, 0.11 * s, x * 0.9, 0.75 * Math.PI - (x < 0 ? 0.3 : -0.3), 2.3 * Math.PI - (x < 0 ? 0.3 : -0.3)); g.stroke() }
  }
  // Light along the edge.
  for (const [lw, a] of [[0.07, 0.1], [0.032, 0.26], [0.012, 0.85]]) { dome(); g.strokeStyle = rim(a); g.lineWidth = lw; g.stroke() }
  const shine = g.createLinearGradient(-0.7, -1, 0.1, -0.5); shine.addColorStop(0, ok(1, 0, 0, light ? 0.9 : 0.5)); shine.addColorStop(1, ok(1, 0, 0, 0))
  g.strokeStyle = shine; g.lineWidth = 0.05; g.beginPath(); g.moveTo(-0.83, -0.38); g.bezierCurveTo(-0.74, -0.7, -0.5, -0.88, -0.2, -0.93); g.stroke()
}
/** Everything that hangs from it: hair-thin tentacles and four ruffled arms. Same unit, and the rim is at the top. */
export const arms: Painter = (g, w, h, { hue, light }) => {
  const u = w / 2.6, d = dice(19), H = hue + 14, long = h / u - 0.15
  g.translate(w / 2, 0.06 * u); g.scale(u, u); g.lineCap = 'round'
  const c = light ? (l: number, a: number, hh = H) => ok(l * 0.62, 0.17, hh, a) : (l: number, a: number, hh = H) => ok(l, 0.11, hh, a)
  const wave = (x: number, phase: number, reach: number, pull: number) => (t: number) => [x * (1 - pull * t) + Math.sin(t * 7 + phase) * reach * t + Math.sin(t * 2.6 + phase * 0.6) * reach * 1.5 * t, t] as const
  for (let i = 0; i < 34; i++) {
    const x = Math.sin((i / 33 - 0.5) * 2.9), len = long * d.in(0.5, 0.97), p = wave(x * 0.97, x * 1.6 + d.in(-0.5, 0.5), 0.13, 0.3), y0 = 0.1 * (1 - x * x), k = g.createLinearGradient(0, 0, 0, len)
    k.addColorStop(0, c(0.88, 0.72)); k.addColorStop(0.4, c(0.8, 0.36)); k.addColorStop(1, c(0.7, 0)); g.strokeStyle = k; g.lineWidth = d.in(0.008, 0.016)
    g.beginPath(); for (let j = 0; j <= 50; j++) { const [px, t] = p(j / 50); j ? g.lineTo(px, y0 + t * len) : g.moveTo(px, y0) } g.stroke()
  }
  for (const [x, phase, len] of [[-0.3, 0.2, 0.74], [0.32, 1.1, 0.7], [-0.1, 2, 0.88], [0.12, 2.9, 0.8]]) {
    const p = wave(x, phase, 0.14, 0.4), L = long * len, N = 130
    // A ribbon whose two edges fold on their own.
    for (const [side, hh, a] of [[-1, H + 30, 0.3], [1, H - 6, 0.3], [0, H + 20, 0.5]]) {
      const k = g.createLinearGradient(0, 0, 0, L); k.addColorStop(0, c(0.9, 0, hh)); k.addColorStop(0.12, c(0.9, a + 0.2, hh)); k.addColorStop(0.5, c(0.8, a * 0.8, hh)); k.addColorStop(1, c(0.7, 0, hh))
      const edge = (t: number, s: number) => s * (0.035 + 0.1 * Math.sin(Math.PI * Math.min(1, t * 1.15 + 0.1)) * (0.62 + 0.38 * Math.sin(t * 46 + phase * 5 + s * 1.3)))
      g.beginPath()
      for (let j = 0; j <= N; j++) { const t = j / N, [px] = p(t), y = t * L; j ? g.lineTo(px + edge(t, side || -0.28), y) : g.moveTo(px + edge(t, side || -0.28), y) }
      for (let j = N; j >= 0; j--) { const t = j / N, [px] = p(t); g.lineTo(px + (side ? 0 : edge(t, 0.28)), t * L) }
      g.closePath(); g.fillStyle = k; g.fill()
      if (side) { g.strokeStyle = k; g.lineWidth = 0.012; g.beginPath(); for (let j = 0; j <= N; j++) { const t = j / N, [px] = p(t); j ? g.lineTo(px + edge(t, side), t * L) : g.moveTo(px + edge(t, side), 0) } g.stroke() }
    }
  }
}
/** Seaweed in the corners. */
export const kelp = (near: boolean): Painter => (g, w, h, { hue, base, light }) => {
  const d = dice(near ? 60 : 44), l = light ? (near ? 0.52 : 0.7) : near ? 0.1 : 0.17
  for (let i = 0; i < (near ? 13 : 20); i++) {
    const left = i % 5 < 3, off = d.next() ** 1.4 * (near ? 0.2 : 0.34), x = left ? w * off : w * (1 - off), tall = h * (near ? d.in(0.18, 0.52) : d.in(0.24, 0.66)) * (1 - off * 1.9), lean = (left ? 1 : -1) * d.in(0, 0.12) * tall, ph = d.next() * TAU, s = h * (near ? 0.03 : 0.021)
    const at = (t: number) => [x + lean * t * t + Math.sin(t * 5 + ph) * s * 0.9 * t, h + 4 - t * tall] as const
    const k = g.createLinearGradient(0, h - tall, 0, h); k.addColorStop(0, ok(l * (light ? 1.06 : 1.5), 0.08, hue - 20, near ? 0.92 : 0.7)); k.addColorStop(1, ok(l * (light ? 1 : 0.85), 0.05, base, near ? 1 : 0.8))
    g.strokeStyle = g.fillStyle = k; g.lineWidth = s * 0.12; g.beginPath(); for (let j = 0; j <= 30; j++) { const [px, py] = at(j / 30); j ? g.lineTo(px, py) : g.moveTo(px, py) } g.stroke()
    for (let j = 1, n = Math.round(tall / (s * 0.62)); j <= n; j++) {
      const t = j / n, [px, py] = at(t), side = j % 2 ? 1 : -1, size = s * (1.55 - t * 0.85) * d.in(0.85, 1.15), a = -Math.PI / 2 + side * mix(1.0, 0.3, t) + Math.sin(t * 5 + ph) * 0.25
      g.save(); g.translate(px, py); g.rotate(a); g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(size * 0.35, -size * 0.3, size * 0.9, -size * 0.2, size * 1.35, size * 0.06); g.bezierCurveTo(size * 0.85, size * 0.24, size * 0.35, size * 0.16, 0, 0); g.fill(); g.restore()
    }
  }
}

// Blossom

export const evening: Painter = (g, w, h, { hue, light }) => {
  const d = dice(12), a = spot(x => ok(light ? 0.99 : 0.55, light ? 0.025 : 0.14, hue + 28, x), 128), b = spot(x => ok(light ? 0.83 : 0.4, light ? 0.085 : 0.13, hue + 8, x), 128), lamp = spot(x => ok(light ? 0.9 : 0.72, light ? 0.08 : 0.12, 62, x), 128)
  stamp(g, b, w * 0.28, h * 0.1, w * 0.7, light ? 0.55 : 0.4, h * 0.95); stamp(g, a, w * 0.74, h * 0.72, w * 0.55, light ? 0.8 : 0.26, h * 0.7); stamp(g, lamp, w * 0.83, h * 0.9, w * 0.34, light ? 0.4 : 0.2, h * 0.42)
  // Lights out of focus: even inside, with a brighter edge.
  for (let i = 0; i < 46; i++) {
    const x = d.next() * w, y = h * (1 - d.next() ** 1.5 * 0.85), r = Math.min(w, h) * d.in(0.01, 0.052), hh = d.next() > 0.68 ? 60 : hue + d.in(0, 45), p = d.in(0.05, 0.17) * (light ? 1.5 : 1), k = g.createRadialGradient(x, y, 0, x, y, r)
    const l = light ? (d.next() > 0.5 ? 1 : 0.84) : 0.76, c = light && l === 1 ? 0 : 0.12
    k.addColorStop(0, ok(l, c, hh, p * 0.5)); k.addColorStop(0.82, ok(l, c, hh, p * 0.85)); k.addColorStop(0.92, ok(l, c, hh, p * 1.3)); k.addColorStop(1, ok(l, c, hh, 0)); g.fillStyle = k; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill()
  }
}
/** The outline of one petal, from its root at 0 to its notch at -1. */
const PETAL = 'M0 0C-.2-.14-.5-.46-.42-.8C-.38-.97-.2-1.04-.07-1L0-.89L.07-1C.2-1.04 .38-.97 .42-.8C.5-.46 .2-.14 0 0Z'
/** One that falls. */
export const petal: Painter = (g, w, h, { hue, light }) => {
  const k = Math.min(w, h / 1.07), fill = g.createLinearGradient(0, 0, 0, h)
  fill.addColorStop(0, light ? ok(0.88, 0.07, hue + 22) : ok(0.94, 0.04, hue + 22)); fill.addColorStop(1, light ? ok(0.7, 0.16, hue + 36) : ok(0.72, 0.14, hue + 36))
  const place = new DOMMatrix([k, 0, 0, k, w / 2, h / 2 + k * 0.515]), shape = new Path2D(); shape.addPath(new Path2D(PETAL), place); g.fillStyle = fill; g.fill(shape)
}
/** Blossoms seen from several sides. */
function blossoms({ hue, light }: Tone, side: number, dim: number) {
  const d = dice(70), petal = new Path2D(PETAL)
  return Array.from({ length: 9 }, (_, v) => sheet(side, side, g => {
    const tilt = v < 4 ? d.in(0.82, 1) : d.in(0.5, 0.75), turn = d.next() * TAU, deep = v % 3 === 2 ? 0.05 : 0
    g.translate(side / 2, side / 2); g.rotate(d.next() * TAU); g.scale(side * 0.47, side * 0.47 * tilt)
    const L = (l: number) => l - dim * (light ? 0.4 : 1), fill = g.createRadialGradient(0, 0, 0.04, 0, 0, 1)
    fill.addColorStop(0, ok(L(light ? 0.66 : 0.58), 0.19, hue + 46)); fill.addColorStop(0.24, ok(L(light ? 0.8 : 0.72), 0.13, hue + 34)); fill.addColorStop(0.62, ok(L((light ? 0.9 : 0.84) - deep), 0.075 + deep, hue + 26)); fill.addColorStop(1, ok(L((light ? 0.955 : 0.93) - deep), 0.035 + deep, hue + 22))
    for (const i of [0, 2, 4, 1, 3]) {
      g.save(); g.rotate(turn + (i * TAU) / 5 + d.in(-0.07, 0.07)); g.scale(1.08, d.in(0.9, 1.02))
      // Each one throws a little shadow on the next.
      g.shadowColor = ok(light ? 0.5 : 0.25, 0.13, hue + 35, light ? 0.3 : 0.5); g.shadowBlur = side * 0.045; g.fillStyle = fill; g.fill(petal); g.shadowColor = 'transparent'
      g.strokeStyle = ok(L(light ? 0.76 : 0.7), 0.12, hue + 34, 0.28); g.lineWidth = 0.014; for (const s of [-0.13, 0, 0.13]) { g.beginPath(); g.moveTo(s * 0.25, -0.2); g.quadraticCurveTo(s * 1.5, -0.5, s * 1.6, -0.8); g.stroke() }
      g.restore()
    }
    for (let i = 0; i < 15; i++) { const a = (i / 15) * TAU + d.in(-0.12, 0.12), r = d.in(0.22, 0.42); g.strokeStyle = ok(L(0.95), 0.03, hue + 30, 0.9); g.lineWidth = 0.014; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * r, Math.sin(a) * r); g.stroke(); g.fillStyle = ok(L(light ? 0.72 : 0.84), 0.14, 72); g.beginPath(); g.arc(Math.cos(a) * r, Math.sin(a) * r, 0.032, 0, TAU); g.fill() }
  }))
}
/** A branch of a cherry tree, growing from a corner. `far` ones are dimmer and out of focus. */
export const branch = (seed: number, from: [number, number, number], far = false, size = 1): Painter => (g, w, h, t) => {
  const d = dice(seed), { hue, base, light } = t, unit = Math.min(h, w * 0.7), flowers = blossoms(t, far ? 72 : 128, far ? 0.26 : 0.07), spots: [number, number, number][] = [], buds: [number, number, number][] = [], petal = new Path2D(PETAL)
  const bark = (k: number) => (light ? ok(mix(0.5, 0.36, k) + (far ? 0.24 : 0), 0.055, base + 30) : ok(mix(0.24, 0.17, k) + (far ? 0.02 : 0), 0.045, base + 15))
  const limbs: { x: number; y: number; r: number; lit: number }[] = []
  /** Cherry branches grow in short, slightly bent pieces. */
  const grow = (x: number, y: number, a: number, len: number, r: number, level: number) => {
    const steps = Math.max(5, Math.round(len / (unit * 0.016))), home = a
    for (let i = 0; i < steps; i++) {
      const k = i / steps, rr = r * (1 - k * 0.72) + 0.5
      if (i % 4 === 0) a = home + d.in(-0.3, 0.3)
      const nx = x + Math.cos(a) * (len / steps), ny = y + Math.sin(a) * (len / steps), pieces = Math.ceil(len / steps / 1.5)
      for (let j = 0; j < pieces; j++) limbs.push({ x: mix(x, nx, j / pieces), y: mix(y, ny, j / pieces), r: rr * (1 + 0.09 * Math.sin(limbs.length * 0.11)), lit: level })
      x = nx; y = ny
      if (level < 3 && i > steps * 0.14 && i % (level ? 5 : 4) === 1) grow(x, y, a + (d.next() > 0.5 ? 1 : -1) * d.in(0.45, 0.95), len * d.in(0.28, 0.5) * (1 - k * 0.45), rr * 0.6, level + 1)
      if (level && i > steps * 0.35 && d.next() < (level > 1 ? 0.2 : 0.1)) spots.push([x + d.bell() * unit * 0.02, y + d.bell() * unit * 0.02, d.next()])
    }
    if (d.next() > 0.3) spots.push([x, y, d.next()]); if (d.next() > 0.3) buds.push([x, y, a])
  }
  grow(w * from[0], h * from[1], from[2], unit * size * (far ? 0.72 : 0.92), unit * size * (far ? 0.011 : 0.0165), 0)
  for (const [shift, tone] of far ? [[0, 0.4]] : [[0, 1], [-0.3, 0]] as const) { g.fillStyle = bark(tone); g.beginPath(); for (const p of limbs) { const r = tone === 0 ? p.r * 0.55 : p.r; g.moveTo(p.x + r, p.y + shift * p.r); g.arc(p.x, p.y + shift * p.r, r, 0, TAU) } g.fill() }
  for (const [x, y, a] of buds) for (let i = 0; i < 2; i++) {
    const b = a + d.in(-0.7, 0.7), l = unit * d.in(0.02, 0.036), ex = x + Math.cos(b) * l, ey = y + Math.sin(b) * l + l * 0.35, s = unit * 0.014
    g.strokeStyle = ok(light ? 0.55 : 0.38, 0.1, hue + 50); g.lineWidth = unit * 0.0018; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(b) * l * 0.7, y + Math.sin(b) * l * 0.5, ex, ey); g.stroke()
    g.save(); g.translate(ex, ey); g.rotate(b + Math.PI / 2 + 0.3); g.scale(s, s * 1.15); g.fillStyle = ok((light ? 0.76 : 0.7) - (far ? 0.2 : 0), 0.15, hue + 36); g.fill(petal); g.restore()
  }
  // First those behind, in the shade, then the others.
  const shade = far ? flowers : blossoms(t, 96, 0.2)
  for (const back of [true, false]) for (const [x, y, v] of spots) for (let i = 0, n = back ? (v > 0.4 ? 2 : 1) : v > 0.72 ? 3 : v > 0.3 ? 2 : 1; i < n; i++) {
    const s = unit * (far ? d.in(0.018, 0.028) : d.in(0.016, 0.032)), a = d.next() * TAU, off = back ? s * d.in(0.7, 1.3) : i ? s * d.in(0.8, 1.35) : 0
    g.save(); g.translate(x + Math.cos(a) * off, y + Math.sin(a) * off); g.rotate(d.next() * TAU); g.globalAlpha = far ? 0.75 : 1; g.drawImage((back ? shade : flowers)[Math.floor(d.next() * 9)], -s, -s, s * 2, s * 2); g.restore()
  }
}
