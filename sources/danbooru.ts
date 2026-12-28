import type { Art, Page } from '../shared/types.ts'
import { HttpError } from '../shared/error.ts'
import { keys } from './keys.ts'
import { byDate, cached, gather, getJson, uniqueBy } from './upstream.ts'

const BASE = 'https://danbooru.donmai.us'
const LIMIT = 60
/** Never shown beyond the general rating, whatever the settings say. */
export const MINORS = new Set(['loli', 'shota', 'oppai_loli', 'toddlercon', 'toddler', 'baby', 'infant', 'child', 'female_child', 'male_child', 'aged_down', 'kindergarten_uniform'])
const words = (s?: string) => (s ?? '').split(' ').filter(Boolean)
const pretty = (tag: string) => tag.replace(/_/g, ' ')

/** A key Danbooru turned away, and its words. Everything public still loads without it, and now and then the key gets another chance. */
let refused = { key: '', at: 0, why: '' }
/** Someone signed in to Danbooru in this browser is signed in here too, through the companion. Danbooru wants either that or a key, so the key isn't needed. */
export const alreadyIn = (said = '') => /login cookie/i.test(said)
const AGAIN = 10 * 60_000
const mine = () => (keys.danbooruLogin && keys.danbooruKey ? `${keys.danbooruLogin}:${keys.danbooruKey}` : '')
async function ask(params: Record<string, string>) {
  const key = mine(), plain = () => getJson('Danbooru', endpoint('/posts.json', params))
  if (!key || (refused.key === key && Date.now() - refused.at < AGAIN)) return plain()
  try {
    const raw = await getJson('Danbooru', endpoint('/posts.json', { ...params, login: keys.danbooruLogin!, api_key: keys.danbooruKey! }))
    if (refused.key === key) refused = { key: '', at: 0, why: '' }
    return raw
  } catch (e: any) {
    if (e?.upstream !== 401 && e?.upstream !== 403) throw e
    // Only Danbooru itself answers with data. A page is a protection in between, and says nothing about the key.
    if (e.said !== undefined) refused = { key, at: Date.now(), why: alreadyIn(e.said) ? '' : `Danbooru answered “${e.said || 'Refused'}” (HTTP ${e.upstream}) for the name ${keys.danbooruLogin}, so this loads without your key. ${
      e.upstream === 403 ? 'The key may be limited: on Danbooru, let it read posts from any IP address.' : 'You can add both again under Connections in your settings.'}` }
    return plain()
  }
}
const keyNotice = () => (refused.key && refused.key === mine() && refused.why || undefined)

function endpoint(path: string, params: Record<string, string>) {
  const url = new URL(path, BASE)
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
  return url
}

/** What Danbooru puts into the names of files: who's on it, from what, and by whom. */
export function slugOf(p: any): string {
  const some = (tags: string, most: number, drop?: RegExp) => { const all = [...new Set(words(tags).map(t => (drop ? t.replace(drop, '') : t)))], more = all.length - most; return more > 0 ? `${all.slice(0, most).join(' ')} and ${more} more` : all.length > 1 ? `${all.slice(0, -1).join(' ')} and ${all.at(-1)}` : all[0] ?? '' }
  const by = some((p.tag_string_artist ?? '').replace(/(^| )banned_artist(?= |$)/g, ''), 99)
  return [some(p.tag_string_character, 5, /_\(.+\)$/), some(p.tag_string_copyright, 1), by && `drawn by ${by}`].filter(Boolean).join(' ').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 150)
}
export function toArt(p: any): (Art & { rating: string; all: string[] }) | null {
  const variant = (t: string) => p.media_asset?.variants?.find((v: any) => v.type === t)?.url
  const isImage = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif'].includes(p.file_ext)
  const thumb = variant('720x720') ?? variant('360x360') ?? p.preview_file_url
  const full = isImage ? p.large_file_url ?? p.file_url : thumb
  // Banned and restricted posts come without file URLs.
  if (!p.id || !thumb || !full) return null
  // Animations made of single pictures come as a video too.
  const video = ['mp4', 'webm', 'zip'].includes(p.file_ext) ? [p.file_ext === 'zip' ? null : p.file_url, p.large_file_url, variant('sample')].find(u => /\.(mp4|webm)$/.test(u ?? '')) : undefined
  const artists = words(p.tag_string_artist)
  const characters = words(p.tag_string_character)
  const all = [...artists, ...characters, ...words(p.tag_string_copyright), ...words(p.tag_string_general), ...words(p.tag_string_meta)]
  return {
    key: `danbooru:${p.id}`, source: 'danbooru',
    title: characters.slice(0, 3).map(pretty).join(', ') || words(p.tag_string_copyright).slice(0, 2).map(pretty).join(', ') || `Post ${p.id}`,
    artist: artists.map(pretty).join(', ') || 'Unknown artist', artistKey: artists[0] ?? '',
    tags: all.slice(0, 60), all,
    thumb, full, w: p.image_width || 1, h: p.image_height || 1,
    url: `${BASE}/posts/${p.id}`, createdAt: p.created_at, rating: p.rating, ...(slugOf(p) && { slug: slugOf(p) }), ...(video && { video }),
  }
}

/** Danbooru's own order of what's popular lately, or the best scores of a longer time. These don't count towards the tag limit. */
export const trends = { now: 'order:rank', week: 'order:score age:<1w', month: 'order:score age:<1mo' }
export interface DanbooruQuery { trend?: keyof typeof trends; queries: string[]; hide: string[]; sensitive: boolean; explicit: boolean; page: number }

/** How many tags one search may have depends on the account: two, or more with Gold. Danbooru decides. */
const tooMany = (e: any) => { const n = e?.upstream === 422 && e.said?.match(/more than (\d+) tags/)?.[1]; return n ? `Danbooru lets you search ${n} tags at a time here. More takes a Gold account, signed in on Danbooru in this browser or added under Connections in your settings.` : '' }
/** A few random posts with one of these tags. */
export async function random({ queries, hide, sensitive, explicit }: Pick<DanbooruQuery, 'queries' | 'hide' | 'sensitive' | 'explicit'>): Promise<Page<Art>> {
  const allowed = ratings(sensitive, explicit), q = queries[Math.floor(Math.random() * queries.length)] ?? ''
  const raw = await ask({ tags: `${q} rating:${allowed.join(',')} random:30`.trim(), limit: '30' }).catch(e => { const why = tooMany(e); throw why ? new HttpError(422, why) : e })
  return { items: fitting((raw as any[]).map(toArt).filter(a => a !== null), allowed, hide), next: null }
}
const ratings = (sensitive: boolean, explicit: boolean) => ['g', ...(sensitive ? ['s'] : []), ...(explicit ? ['q', 'e'] : [])]
function fitting(all: NonNullable<ReturnType<typeof toArt>>[], allowed: string[], hide: string[]): Art[] {
  const hidden = new Set(hide)
  return all.filter(a => allowed.includes(a.rating) && !a.all.some(t => hidden.has(t) || (a.rating !== 'g' && MINORS.has(t))))
    .map(({ rating, all: _a, ...a }): Art => ({ ...a, explicit: rating === 'q' || rating === 'e' }))
}
/** One request per followed tag, merged. */
export async function posts({ trend, queries, hide, sensitive, explicit, page }: DanbooruQuery): Promise<Page<Art>> {
  const allowed = ratings(sensitive, explicit)
  // Asked for by rating, or the few general posts would be lost among the rest.
  const asked = trend ? [`${trends[trend]} rating:${allowed.join(',')}`] : queries.length ? queries : ['']
  let limited = ''
  const { results, failed } = await gather(asked, q =>
    cached(`danbooru:${q}:${page}`, trend ? 5 * 60_000 : 25_000, async () => {
      const raw = await ask({ tags: q, limit: String(LIMIT), page: String(page) }).catch(e => { limited = tooMany(e) || limited; throw limited ? new HttpError(422, limited) : e })
      return { full: raw.length >= LIMIT, items: (raw as any[]).map(toArt).filter(a => a !== null) }
    }))
  const items = fitting(results.flatMap(r => r.items), allowed, hide)
  const unique = uniqueBy(items, a => a.key)
  return {
    items: trend ? unique : unique.sort(byDate),
    next: results.some(r => r.full) && page < 50 ? page + 1 : null,
    notice: failed.length ? `Couldn’t load: ${failed.join(', ')}${limited && `. ${limited}`}` : keyNotice(),
  }
}

export interface TagHit { value: string; count: number; kind: string; /** The other name it was found by, such as the Japanese one. */ also?: string }
const KINDS: Record<number, string> = { 0: 'tag', 1: 'artist', 3: 'series', 4: 'character', 5: 'meta' }

/** What a tag is called in other languages, from its page in Danbooru's wiki. */
export const otherNames = (tag: string) => cached(`danbooru-names:${tag}`, 24 * 3600_000, async (): Promise<string[]> => {
  try { return (await getJson('Danbooru', endpoint(`/wiki_pages/${encodeURIComponent(tag)}.json`, { only: 'other_names' }))).other_names ?? [] } catch (e: any) { if (e?.status === 404) return []; throw e }
})
export const autocomplete = (q: string) => cached(`danbooru-ac:${q}`, 3600_000, async (): Promise<TagHit[]> => {
  const raw = await getJson('Danbooru', endpoint('/autocomplete.json', { 'search[query]': q, 'search[type]': 'tag_query', limit: '8' }))
  return raw.map((r: any) => ({ value: r.value, count: r.post_count ?? r.tag?.post_count ?? 0, kind: KINDS[r.category ?? r.tag?.category] ?? 'tag', ...(r.antecedent && { also: r.antecedent }) }))
})
