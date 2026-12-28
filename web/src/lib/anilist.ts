/**
 * Characters from AniList, asked straight from the host's browser. No key needed. Free for uses that don't make money,
 * and limited to a few questions a minute, so what one answer brings is used up before the next.
 */
import type { Character } from '../../../shared/types.ts'
import { NOTHING, picky, suits, traitsOf, type Look } from './looks.ts'
import { useSession } from '../state/session.ts'

/** Ranks by how many people like them. AniList lists the first 5,000. "Deep cuts" come from lesser known shows instead. */
export const levels = { famous: ['Everyone knows them', 1, 100], known: ['Well known', 101, 500], fans: ['Known by fans', 501, 1500], niche: ['Niche', 1501, 3000], rare: ['Very niche', 3001, 5000], deep: ['Deep cuts', 0, 0] } as const
export type Level = keyof typeof levels
export interface Wish { levels: Level[]; gender: 'any' | 'Female' | 'Male'; from: 'any' | 'ANIME' | 'MANGA'; look?: Look }

const PER = 25
const WHO = 'id name{first full native alternative} image{large} gender favourites siteUrl'
const SHOWS = 'media(sort:POPULARITY_DESC,perPage:5){nodes{title{romaji english}type isAdult}}'
const rand = (from: number, to: number) => from + Math.floor(Math.random() * (to - from + 1))
const pick = <T,>(xs: T[]) => xs[rand(0, xs.length - 1)]

export async function ask(query: string, variables: object): Promise<any> {
  const res = await fetch('https://graphql.anilist.co', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ query, variables }), signal: AbortSignal.timeout(15_000) }).catch(() => { throw new Error('AniList didn’t answer. Check your connection and try again.') })
  if (res.status === 429) { const wait = Number(res.headers.get('retry-after')) || 60; throw Object.assign(new Error(`AniList needs a break. Try again in ${wait} seconds.`), { wait }) }
  const data = await res.json().catch(() => null)
  if (!res.ok || !data?.data) throw new Error('AniList has a problem right now. Try again in a moment.')
  return data.data
}
export function toCharacter(c: any, shows: any[] = c?.media?.nodes ?? []): Character | null {
  const show = shows[0]
  if (!c?.name?.full || !show || shows.some(s => s.isAdult) || !/^https:\/\/s4\.anilist\.co\//.test(c.image?.large ?? '') || /default/.test(c.image.large)) return null
  const cut = (s: unknown) => String(s ?? '').trim().slice(0, 300)
  return {
    id: c.id, name: cut(c.name.full), first: cut(c.name.first), native: cut(c.name.native), others: (c.name.alternative ?? []).map(cut).filter(Boolean).slice(0, 40), image: c.image.large,
    url: `https://anilist.co/character/${c.id}`, series: cut(show.title.english || show.title.romaji), alt: cut(show.title.romaji), kind: show.type === 'MANGA' ? 'Manga' : 'Anime', gender: cut(c.gender), fans: c.favourites ?? 0,
  }
}
async function page(level: Level, wish: Wish): Promise<Character[]> {
  const [, from, to] = levels[level]
  if (level === 'deep') {
    const type = wish.from === 'any' ? pick(['ANIME', 'MANGA']) : wish.from
    const d = await ask(`query($p:Int,$t:MediaType){Page(page:$p,perPage:10){media(sort:POPULARITY_DESC,type:$t,isAdult:false){title{romaji english}type isAdult characters(perPage:12,sort:[ROLE,FAVOURITES_DESC]){nodes{${WHO}}}}}}`, { p: rand(100, 500), t: type })
    return d.Page.media.flatMap((m: any) => (m.characters?.nodes ?? []).map((c: any) => toCharacter(c, [m]))).filter(Boolean)
  }
  const d = await ask(`query($p:Int){Page(page:$p,perPage:${PER}){characters(sort:FAVOURITES_DESC){${WHO} ${SHOWS}}}}`, { p: rand(Math.ceil(from / PER), Math.ceil(to / PER)) })
  return d.Page.characters.map((c: any) => toCharacter(c)).filter(Boolean)
}

/** Characters already here, by level. */
const stock = new Map<string, Character[]>()
async function next(wish: Wish, used: number[]): Promise<Character> {
  if (useSession.getState().features.demo) return sample(used)
  const level = pick(wish.levels.length ? wish.levels : (['famous', 'known'] as Level[])), key = `${level}${level === 'deep' ? wish.from : ''}`, seen = new Set(used)
  const fits = (c: Character) => !seen.has(c.id) && (wish.gender === 'any' || c.gender === wish.gender) && (wish.from === 'any' || c.kind.toUpperCase() === wish.from)
  for (let i = 0; ; i++) {
    const here = (stock.get(key) ?? []).filter(fits)
    if (here.length) { const c = pick(here); stock.set(key, stock.get(key)!.filter(x => x !== c)); return c }
    if (i === 3) throw new Error('No character fits these settings right now. Allow more, or try again.')
    stock.set(key, await page(level, wish))
  }
}
/** Characters whose looks are checked before giving up, and at once. */
const TRIES = 60, AT_ONCE = 4
/** `on` hears how many were checked so far. Stops once it says no. */
export async function randomCharacter(wish: Wish, used: number[], on: (checked: number) => boolean = () => true): Promise<Character> {
  const look = wish.look ?? NOTHING
  if (!picky(look)) return next(wish, used)
  const tried: Character[] = []; let hit: Character | null = null, started = 0, checked = 0, stop = false, failed: unknown = null, line: Promise<unknown> = Promise.resolve()
  // One after the other, so AniList is asked once for all of them.
  const draw = () => { const it = line.then(async () => { const c = await next(wish, [...used, ...tried.map(t => t.id)]); tried.push(c); return c }); line = it.catch(() => {}); return it }
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    while (!hit && !stop && started++ < TRIES) {
      try { const c = await draw(), t = await traitsOf(c); if (suits(t, look)) hit ??= c } catch (e) { failed = e; stop = true }
      if (!on(++checked)) stop = true
    }
  }))
  if (hit) return hit
  if (failed && checked <= AT_ONCE) throw failed
  throw new Error(`Nobody with these looks among ${checked} characters. Try again, or ask for less.`)
}
export async function searchCharacters(q: string): Promise<Character[]> {
  if (useSession.getState().features.demo) return SAMPLES.filter(c => c.name.toLowerCase().includes(q.toLowerCase()))
  const d = await ask(`query($q:String){Page(page:1,perPage:8){characters(search:$q,sort:SEARCH_MATCH){${WHO} ${SHOWS}}}}`, { q })
  return d.Page.characters.map((c: any) => toCharacter(c)).filter(Boolean)
}

const SAMPLES: Character[] = ['Nova Kisaragi', 'Hoshino Rill', 'Umbra Vael', 'Pip Comet', 'Aoi Tessera', 'Lumi Crater'].map((name, i) => ({
  id: i + 1, name, first: name.split(' ')[0], native: '', others: [], image: `/api/demo/art/${i * 31 + 7}-400x600.svg`, url: 'https://anilist.co/', series: `Sample show ${i + 1}`, kind: 'Anime', gender: i % 2 ? 'Male' : 'Female', fans: 9000 - i * 1400,
}))
const sample = (used: number[]) => pick(SAMPLES.filter(c => !used.slice(-5).includes(c.id)))
