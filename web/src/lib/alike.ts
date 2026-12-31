/** Finds pictures that are in the collection more than once: the same file from two sites, or one that looks the same. */
import type { Art } from '../../../shared/types.ts'
import { canDraw } from './honest.ts'
import { original } from './remoteImage.ts'
import { picture } from './save.ts'
import { bitmapOf } from './upload.ts'

/** How sure it is. `close` may also be another version of the same drawing. */
export interface Twins { arts: Art[]; sure: boolean }
/** Danbooru and Gelbooru name files after their content. */
const fileOf = (a: Art) => [a.full, a.thumb].map(u => original(u).match(/^https:\/\/(?:cdn\.donmai\.us|img\d\.gelbooru\.com)\/.*?([0-9a-f]{32})\.\w+$/)?.[1]).find(Boolean)

/* What a picture looks like, in 128 bits: whether each spot is brighter than the one beside it and the one below. */
const KEEP = 'voidsync-prints', APART = 'voidsync-apart'
const read = (k: string) => { try { return JSON.parse(localStorage.getItem(k) ?? '{}') as Record<string, string> } catch { return {} } }
const store = (k: string, v: Record<string, string>) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* full. It's worked out again then. */ } }
async function print(url: string): Promise<string> {
  const b = await picture(url), img = await bitmapOf(new File([b], 'picture', { type: b.type })), c = document.createElement('canvas'), n = 9, fine = 6
  c.width = c.height = n * fine
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.imageSmoothingQuality = 'high'; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); img.close()
  const { data } = g.getImageData(0, 0, c.width, c.height), light = new Float32Array(n * n)
  for (let i = 0; i < data.length; i += 4) { const x = (i / 4) % c.width, y = Math.floor(i / 4 / c.width); light[Math.floor(y / fine) * n + Math.floor(x / fine)] += (data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11) / fine ** 2 }
  // Something almost blank looks like everything else that's almost blank.
  const mid = light.reduce((a, b) => a + b) / light.length
  if (light.reduce((a, b) => a + (b - mid) ** 2, 0) / light.length < 12) return 'blank'
  let bits = ''
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const at = light[y * n + x]; bits += +(light[y * n + x + 1] > at + 1) * 2 + +(light[(y + 1) * n + x] > at + 1) }
  // Four numbers of 32 bits, in hex.
  return [0, 16, 32, 48].map(i => parseInt(bits.slice(i, i + 16), 4).toString(16).padStart(8, '0')).join('')
}
const ones = (v: number) => { v -= (v >>> 1) & 0x55555555; v = (v & 0x33333333) + ((v >>> 2) & 0x33333333); return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24 }

const pair = (a: string, b: string) => (a < b ? `${a} ${b}` : `${b} ${a}`)
/** Someone looked at these and said they're different. */
export function setApart(arts: Art[]) { const all = read(APART); arts.forEach((a, i) => arts.slice(i + 1).forEach(b => { all[pair(a.key, b.key)] = '1' })); store(APART, all) }

/** The best first: the most pixels, then the site that keeps the original. */
const rank = { pixiv: 0, danbooru: 1, gelbooru: 2, pinterest: 3, own: 4 } as const
const best = (a: Art, b: Art) => b.w * b.h - a.w * a.h || rank[a.source] - rank[b.source]

/** Reads what isn't known yet, a few at a time. `onStep` says how far it is; what's found so far comes along now and then. */
export async function findTwins(all: Art[], onStep: (done: number, of: number, failed: number, found?: Twins[]) => void, stopped: () => boolean): Promise<void> {
  const known = read(KEEP), here = new Set(all.map(a => a.key)), open = all.filter(a => !known[a.key]), of = open.length
  for (const k of Object.keys(known)) if (!here.has(k)) delete known[k]
  // What a browser blanks out looks the same everywhere. The same file is still found.
  if (!canDraw()) return onStep(all.length, all.length, all.length, group(all, {}))
  let done = 0, failed = 0
  onStep(0, of, 0, group(all, known))
  await Promise.all(Array.from({ length: 5 }, async () => {
    for (let a = open.shift(); a && !stopped(); a = open.shift()) {
      try { known[a.key] = await print(a.thumb) } catch { failed++ }
      const now = ++done % 60 === 0
      if (now) store(KEEP, known)
      if (!stopped()) onStep(done, of, failed, now ? group(all, known) : undefined)
    }
  }))
  store(KEEP, known)
  if (!stopped()) onStep(of, of, failed, group(all, known))
}
function group(all: Art[], known: Record<string, string>): Twins[] {
  const apart = read(APART), files = all.map(fileOf), prints = all.map(a => { const p = known[a.key]; return p && p !== 'blank' ? [0, 8, 16, 24].map(i => parseInt(p.slice(i, i + 8), 16) | 0) : null })
  const top = all.map((_, i) => i), root = (i: number): number => (top[i] === i ? i : (top[i] = root(top[i]))), loose = new Set<number>(), shape = all.map(a => (a.w && a.h ? a.w / a.h : 0))
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const same = !!files[i] && files[i] === files[j], p = prints[i], q = prints[j]
    let far = 99
    if (!same) {
      if (!p || !q || (shape[i] && shape[j] && Math.abs(Math.log(shape[i] / shape[j])) > 0.04)) continue
      far = ones(p[0] ^ q[0]) + ones(p[1] ^ q[1]) + ones(p[2] ^ q[2]) + ones(p[3] ^ q[3])
      if (far > 11) continue
    }
    if (apart[pair(all[i].key, all[j].key)]) continue
    if (!same && far > 4) { loose.add(i); loose.add(j) }
    top[root(j)] = root(i)
  }
  const sets = new Map<number, number[]>()
  all.forEach((_, i) => { const r = root(i); sets.set(r, [...(sets.get(r) ?? []), i]) })
  return [...sets.values()].filter(s => s.length > 1).map(s => ({ arts: s.map(i => all[i]).sort(best), sure: !s.some(i => loose.has(i)) })).sort((a, b) => +b.sure - +a.sure)
}
