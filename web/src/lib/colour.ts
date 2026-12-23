/** Colours, and finding the ones that make up a picture. Compared in OKLab, where equal steps look equal. */
export type Rgb = [number, number, number]
export interface Lch { l: number; c: number; h: number }

const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), gam = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)
function lab([r, g, b]: Rgb): Rgb {
  const [x, y, z] = [lin(r / 255), lin(g / 255), lin(b / 255)]
  const l = Math.cbrt(0.4122214708 * x + 0.5363325363 * y + 0.0514459929 * z), m = Math.cbrt(0.2119034982 * x + 0.6806995451 * y + 0.1073969566 * z), s = Math.cbrt(0.0883024619 * x + 0.2817188376 * y + 0.6299787005 * z)
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
}
function unlab([L, a, b]: Rgb): Rgb {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map(v => Math.round(Math.min(1, Math.max(0, gam(v))) * 255)) as Rgb
}
export const toHex = (c: Rgb) => `#${c.map(v => v.toString(16).padStart(2, '0')).join('')}`
export const fromHex = (h: string): Rgb => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)) as Rgb
export function toLch(hex: string): Lch { const [l, a, b] = lab(fromHex(hex)); return { l, c: Math.hypot(a, b), h: (Math.atan2(b, a) * 180 / Math.PI + 360) % 360 } }
/** Which of black and white is easier to read on it. */
export const inkOn = (hex: string) => (toLch(hex).l > 0.66 ? '#14101c' : '#fff')

export const FORMATS = ['hex', 'rgb', 'hsl', 'oklch'] as const
export type Format = (typeof FORMATS)[number]
export function write(hex: string, as: Format): string {
  if (as === 'hex') return hex.toUpperCase()
  const [r, g, b] = fromHex(hex)
  if (as === 'rgb') return `rgb(${r} ${g} ${b})`
  if (as === 'oklch') { const { l, c, h } = toLch(hex); return `oklch(${(l * 100).toFixed(1)}% ${c.toFixed(3)} ${Math.round(h)})` }
  const [x, y, z] = [r / 255, g / 255, b / 255], max = Math.max(x, y, z), min = Math.min(x, y, z), d = max - min, l = (max + min) / 2
  const h = !d ? 0 : max === x ? ((y - z) / d + 6) % 6 : max === y ? (z - x) / d + 2 : (x - y) / d + 4
  return `hsl(${Math.round(h * 60)} ${Math.round((d ? d / (1 - Math.abs(2 * l - 1)) : 0) * 100)}% ${Math.round(l * 100)}%)`
}

export interface Shade { hex: string; /** How much of the picture it is, from 0 to 1. */ part: number }
/** The `n` colours that say most about a picture. Small but bright ones get a say, as they're what one remembers. */
export function shades(data: Uint8ClampedArray, n = 6): Shade[] {
  // Counted in cells first: a picture has far more pixels than colours.
  const cells = new Map<number, [number, number, number, number]>()
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue
    const k = ((data[i] >> 3) << 10) | ((data[i + 1] >> 3) << 5) | (data[i + 2] >> 3), c = cells.get(k)
    if (c) { c[0] += data[i]; c[1] += data[i + 1]; c[2] += data[i + 2]; c[3]++ } else cells.set(k, [data[i], data[i + 1], data[i + 2], 1])
  }
  const points = [...cells.values()].map(([r, g, b, w]) => { const p = lab([r / w, g / w, b / w]); return { p, w, say: Math.sqrt(w) * (0.35 + Math.min(0.3, Math.hypot(p[1], p[2])) * 5) } })
  if (!points.length) return []
  // Far apart to begin with, so nothing depends on chance. Lightness counts less than hue.
  const far = (a: Rgb, b: Rgb) => ((a[0] - b[0]) * 0.75) ** 2 + (a[1] - b[1]) ** 2 * 2.2 + (a[2] - b[2]) ** 2 * 2.2
  const mids: Rgb[] = [points.reduce((a, b) => (b.say > a.say ? b : a)).p]
  while (mids.length < Math.min(n + 4, points.length)) mids.push(points.reduce((a, b) => (b.say * Math.min(...mids.map(m => far(m, b.p))) > a.say * Math.min(...mids.map(m => far(m, a.p))) ? b : a)).p)
  let groups: typeof points[] = []
  for (let turn = 0; turn < 12; turn++) {
    groups = mids.map(() => [])
    for (const x of points) { let best = 0, d = Infinity; mids.forEach((m, i) => { const e = far(m, x.p); if (e < d) { d = e; best = i } }); groups[best].push(x) }
    groups.forEach((g, i) => { const w = g.reduce((s, x) => s + x.say, 0); if (w) mids[i] = [0, 1, 2].map(k => g.reduce((s, x) => s + x.p[k] * x.say, 0) / w) as Rgb })
  }
  const total = points.reduce((s, x) => s + x.w, 0)
  // By how much of the picture they cover, so a flat colour comes out exactly.
  groups.forEach((g, i) => { const w = g.reduce((s, x) => s + x.w ** 2, 0); if (w) mids[i] = [0, 1, 2].map(k => g.reduce((s, x) => s + x.p[k] * x.w ** 2, 0) / w) as Rgb })
  let all = mids.map((m, i) => ({ m, part: groups[i].reduce((s, x) => s + x.w, 0) / total })).filter(x => x.part > 0)
  // Those that look alike become one, until there are few enough.
  for (;;) {
    let near: [number, number] | null = null, d = Infinity
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) { const e = far(all[i].m, all[j].m); if (e < d) { d = e; near = [i, j] } }
    if (!near || (all.length <= n && d > 0.004)) break
    const [a, b] = [all[near[0]], all[near[1]]], w = a.part + b.part
    all = [...all.filter(x => x !== a && x !== b), { m: [0, 1, 2].map(k => (a.m[k] * a.part + b.m[k] * b.part) / w) as Rgb, part: w }]
  }
  return all.sort((a, b) => b.part - a.part).map(x => ({ hex: toHex(unlab(x.m)), part: x.part }))
}
/** The one that stands out most, for an accent. Null for a picture without colours. */
export function vivid(all: Shade[]): Lch | null {
  const best = all.map(s => ({ s, ...toLch(s.hex) })).sort((a, b) => b.c * (0.5 + Math.sqrt(b.s.part)) - a.c * (0.5 + Math.sqrt(a.s.part)))[0]
  return best && best.c > 0.03 ? best : null
}
