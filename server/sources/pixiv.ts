import type { Art, Page } from '../../shared/types.ts'
import { HttpError } from '../http.ts'
import { byDate, cached, gather, getJson, request, uniqueBy } from './upstream.ts'

const BASE = 'https://www.pixiv.net'
const IMG = 'https://i.pximg.net'

const headers = () => ({
  Referer: `${BASE}/`,
  'User-Agent': 'Mozilla/5.0 (compatible; VoidSync/1.0)',
  'Accept-Language': 'en',
  ...(process.env.PIXIV_SESSION ? { Cookie: `PHPSESSID=${process.env.PIXIV_SESSION}` } : {}),
})
async function ajax(path: string) {
  const r = await getJson('Pixiv', BASE + path, headers())
  if (r.error) throw new HttpError(502, 'Pixiv refused the request.')
  return r.body
}

/** Pixiv's images only load with a pixiv.net referrer, so they go through our proxy. */
const proxied = (url: string) => `/api/pixiv/image?u=${encodeURIComponent(url)}`

/** Listings only link square crops. The uncropped versions follow from the same path. */
export function images(url: string) {
  const id = url.match(/\/img\/(\d{4}(?:\/\d\d){5}\/.+?)_(?:square|custom|master)1200/)?.[1]
  if (!id) return { thumb: proxied(url), full: proxied(url) }
  return {
    thumb: proxied(`${IMG}/c/540x540_70/img-master/img/${id}_master1200.jpg`),
    full: proxied(`${IMG}/img-master/img/${id}_master1200.jpg`),
  }
}

type PixivArt = Art & { ai: boolean; restricted: boolean; sensitive: boolean }

/** `w` is an entry from the ajax endpoints. Ads and hidden works have no id or image. */
export function fromWork(w: any): PixivArt | null {
  if (!w?.id || !w.url?.includes('pximg.net')) return null
  return {
    key: `pixiv:${w.id}`, source: 'pixiv', title: w.title, artist: w.userName, artistKey: String(w.userId),
    tags: w.tags ?? [], ...images(w.url), w: w.width || 1, h: w.height || 1,
    url: `${BASE}/artworks/${w.id}`, createdAt: w.createDate,
    ai: w.aiType === 2, restricted: w.xRestrict > 0, sensitive: w.sl >= 4,
  }
}
export function fromRanking(w: any): PixivArt | null {
  if (!w?.illust_id || !w.url) return null
  return {
    key: `pixiv:${w.illust_id}`, source: 'pixiv', title: w.title, artist: w.user_name, artistKey: String(w.user_id),
    tags: w.tags ?? [], ...images(w.url), w: w.width || 1, h: w.height || 1,
    url: `${BASE}/artworks/${w.illust_id}`, createdAt: new Date(w.illust_upload_timestamp * 1000).toISOString(),
    ai: false, restricted: false, sensitive: (w.illust_content_type?.sexual ?? 0) > 0,
  }
}

export interface PixivOptions { page: number; sensitive: boolean; ai: boolean }
const clean = (items: PixivArt[], o: PixivOptions) => items
  .filter(a => !a.restricted && (o.sensitive || !a.sensitive) && (o.ai || !a.ai))
  .map(({ ai: _a, restricted: _r, sensitive: _s, ...a }): Art => a)
const present = (items: (PixivArt | null)[]) => items.filter(a => a !== null)
const missing = (failed: string[]) => (failed.length ? `Couldn’t load: ${failed.join(', ')}` : undefined)

export async function ranking(mode: string, o: PixivOptions): Promise<Page<Art>> {
  const r = await cached(`pixiv-rank:${mode}:${o.page}`, 110_000, async () => {
    const raw = await getJson('Pixiv', `${BASE}/ranking.php?mode=${mode}&content=illust&format=json&p=${o.page}`, headers())
    return { items: present((raw.contents ?? []).map(fromRanking)), next: raw.next ? Number(raw.next) : null }
  })
  return { items: clean(r.items, o), next: r.next }
}

export async function byTags(tags: string[], o: PixivOptions): Promise<Page<Art>> {
  const { results, failed } = await gather(tags, tag => cached(`pixiv-tag:${tag}:${o.page}`, 110_000, async () => {
    const word = encodeURIComponent(tag)
    const body = await ajax(`/ajax/search/artworks/${word}?word=${word}&order=date_d&mode=safe&p=${o.page}&s_mode=s_tag&type=all&lang=en`)
    const list = body.illustManga
    return { items: present((list?.data ?? []).map(fromWork)), more: o.page < (list?.lastPage ?? Math.ceil((list?.total ?? 0) / 60)) }
  }))
  return {
    items: uniqueBy(clean(results.flatMap(r => r.items), o), a => a.key).sort(byDate),
    next: results.some(r => r.more) ? o.page + 1 : null, notice: missing(failed),
  }
}

const PER_ARTIST = 24
export async function byArtists(ids: string[], o: PixivOptions): Promise<Page<Art>> {
  const { results, failed } = await gather(ids, id => cached(`pixiv-user:${id}:${o.page}`, 110_000, async () => {
    const all = await cached(`pixiv-works:${id}`, 110_000, () => ajax(`/ajax/user/${id}/profile/all?lang=en`))
    // An empty list arrives as [] and a filled one as { id: null, ... }.
    const works = [...Object.keys(all.illusts ?? {}), ...Object.keys(all.manga ?? {})].map(Number).filter(n => n > 100).sort((a, b) => b - a)
    const slice = works.slice((o.page - 1) * PER_ARTIST, o.page * PER_ARTIST)
    if (!slice.length) return { items: [], more: false }
    const query = slice.map(n => `ids%5B%5D=${n}`).join('&')
    const body = await ajax(`/ajax/user/${id}/profile/illusts?${query}&work_category=illustManga&is_first_page=0&lang=en`)
    return { items: present(Object.values(body.works ?? {}).map(fromWork)), more: works.length > o.page * PER_ARTIST }
  }))
  return {
    items: uniqueBy(clean(results.flatMap(r => r.items), o), a => a.key).sort(byDate),
    next: results.some(r => r.more) ? o.page + 1 : null, notice: missing(failed),
  }
}

export const artistName = (id: string) => cached(`pixiv-name:${id}`, 24 * 3600_000, async () =>
  (await ajax(`/ajax/user/${id}?full=0&lang=en`)).name as string)

export async function image(u: string) {
  let url: URL
  try { url = new URL(u) } catch { throw new HttpError(400, 'Not an image address.') }
  if (url.origin !== IMG || url.username) throw new HttpError(400, 'Only Pixiv images are served here.')
  const res = await request('Pixiv', url, headers())
  const type = res.headers.get('content-type') ?? ''
  if (!/^image\/(jpeg|png|gif|webp)$/.test(type)) {
    await res.body?.cancel()
    throw new HttpError(502, 'Pixiv sent something that isn’t an image.')
  }
  return { type, body: res.body! }
}
