import type { Art, Page } from '../shared/types.ts'
import { HttpError } from '../shared/error.ts'
import { keys } from './keys.ts'
import { byDate, cached, gather, getJson, uniqueBy } from './upstream.ts'

const BASE = 'https://www.pixiv.net'
const IMG = 'https://i.pximg.net'

export const headers = () => ({
  Referer: `${BASE}/`,
  'User-Agent': 'Mozilla/5.0 (compatible; VoidSync/1.0)',
  'Accept-Language': 'en',
  ...(keys.pixivSession ? { Cookie: `PHPSESSID=${keys.pixivSession}` } : {}),
})
async function ajax(path: string) {
  const r = await getJson('Pixiv', BASE + path, headers())
  if (r.error) throw new HttpError(502, 'Pixiv refused the request.')
  return r.body
}

/** Listings only link square crops. The uncropped versions follow from the same path. */
export function images(url: string) {
  const id = url.match(/\/img\/(\d{4}(?:\/\d\d){5}\/.+?)_(?:square|custom|master)1200/)?.[1]
  if (!id) return { thumb: url, full: url }
  return {
    thumb: `${IMG}/c/540x540_70/img-master/img/${id}_master1200.jpg`,
    full: `${IMG}/img-master/img/${id}_master1200.jpg`,
  }
}

type PixivArt = Art & { ai: boolean; restricted: boolean; sensitive: boolean; never?: boolean }
/** Never shown among sensitive or R-18 works, whatever the settings say. */
export const MINORS = /ロリ|ろり|ショタ|しょた|幼女|幼児|幼稚園|園児|児童|女児|男児|赤ちゃん|子供|子ども|こども|小学|中学|高校|女子高生|男子高生|未成年|低学年|ペド|萝莉|蘿莉|正太|로리|쇼타|^(js|jc|jk)\d?$|\b(loli|lolicon|shota|shotacon|child|children|kid|kids|toddler|baby|infant|minor|underage|(elementary|middle|high) ?school)\b/i
const tagsOf = (w: any): string[] => (w.tags ?? []).filter((t: unknown) => typeof t === 'string')

/** `w` is an entry from the ajax endpoints. Ads and hidden works have no id or image. */
export function fromWork(w: any): PixivArt | null {
  // What an account may not see comes as a placeholder.
  if (!w?.id || w.isMasked || !w.url?.includes('i.pximg.net')) return null
  return {
    key: `pixiv:${w.id}`, source: 'pixiv', title: w.title, artist: w.userName, artistKey: String(w.userId),
    tags: tagsOf(w), ...images(w.url), w: w.width || 1, h: w.height || 1,
    url: `${BASE}/artworks/${w.id}`, createdAt: w.createDate,
    ai: w.aiType === 2, restricted: w.xRestrict > 0, sensitive: w.sl >= 4, never: w.xRestrict > 1,
  }
}
export function fromRanking(w: any, restricted = false): PixivArt | null {
  if (!w?.illust_id || !w.url) return null
  return {
    key: `pixiv:${w.illust_id}`, source: 'pixiv', title: w.title, artist: w.user_name, artistKey: String(w.user_id),
    tags: tagsOf(w), ...images(w.url), w: w.width || 1, h: w.height || 1,
    url: `${BASE}/artworks/${w.illust_id}`, createdAt: new Date(w.illust_upload_timestamp * 1000).toISOString(),
    ai: false, restricted, sensitive: (w.illust_content_type?.sexual ?? 0) > 0, never: !!w.illust_content_type?.lo,
  }
}

export interface PixivOptions { page: number; sensitive: boolean; explicit?: boolean; ai: boolean }
const clean = (items: PixivArt[], o: PixivOptions) => items
  .filter(a => !a.never && (a.restricted ? !!o.explicit : o.sensitive || !a.sensitive) && (o.ai || !a.ai) && !((a.restricted || a.sensitive) && a.tags.some(t => MINORS.test(t))))
  .map(({ ai: _a, restricted, sensitive: _s, never: _n, ...a }): Art => ({ ...a, explicit: restricted }))
const present = (items: (PixivArt | null)[]) => items.filter(a => a !== null)
const missing = (failed: string[]) => (failed.length ? `Couldn’t load: ${failed.join(', ')}` : undefined)

const rank = (mode: string, page: number) => cached(`pixiv-rank:${mode}:${page}`, 110_000, async () => {
  const raw = await getJson('Pixiv', `${BASE}/ranking.php?mode=${mode}&content=illust&format=json&p=${page}`, headers())
  return { items: present((raw.contents ?? []).map((w: any) => fromRanking(w, mode.endsWith('_r18')))), next: raw.next ? Number(raw.next) : null }
})
/** Pixiv ranks R-18 works on their own, and only by day and week. They take turns with the others. */
export async function ranking(mode: string, o: PixivOptions): Promise<Page<Art>> {
  const both = o.explicit && ['daily', 'weekly'].includes(mode)
  const [all, adult] = await Promise.all([rank(mode, o.page), both ? rank(`${mode}_r18`, o.page).catch(() => null) : null])
  const a = clean(all.items, o), b = clean(adult?.items ?? [], o)
  return {
    items: uniqueBy(Array.from({ length: Math.max(a.length, b.length) }, (_, i) => [a[i], b[i]]).flat().filter(x => !!x), x => x.key), next: all.next ?? adult?.next ?? null,
    notice: both && !adult && o.page === 1 ? 'Pixiv doesn’t show its R-18 ranking to you. See the block settings.' : undefined,
  }
}

export async function byTags(tags: string[], o: PixivOptions): Promise<Page<Art>> {
  const mode = o.explicit ? 'all' : 'safe'
  const { results, failed } = await gather(tags, tag => cached(`pixiv-tag:${tag}:${mode}:${o.page}`, 110_000, async () => {
    const word = encodeURIComponent(tag)
    const body = await ajax(`/ajax/search/artworks/${word}?word=${word}&order=date_d&mode=${mode}&p=${o.page}&s_mode=s_tag&type=all&lang=en`)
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
