/** What a character looks like, counted from the tags of their pictures on Danbooru. Only tags of pictures rated general are read. */
import { cached, getJson } from './upstream.ts'
import { CLOTHES, COLOURS, FEATURES, known, LENGTHS, STYLES } from '../shared/looks.ts'
import type { Traits } from '../shared/types.ts'

export interface Who { name: string; /** Without the family name. */ first?: string; others: string[]; /** What it's from, in each language. */ series: string[] }
const BASE = 'https://danbooru.donmai.us', ENOUGH = 6
/** Tags that mean the same as one of our words. */
const ALSO: Record<string, string> = {
  low_twintails: 'twintails', short_twintails: 'twintails', side_ponytail: 'ponytail', high_ponytail: 'ponytail', low_ponytail: 'ponytail', short_ponytail: 'ponytail', twin_braids: 'braid', side_braid: 'braid', single_braid: 'braid', french_braid: 'braid', double_bun: 'hair bun', single_hair_bun: 'hair bun', cone_hair_bun: 'hair bun',
  twin_drills: 'drill hair', semi_rimless_eyewear: 'glasses', 'scar_on_face': 'scar', scar_across_eye: 'scar', 'dark-skinned_female': 'dark skin', 'dark-skinned_male': 'dark skin', mole_under_eye: 'beauty mark', mole_under_mouth: 'beauty mark', mole: 'beauty mark', whisker_markings: 'facial mark', forehead_mark: 'facial mark', tiara: 'crown',
  dragon_horns: 'horns', demon_horns: 'horns', oni_horns: 'horns', single_horn: 'horns', cat_tail: 'tail', fox_tail: 'tail', hairclip: 'hair ornament', hairpin: 'hair ornament', serafuku: 'school uniform', maid_headdress: 'maid', red_scarf: 'scarf', red_dress: 'dress', black_dress: 'dress', white_dress: 'dress', cloak: 'cape', skin_fang: 'fangs', fang: 'fangs',
}
const fold = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[_\W]+/g, ' ').trim()
/** The same name in any order. "Senku" and "Senkuu" are one, as are "Shouyou" and "Shoyo". */
const bag = (s: string) => fold(s).replace(/ou|oo|oh(?![aeiou])/g, 'o').replace(/uu/g, 'u').split(' ').sort().join(' ')
/** Danbooru allows about ten questions a second. The blocks on the board need some of them. */
const GAP = 140
let free = 0
const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms))
async function ask(path: string, params: Record<string, string>): Promise<any> {
  const u = new URL(path, BASE)
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v)
  for (let i = 1; ; i++) {
    const at = Math.max(Date.now(), free); free = at + GAP
    await wait(at - Date.now())
    // 503 is how a limit arrives here.
    try { return await getJson('Danbooru', u) } catch (e: any) { if (e?.status !== 503 || i === 3) throw e; free = Math.max(free, Date.now() + 2000 * i) }
  }
}
interface Hit { value: string; category: number; post_count: number; antecedent?: string }
const complete = async (q: string): Promise<Hit[]> => ((await ask('/autocomplete.json', { 'search[query]': q.replace(/ /g, '_'), 'search[type]': 'tag_query', limit: '20' })) as Hit[]).filter(h => h.value)

/** A tag without what stands in brackets behind it, and that. */
const split = (tag: string) => { const m = /^(.+?)_\((.+)\)$/.exec(tag); return m ? [m[1], m[2].replace(/\)_\(/g, ' ')] : [tag, ''] }
/** Tags that may be this character's, the surest first. */
async function* tagsOf(who: Who): AsyncGenerator<string> {
  const names = [...new Set([who.name, ...who.others].filter(n => /^[\p{Script=Latin}\p{N}\s.'’-]+$/u.test(n)).map(fold))].slice(0, 5)
  const from = who.series.map(fold).filter(Boolean)
  /** A tag for the series, by whichever of its titles Danbooru knows. */
  let copyrights: Promise<string[]> | null = null
  const series = () => (copyrights ??= Promise.all([...new Set(from)].slice(0, 2).map(s => complete(s.split(' ').slice(0, 6).join(' ')).catch(() => []))).then(all => [...new Set([...from, ...all.flatMap(hits => hits.filter(h => h.category === 3).slice(0, 2).map(h => fold(h.value)))])]))
  /** Whether pictures with this tag are of that series. */
  const fromIt = async (tag: string) => { const [titles, some] = await Promise.all([series(), ask('/posts.json', { tags: `${tag} solo rating:g`, limit: '5', only: 'tag_string_copyright' }) as Promise<any[]>]); return some.some(p => String(p.tag_string_copyright).split(' ').some(c => titles.some(t => same(t, fold(c))))) }
  const same = (a: string, b: string) => { if (!a || !b) return false; const x = new Set(a.split(' ')), y = new Set(b.split(' ')), both = [...x].filter(w => y.has(w)).length; return ` ${a} `.includes(` ${b} `) || ` ${b} `.includes(` ${a} `) || both / Math.min(x.size, y.size) >= .6 }
  for (const [i, n] of names.entries()) {
    const single = !n.includes(' '), want = bag(n)
    const search = async (...qs: string[]) => [...new Map((await Promise.all(qs.map(complete))).flat().filter(h => h.category === 4 && [h.value, h.antecedent ?? ''].some(t => bag(split(t)[0]) === want)).map(h => [h.value, h])).values()].sort((a, b) => b.post_count - a.post_count)
    let fits = await search(n, ...(single ? [`${n}_(`] : []))
    // Perhaps spelled a little differently.
    if (!fits.length && !single && !i) fits = await search(...n.split(' ').filter(w => w.length > 2).slice(0, 3))
    // The full name says enough. A single one, or a nickname, has to be from the right series.
    const plain = fits.find(h => !split(h.value)[1])
    if (plain && !single && !i) { yield plain.value; return }
    for (const h of fits.slice(0, 6)) {
      const [, behind] = split(h.value), titles = await series()
      if (behind && titles.some(t => same(t, fold(behind)))) yield h.value
    }
    for (const h of fits.slice(0, 2)) if (await fromIt(h.value)) yield h.value
  }
  // One of the two sites knows only the first name, or the only one that knows a family name.
  const first = fold(who.first || who.name)
  if (first.length < 3 || first.includes(' ')) return
  const near = (await Promise.all([complete(first), complete(`${first}_(`)])).flat().filter(h => h.category === 4 && [h.value, h.antecedent ?? ''].some(t => fold(split(t)[0]).split(' ').includes(first)))
  const rest = near.filter(h => split(h.value)[1] && fold(split(h.value)[0]) === first), titles = near.length ? await series() : []
  const told = rest.find(h => titles.some(t => same(t, fold(split(h.value)[1]))))
  if (told) yield told.value
  if (names[0]?.includes(' ')) return
  for (const h of near.filter(h => !split(h.value)[1]).slice(0, 2)) if (await fromIt(h.value)) yield h.value
}

/** Shares of pictures a tag is on, as what we say. */
export function count(posts: { tag_string_general: string }[]): Traits | null {
  if (posts.length < ENOUGH) return null
  const all = posts.map(p => new Set(String(p.tag_string_general).split(' '))), unsure: string[] = []
  const colours = (what: 'hair' | 'eyes') => {
    const n: Record<string, number> = {}; let any = 0
    for (const tags of all) { const here = COLOURS.filter(c => tags.has(`${c}_${what}`) || tags.has(`light_${c}_${what}`) || tags.has(`dark_${c}_${what}`)); if (here.length) any++; for (const c of here) n[c] = (n[c] ?? 0) + 1 }
    if (any < ENOUGH - 1) return []
    const ranked = Object.entries(n).map(([c, k]) => [c, k / any] as const).sort((a, b) => b[1] - a[1])
    if (ranked[0][1] < .5) return []
    for (const [c, share] of ranked) if (share < .4 && share >= .12) unsure.push(`${c} ${what}`)
    return ranked.filter(([, share]) => share >= .4).slice(0, 3).map(([c]) => c)
  }
  const words = (vocab: Record<string, string[]>, from: number) => {
    const tags = (own: string) => [own.replace(/ /g, '_'), ...Object.keys(ALSO).filter(k => ALSO[k] === own)]
    return Object.keys(vocab).map(own => { const t = tags(own); return [own, all.filter(p => t.some(x => p.has(x))).length / all.length] as const }).filter(([own, share]) => { if (share < from && share >= .08) unsure.push(own); return share >= from }).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([own]) => own)
  }
  const lengths: Record<string, number> = {}; let measured = 0
  for (const p of all) { const l = [...LENGTHS].filter(l => p.has(`${l.replace(' ', '_')}_hair`)); if (l.length) { measured++; const own = l.find(x => x.startsWith('very')) ?? l[0]; lengths[own] = (lengths[own] ?? 0) + 1 } }
  const top = Object.entries(lengths).sort((a, b) => b[1] - a[1])[0]
  const out: Traits = { hair: colours('hair'), eyes: colours('eyes'), length: measured >= ENOUGH - 1 && top[1] / measured >= .5 ? [top[0]] : [], style: words(STYLES, .4), features: words(FEATURES, .5), clothes: words(CLOTHES, .4), unsure }
  return known(out).length ? out : null
}
export const looks = (who: Who) => cached(`looks:${who.name}|${who.series.join('|')}`, 6 * 3600_000, () => find(who))
async function find(who: Who): Promise<Traits | null> {
  const tried = new Set<string>()
  for await (const tag of tagsOf(who)) {
    if (tried.has(tag)) continue
    if (tried.add(tag).size > 3) break
    const posts = await ask('/posts.json', { tags: `${tag} solo rating:g`, limit: '200', only: 'tag_string_general' }) as { tag_string_general: string }[]
    // Dressed up as someone else says little.
    const t = count(posts.filter(p => !p.tag_string_general.includes('_(cosplay)')))
    if (t) return t
  }
  return null
}
