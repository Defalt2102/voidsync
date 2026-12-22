/**
 * Gelbooru's API wants a key from everyone, so this reads its public pages instead.
 * They don't name artists, sizes or dates in a list. `post` looks those up for one picture.
 */
import type { Art, Page } from '../shared/types.ts'
import { HttpError } from '../shared/error.ts'
import { MINORS, type TagHit } from './danbooru.ts'
import { cached, gather, getJson, getText, uniqueBy } from './upstream.ts'

const BASE = 'https://gelbooru.com'
const LIMIT = 42
const DAY = 86_400_000
/** What Gelbooru says besides the tags Danbooru uses as well. */
const YOUNG = new Set([...MINORS, 'lolicon', 'shotacon', 'young', 'preteen', 'underage', 'kodomo_doushi', 'elementary_school_student', 'grade_schooler', 'age_regression'])
/** Left out of the search itself, so pages don't come back half empty. What still gets through is caught by YOUNG. */
const NEVER = ['loli', 'shota', 'lolicon', 'shotacon', 'toddlercon', 'oppai_loli', 'child', 'female_child', 'male_child', 'toddler', 'aged_down'].map(t => `-${t}`)
/**
 * Gelbooru leaves some pictures out, such as gore, until "Display all site content" is on in its options. That's a cookie, no account.
 * The name in the address tells the companion to send it (rule 5 in extension/background.js). Gelbooru itself ignores it there.
 */
const ALL = 'fringeBenefits'
const RATINGS = ['general', 'sensitive', 'questionable', 'explicit']
const pretty = (tag: string) => tag.replace(/_/g, ' ')
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'' }
const decode = (s: string) => s.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, n, x, name) => (n ? String.fromCodePoint(+n) : x ? String.fromCodePoint(parseInt(x, 16)) : ENTITIES[name] ?? all))

const page = (params: Record<string, string>) => `${BASE}/index.php?${new URLSearchParams(params)}`
const read = (params: Record<string, string>) => getText('Gelbooru', page(params), { Accept: 'text/html', ...(params[ALL] && { Cookie: `${ALL}=yup` }) })

type Listed = Art & { id: number; rating: string; all: string[] }
/** What kind each tag is. Lists name it for the most frequent ones, and it adds up over time. */
const kinds = new Map<string, string>()
function learn(html: string) {
  const here: [string, string][] = []
  for (const [, kind, tag] of html.matchAll(/<li class="tag-type-(\w+)">[\s\S]*?s=list&amp;tags=([^"&]+)"/g)) {
    try { here.push([kind, decode(decodeURIComponent(tag.replace(/\+/g, ' ')))]) } catch { /* not an address */ }
  }
  if (kinds.size > 5000) kinds.clear()
  for (const [kind, tag] of here) kinds.set(tag, kind)
  return here
}
function describe(tags: string[], id: number) {
  const of = (kind: string) => tags.filter(t => kinds.get(t) === kind), artists = of('artist')
  const first = ['artist', 'character', 'copyright'].flatMap(of)
  return {
    title: of('character').slice(0, 3).map(pretty).join(', ') || of('copyright').slice(0, 2).map(pretty).join(', ') || `Post ${id}`,
    artist: artists.map(pretty).join(', '), artistKey: artists[0] ?? '',
    tags: [...first, ...tags.filter(t => !first.includes(t))].slice(0, 60),
  }
}
export function parseList(html: string): Listed[] {
  learn(html)
  return [...html.matchAll(/<a id="p(\d+)"[^>]*>\s*<img src="(https:\/\/img\d\.gelbooru\.com)\/+thumbnails\/(\w\w\/\w\w)\/thumbnail_(\w{32})\.jpg" title="([^"]*)"/g)].flatMap(([, n, host, folder, hash, title]) => {
    const words = decode(title).split(/\s+/).filter(Boolean), rating = words.findLast(w => w.startsWith('rating:'))?.slice(7) ?? ''
    // Without a rating it isn't known what this is.
    if (!RATINGS.includes(rating)) return []
    const id = Number(n), all = words.filter(w => !/^(rating:[a-z]+|score:-?\d+)$/.test(w)), sample = `${host}/samples/${folder}/sample_${hash}.jpg`
    return [{
      key: `gelbooru:${id}`, source: 'gelbooru' as const, ...describe(all, id), id, rating, all,
      // Small pictures have no sample. The page then falls back to the thumbnail, see remoteImage.ts.
      thumb: sample, full: sample, w: 0, h: 0, url: page({ page: 'post', s: 'view', id: n }), createdAt: '',
    }]
  })
}

/** What only a picture's own page says. */
export function parsePost(html: string, id: number): Partial<Art> | null {
  const tags = html.match(/<section class="image-container[^>]*data-tags="([^"]*)"/)?.[1] ?? html.match(/<section class="image-container[^>]*data-tags='([^']*)'/)?.[1]
  const size = html.match(/<li>Size: (\d+)x(\d+)/), posted = html.match(/<li>Posted: (\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d)/), rating = html.match(/<li>Rating: (\w+)/)?.[1]?.toLowerCase()
  if (!posted) return null
  learn(html)
  const all = decode(tags ?? '').split(/\s+/).filter(Boolean), image = html.match(/<img[^>]*id="image"[^>]*src="([^"]+)"/)?.[1]?.replace(/(\.com)\/+/, '$1/')
  const { artist, ...rest } = describe(all, id)
  return {
    ...(all.length ? { ...rest, artist: artist || 'Unknown artist' } : { artist: 'Unknown artist' }),
    ...(size && { w: +size[1], h: +size[2] }), ...(rating && { explicit: rating === 'questionable' || rating === 'explicit' }),
    ...(image && /\.(jpe?g|png|gif|webp|avif)$/i.test(image) && { full: decode(image) }),
    // Gelbooru's clock runs on Chicago's winter time.
    createdAt: new Date(`${posted[1]}T${posted[2]}-06:00`).toISOString(),
  }
}
export const post = (id: number) => cached(`gelbooru-post:${id}`, 3600_000, async () => {
  const found = parsePost(await read({ page: 'post', s: 'view', id: String(id) }), id)
  if (!found) throw new HttpError(404, 'Gelbooru couldn’t find that.')
  return found
})

const list = (tags: string, n: number, ttl = 45_000, all = false) => cached(`gelbooru:${all}:${tags}:${n}`, ttl, async () => {
  const html = await read({ page: 'post', s: 'list', tags, pid: String((n - 1) * LIMIT), ...(all && { [ALL]: 'yup' }) })
  if (!/class="thumbnail-container|thumbnail-preview|Nobody here/i.test(html)) throw new HttpError(502, 'Gelbooru sent an answer VoidSync can’t read.')
  return { items: parseList(html), full: (html.match(/class="thumbnail-preview/g)?.length ?? 0) >= LIMIT }
})

export const spans = { now: DAY, week: 7 * DAY, month: 30 * DAY }
/** Gelbooru can't be asked for a time, only for post numbers. How fast those grow tells where a week ago was. */
const since = (trend: keyof typeof spans) => cached('gelbooru-pace', 6 * 3600_000, async () => {
  const newest = (await list('', 1)).items[0]?.id, before = newest && (await list(`id:<${newest - 30_000}`, 1)).items[0]?.id
  if (!newest || !before) throw new HttpError(502, 'Gelbooru sent an answer VoidSync can’t read.')
  const [a, b] = await Promise.all([post(newest), post(before)])
  return { newest, at: Date.parse(a.createdAt!), pace: (newest - before) / Math.max(1, Date.parse(a.createdAt!) - Date.parse(b.createdAt!)) }
}, true).then(p => Math.round(p.newest + p.pace * (Date.now() - p.at - spans[trend])))

/** Single tags are asked for together: "one of these" is one request. */
export function together(queries: string[]) {
  const plain = queries.filter(q => /^[^-~{}*:\s][^~{}*:\s]*$/.test(q)), rest = queries.filter(q => !plain.includes(q)), out: string[] = []
  for (let i = 0; i < plain.length; i += 12) { const some = plain.slice(i, i + 12); out.push(some.length > 1 ? `{${some.join(' ~ ')}}` : some[0]) }
  return [...out, ...rest]
}

export interface GelbooruQuery { trend?: keyof typeof spans; queries: string[]; hide: string[]; sensitive: boolean; explicit: boolean; /** Also what Gelbooru leaves out by default. */ all?: boolean; page: number }
export async function posts({ trend, queries, hide, sensitive, explicit, all = false, page }: GelbooruQuery): Promise<Page<Art>> {
  const allowed = new Set(['general', ...(sensitive ? ['sensitive'] : []), ...(explicit ? ['questionable', 'explicit'] : [])]), hidden = new Set(hide)
  const only = [...RATINGS.filter(r => !allowed.has(r)).map(r => `-rating:${r}`), ...(all ? NEVER : allowed.size > 1 ? NEVER.slice(0, 2) : [])].join(' ')
  const asked = trend ? [`sort:score:desc id:>${Math.round(await since(trend) / 100) * 100}`] : queries.length ? together(queries) : ['']
  const { results, failed } = await gather(asked, q => list(`${q} ${only}`.trim(), page, trend ? 5 * 60_000 : undefined, all))
  const items = uniqueBy(results.flatMap(r => r.items), a => a.key).filter(a => allowed.has(a.rating) && !a.all.some(t => hidden.has(t) || ((all || a.rating !== 'general') && YOUNG.has(t))))
  return {
    items: (trend ? items : items.sort((a, b) => b.id - a.id)).map(({ id: _i, all: _a, rating, ...a }): Art => ({ ...a, explicit: rating === 'questionable' || rating === 'explicit' })),
    next: results.some(r => r.full) && page < 100 ? page + 1 : null,
    notice: failed.length ? `Couldn’t load: ${failed.join(', ')}` : undefined,
  }
}

const KINDS: Record<string, string> = { copyright: 'series', metadata: 'meta' }
export const autocomplete = (q: string) => cached(`gelbooru-ac:${q}`, 3600_000, async (): Promise<TagHit[]> => {
  const raw = await getJson('Gelbooru', page({ page: 'autocomplete2', term: q, type: 'tag_query', limit: '8' }))
  return (Array.isArray(raw) ? raw : []).slice(0, 8).map((r: any) => ({ value: decode(String(r.value)), count: Number(r.post_count) || 0, kind: KINDS[r.category] ?? String(r.category ?? 'tag') }))
})
