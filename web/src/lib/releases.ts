/** When episodes air, from AniList, asked straight from the browser (CORS is open, no key). One list for all blocks. */
import { create } from 'zustand'
import { useSession } from '../state/session.ts'
import { ask } from './anilist.ts'
import { errorText } from './api.ts'

export interface Show { id: number; title: string; /** What else it's called: the Japanese title first. */ names?: string[]; cover: string; /** How many there will be, if known. */ total: number | null; state: 'airing' | 'finished' | 'soon' | 'paused'; starts: string
  next: { episode: number; at: number } | null; /** The newest one that has aired. `at` only if it was in the last weeks. */ last: { episode: number; at: number | null } | null; watch: { site: string; url: string }[] }
/** What a block keeps of each show, so there's something to see before AniList answers. */
export interface Pick { id: number; title: string; cover: string }

const EVERY = 30 * 60_000, WEEKS = 21 * 86400
const ABOUT = 'id title{english romaji native} coverImage{large} status episodes startDate{year month} nextAiringEpisode{episode airingAt} externalLinks{site url type}'
export const useShows = create<{ shows: Record<number, Show>; error: string | null }>(() => ({ shows: {}, error: null }))

const STATES: Record<string, Show['state']> = { RELEASING: 'airing', FINISHED: 'finished', NOT_YET_RELEASED: 'soon', HIATUS: 'paused', CANCELLED: 'finished' }
const when = (d: any) => (d?.year ? (d.month ? new Date(d.year, d.month - 1).toLocaleDateString('en', { month: 'long', year: 'numeric' }) : String(d.year)) : '')
export function toShow(m: any, recent: { mediaId: number; episode: number; airingAt: number }[] = []): Show {
  const next = m.nextAiringEpisode ? { episode: m.nextAiringEpisode.episode, at: m.nextAiringEpisode.airingAt * 1000 } : null
  const aired = recent.filter(r => r.mediaId === m.id).sort((a, b) => b.episode - a.episode)[0], sites = new Set<string>()
  const count = Math.max(aired?.episode ?? 0, next ? next.episode - 1 : m.status === 'FINISHED' ? m.episodes ?? 0 : 0)
  return {
    id: m.id, title: String(m.title?.english || m.title?.romaji || 'Untitled').slice(0, 200), names: [m.title?.native, m.title?.romaji, m.title?.english].filter(Boolean), cover: /^https:\/\/s4\.anilist\.co\//.test(m.coverImage?.large ?? '') ? m.coverImage.large : '', total: m.episodes ?? null, state: STATES[m.status] ?? 'soon', starts: when(m.startDate), next,
    last: count ? { episode: count, at: aired?.episode === count ? aired.airingAt * 1000 : null } : null,
    watch: (m.externalLinks ?? []).filter((l: any) => l.type === 'STREAMING' && /^https?:\/\//.test(l.url) && !sites.has(l.site) && sites.add(l.site)).slice(0, 6).map((l: any) => ({ site: String(l.site), url: l.url.replace(/^http:/, 'https:') })),
  }
}
async function fetchShows(ids: number[]): Promise<Show[]> {
  if (useSession.getState().features.demo) return samples().filter(s => ids.includes(s.id))
  const now = Math.floor(Date.now() / 1000), out: Show[] = []
  for (let i = 0; i < ids.length; i += 50) {
    const d = await ask(`query($ids:[Int],$from:Int,$now:Int){shows:Page(perPage:50){media(id_in:$ids,type:ANIME){${ABOUT}}}recent:Page(perPage:50){airingSchedules(mediaId_in:$ids,airingAt_greater:$from,airingAt_lesser:$now,sort:TIME_DESC){mediaId episode airingAt}}}`, { ids: ids.slice(i, i + 50), from: now - WEEKS, now })
    out.push(...d.shows.media.map((m: any) => toShow(m, d.recent.airingSchedules)))
  }
  return out
}
const LIST = `Page(perPage:12){media(type:ANIME,isAdult:false`
export async function searchShows(q: string): Promise<Show[]> {
  if (useSession.getState().features.demo) return samples().filter(s => s.title.toLowerCase().includes(q.toLowerCase()))
  return (await ask(`query($q:String){${LIST},search:$q,sort:SEARCH_MATCH){${ABOUT}}}}`, { q })).Page.media.map((m: any) => toShow(m))
}
/** Shows by their numbers on MyAnimeList, 50 at a time. AniList answers only so many questions a minute, so a long list may have to wait in between. */
export async function showsByMal(ids: number[], onPart: (part: number) => void): Promise<Map<number, Pick & { total: number | null }>> {
  const out = new Map<number, Pick & { total: number | null }>()
  for (let i = 0; i < ids.length; i += 50) {
    const media = await patient(() => ask('query($ids:[Int]){Page(perPage:50){media(idMal_in:$ids,type:ANIME,isAdult:false){idMal id title{english romaji} coverImage{large} episodes}}}', { ids: ids.slice(i, i + 50) }))
    for (const m of media.Page.media) { const { id, title, cover, total } = toShow(m); out.set(m.idMal, { id, title, cover, total }) }
    onPart(Math.min(1, (i + 50) / ids.length))
  }
  return out
}
async function patient<T>(job: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) try { return await job() } catch (e) { const wait = (e as { wait?: number }).wait; if (i > 3 || (!wait && i)) throw e; await new Promise(r => setTimeout(r, wait ? Math.min(wait, 90) * 1000 : 2000)) }
}
let popular: Promise<Show[]> | null = null
/** What many people watch right now. */
export const popularShows = () => (popular ??= (useSession.getState().features.demo ? Promise.resolve(samples()) : ask(`{${LIST},status:RELEASING,sort:TRENDING_DESC){${ABOUT}}}}`, {}).then(d => d.Page.media.map((m: any) => toShow(m)))).catch(e => { popular = null; throw e }))

export interface Airing extends Show { format: string; genres: string[]; studio: string; score: number; fans: number; /** Started in an earlier season. */ going: boolean }
export const SEASONS = ['WINTER', 'SPRING', 'SUMMER', 'FALL'] as const
export interface Season { name: (typeof SEASONS)[number]; year: number }
export const seasonAt = (t = Date.now(), off = 0): Season => { const d = new Date(t), n = d.getFullYear() * 4 + Math.floor(d.getMonth() / 3) + off; return { name: SEASONS[((n % 4) + 4) % 4], year: Math.floor(n / 4) } }
const seasons = new Map<string, { at: number; list: Airing[] }>()
const MORE = `${ABOUT} format genres averageScore popularity season seasonYear studios(isMain:true){nodes{name}}`
const toAiring = (m: any, going: boolean): Airing => ({ ...toShow(m), format: m.format ?? '', genres: (m.genres ?? []).slice(0, 3).map(String), studio: String(m.studios?.nodes?.[0]?.name ?? ''), score: m.averageScore ?? 0, fans: m.popularity ?? 0, going })
/** Made-up shows with all a season's card says. */
const airing = (): Airing[] => samples().map((x, i) => ({ ...x, format: i === 3 ? 'MOVIE' : 'TV', genres: [['Adventure', 'Sci-Fi'], ['Mystery'], ['Slice of Life'], ['Drama', 'Music'], ['Fantasy']][i], studio: ['Studio Halfmoon', 'Lantern Works', 'Pier Nine', 'Papercut', 'Mossgarden'][i], score: 88 - i * 5, fans: 90_000 - i * 14_000, going: i === 2 }))
/** By title, out of all anime there is, whatever the season. Best match first. */
export async function findAiring(q: string): Promise<Airing[]> {
  if (useSession.getState().features.demo) return airing().filter(s => s.title.toLowerCase().includes(q.toLowerCase())).map(s => ({ ...s, going: false }))
  return (await ask(`query($q:String){Page(perPage:50){media(type:ANIME,isAdult:false,search:$q,sort:SEARCH_MATCH){${MORE}}}}`, { q })).Page.media.map((m: any) => toAiring(m, false))
}
/** Everything of a season, most watched first, in up to six steps. For the current one also what still runs from before. */
export async function seasonShows(s: Season, onMore: (list: Airing[], done: boolean) => void, on: () => boolean) {
  const key = `${s.name} ${s.year}`, known = seasons.get(key), now = seasonAt(), current = now.name === s.name && now.year === s.year
  if (known && Date.now() - known.at < EVERY) return onMore(known.list, true)
  if (useSession.getState().features.demo) return onMore(airing(), true)
  const all = new Map<number, Airing>()
  const take = (media: any[], going: boolean) => { for (const m of media) if (!all.has(m.id)) all.set(m.id, toAiring(m, going)) }
  for (let page = 1; page <= 6 && on(); page++) {
    const d = await ask(`query($p:Int,$s:MediaSeason,$y:Int){Page(page:$p,perPage:50){pageInfo{hasNextPage}media(type:ANIME,isAdult:false,season:$s,seasonYear:$y,sort:POPULARITY_DESC){${MORE}}}${page === 1 && current ? `old:Page(perPage:50){media(type:ANIME,isAdult:false,status:RELEASING,sort:POPULARITY_DESC){${MORE}}}` : ''}}`, { p: page, s: s.name, y: s.year })
    take(d.Page.media, false)
    if (d.old) take(d.old.media.filter((m: any) => m.season !== s.name || m.seasonYear !== s.year), true)
    const list = [...all.values()].sort((a, b) => b.fans - a.fans), done = !d.Page.pageInfo.hasNextPage || page === 6
    if (done) seasons.set(key, { at: Date.now(), list })
    onMore(list, done)
    if (done) return
  }
}

const wanted = new Map<symbol, number[]>(), asked = new Map<number, number>()
let timer = 0, busy = false, again: number[] = []
/** Loads those that aren't here yet. */
export function needShows(ids: number[]) { const fresh = ids.filter(id => Date.now() - (asked.get(id) ?? 0) > EVERY); if (fresh.length) void load(fresh) }
async function load(ids: number[]) {
  if (busy) return void (again = [...new Set([...again, ...ids])])
  busy = true
  for (const id of ids) asked.set(id, Date.now())
  try {
    const got = await fetchShows(ids)
    useShows.setState(s => ({ error: null, shows: { ...s.shows, ...Object.fromEntries(got.map(x => [x.id, x])) } }))
  } catch (e) {
    // Asked again in a minute.
    for (const id of ids) asked.set(id, Date.now() - EVERY + 60_000)
    useShows.setState({ error: errorText(e) })
  } finally { busy = false; const more = again; again = []; if (more.length) needShows(more); plan() }
}
/** Asks again every half hour, and right after an episode aired. */
function plan() {
  clearTimeout(timer)
  const ids = [...new Set([...wanted.values()].flat())]
  if (!ids.length) return
  const { shows } = useShows.getState(), now = Date.now()
  const due = ids.map(id => { const at = shows[id]?.next?.at; return Math.min((asked.get(id) ?? 0) + EVERY + 1000, at && at > (asked.get(id) ?? 0) ? at + 90_000 : Infinity) })
  timer = window.setTimeout(() => { const t = Date.now(), old = ids.filter((_, i) => due[i] <= t); if (old.length) void load(old); else plan() }, Math.min(EVERY, Math.max(1000, Math.min(...due) - now)))
}
export function watchShows(ids: number[]) {
  const key = Symbol()
  wanted.set(key, ids); needShows(ids); plan()
  return () => { wanted.delete(key); plan() }
}

let made: Show[] | null = null
function samples(): Show[] {
  if (made) return made
  const h = 3600_000, now = Date.now()
  return (made = ([['Comet Courier', 8, 5 * h, -163 * h], ['Lanterns Below', 4, 31 * h, -137 * h], ['The Tea Shop at Pier 9', 11, 76 * h, -92 * h], ['Paper Satellites', 12, 0, -20 * h], ['Moss and Machinery', 0, 0, 0]] as const).map(([title, last, next, at], i): Show => ({
    id: i + 1, title, cover: `/api/demo/art/${i * 37 + 11}-300x420.svg`, total: 12, state: !last ? 'soon' : last === 12 ? 'finished' : 'airing', starts: 'April 2027', next: next ? { episode: last + 1, at: now + next } : null, last: last ? { episode: last, at: now + at } : null, watch: [{ site: 'Crunchyroll', url: 'https://www.crunchyroll.com/' }],
  })))
}
