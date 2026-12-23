/** Searching a collection, and counting what's in it. */
import type { Art } from '../../../shared/types.ts'

/** An artist or tag someone picked, exactly. Anything else is searched for as words. */
export interface Pick { kind: 'artist' | 'tag'; value: string }
const flat = (s: string) => s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/_/g, ' ')
export const pretty = (s: string) => s.replace(/_/g, ' ')
export const same = (a: Pick, b: Pick) => a.kind === b.kind && a.value === b.value
const has = (a: Art, p: Pick) => (p.kind === 'artist' ? flat(a.artist) === flat(p.value) : a.tags.some(t => flat(t) === flat(p.value)))

const texts = new WeakMap<Art, string>()
const text = (a: Art) => texts.get(a) ?? texts.set(a, flat([a.title, a.artist, a.artistKey, a.source, ...a.tags].join('\n'))).get(a)!
/** Every word has to be in it. With a minus in front, it may not. */
export function sift(items: Art[], picks: Pick[], q: string): Art[] {
  const words = flat(q).split(/\s+/).filter(w => w && w !== '-')
  if (!picks.length && !words.length) return items
  return items.filter(a => picks.every(p => has(a, p)) && words.every(w => (w[0] === '-' ? !text(a).includes(w.slice(1)) : text(a).includes(w))))
}

export interface Count { name: string; n: number }
/** The most frequent first. `name` is how it's written most recently. */
export function tally(items: Art[], of: (a: Art) => string[]): Count[] {
  const all = new Map<string, Count>()
  for (const a of items) for (const name of new Set(of(a))) { if (!name) continue; const key = flat(name), c = all.get(key); if (c) c.n++; else all.set(key, { name, n: 1 }) }
  return [...all.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name))
}
/** Tags about the file, not the picture. */
const DULL = /^(highres|absurdres|incredibly absurdres|lowres|commentary.*|.*commentary|bad id|bad .* id|translat.*|artist name|signature|watermark|web address|twitter username|dated|original|tagme|commission|.*(request|_available)|revision|md5 mismatch|资源|オリジナル)$/i
export const artists = (items: Art[]) => tally(items, a => [a.artist])
export const tags = (items: Art[]) => tally(items, a => { const by = flat(a.artist), key = flat(a.artistKey); return a.tags.filter(t => { const f = flat(t); return !DULL.test(f) && f !== by && f !== key }) })
/** Artists and tags that fit what's typed. Those that start with it come first. */
export function suggest(items: Art[], picks: Pick[], q: string, most = 7): (Pick & { n: number })[] {
  const w = flat(q).trim()
  if (w.length < 2) return []
  const near = (list: Count[], kind: Pick['kind']) => list.filter(c => flat(c.name).includes(w)).map(c => ({ kind, value: c.name, n: c.n }))
  const score = (c: Pick & { n: number }) => c.n * (flat(c.value) === w ? 100 : flat(c.value).startsWith(w) ? 10 : 1) * (c.kind === 'artist' ? 2 : 1)
  return [...near(artists(items), 'artist'), ...near(tally(items, a => a.tags), 'tag')].filter(c => !picks.some(p => same(p, c))).sort((a, b) => score(b) - score(a)).slice(0, most)
}
