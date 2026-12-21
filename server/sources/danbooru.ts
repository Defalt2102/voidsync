import type { Art, Page } from '../../shared/types.ts'
import { fetchImage } from './image.ts'
import { byDate, cached, gather, getJson, uniqueBy } from './upstream.ts'

const BASE = 'https://danbooru.donmai.us'
const LIMIT = 60
/** Never shown beyond the general rating, whatever the settings say. */
const MINORS = new Set(['loli', 'shota', 'oppai_loli', 'toddlercon', 'toddler', 'baby', 'infant', 'child', 'female_child', 'male_child', 'aged_down', 'kindergarten_uniform'])
const words = (s?: string) => (s ?? '').split(' ').filter(Boolean)
const pretty = (tag: string) => tag.replace(/_/g, ' ')

function endpoint(path: string, params: Record<string, string>) {
  const url = new URL(path, BASE)
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
  const { DANBOORU_LOGIN: login, DANBOORU_API_KEY: key } = process.env
  if (login && key) { url.searchParams.set('login', login); url.searchParams.set('api_key', key) }
  return url
}

export function toArt(p: any): (Art & { rating: string; all: string[] }) | null {
  const variant = (t: string) => p.media_asset?.variants?.find((v: any) => v.type === t)?.url
  const isImage = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif'].includes(p.file_ext)
  const thumb = variant('720x720') ?? variant('360x360') ?? p.preview_file_url
  const full = isImage ? p.large_file_url ?? p.file_url : thumb
  // Banned and restricted posts come without file URLs.
  if (!p.id || !thumb || !full) return null
  const artists = words(p.tag_string_artist)
  const characters = words(p.tag_string_character)
  const all = [...artists, ...characters, ...words(p.tag_string_copyright), ...words(p.tag_string_general), ...words(p.tag_string_meta)]
  return {
    key: `danbooru:${p.id}`, source: 'danbooru',
    title: characters.slice(0, 3).map(pretty).join(', ') || words(p.tag_string_copyright).slice(0, 2).map(pretty).join(', ') || `Post ${p.id}`,
    artist: artists.map(pretty).join(', ') || 'Unknown artist', artistKey: artists[0] ?? '',
    tags: all.slice(0, 60), all,
    thumb, full, w: p.image_width || 1, h: p.image_height || 1,
    url: `${BASE}/posts/${p.id}`, createdAt: p.created_at, rating: p.rating,
  }
}

export interface DanbooruQuery { queries: string[]; hide: string[]; sensitive: boolean; explicit: boolean; page: number }

/** One request per followed tag, merged. That also sidesteps the two-tag limit for anonymous access. */
export async function posts({ queries, hide, sensitive, explicit, page }: DanbooruQuery): Promise<Page<Art>> {
  const { results, failed } = await gather(queries.length ? queries : [''], q =>
    cached(`danbooru:${q}:${page}`, 25_000, async () => {
      const raw = await getJson('Danbooru', endpoint('/posts.json', { tags: q, limit: String(LIMIT), page: String(page) }))
      return { full: raw.length >= LIMIT, items: (raw as any[]).map(toArt).filter(a => a !== null) }
    }))
  const allowed = ['g', ...(sensitive ? ['s'] : []), ...(explicit ? ['q', 'e'] : [])]
  const hidden = new Set(hide)
  const items = results.flatMap(r => r.items)
    .filter(a => allowed.includes(a.rating) && !a.all.some(t => hidden.has(t) || (a.rating !== 'g' && MINORS.has(t))))
    .map(({ rating: _r, all: _a, ...a }): Art => a)
  return {
    items: uniqueBy(items, a => a.key).sort(byDate),
    next: results.some(r => r.full) && page < 50 ? page + 1 : null,
    notice: failed.length ? `Couldn’t load: ${failed.join(', ')}` : undefined,
  }
}

export const image = (u: string) => fetchImage('Danbooru', 'https://cdn.donmai.us', u, { Referer: `${BASE}/` })

export interface TagHit { value: string; count: number; kind: string }
const KINDS: Record<number, string> = { 0: 'tag', 1: 'artist', 3: 'series', 4: 'character', 5: 'meta' }

export const autocomplete = (q: string) => cached(`danbooru-ac:${q}`, 3600_000, async (): Promise<TagHit[]> => {
  const raw = await getJson('Danbooru', endpoint('/autocomplete.json', { 'search[query]': q, 'search[type]': 'tag_query', limit: '8' }))
  return raw.map((r: any) => ({ value: r.value, count: r.post_count ?? r.tag?.post_count ?? 0, kind: KINDS[r.category ?? r.tag?.category] ?? 'tag' }))
})
