/**
 * Public boards and profiles, from the addresses Pinterest's own widgets for websites read. They take no key and no sign-in,
 * and every web page may ask them, so this works without the companion. They give the latest 50 pins, and no search.
 */
import type { Art, Page } from '../shared/types.ts'
import { PLACE } from '../shared/pinterest.ts'
import { HttpError } from '../shared/error.ts'
import { cached, gather, getJson, uniqueBy } from './upstream.ts'

const API = 'https://widgets.pinterest.com/v3/pidgets'
export interface Board { place: string; name: string; cover: string }
/** `boards` are those its latest pins are on: Pinterest has no list of all of them. */
export interface Found { place: string; name: string; boards: Board[]; pins: number }

const plain = (s: unknown) => String(s ?? '').replace(/&#(\d+);/g, (_, n) => { try { return String.fromCodePoint(+n) } catch { return '' } }).replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
const placeOf = (url: unknown) => { const raw = String(url ?? '').split('/').filter(Boolean).map(p => { try { return decodeURIComponent(p) } catch { return p } }).join('/'); return PLACE.test(raw) ? raw : '' }
/** Pinterest makes every size of a picture there is. This is the largest one on its own pages. */
const large = (url: string) => url.replace(/^(https:\/\/i\.pinimg\.com\/)\d+x\//, '$1736x/')
const ours = (url: unknown): url is string => typeof url === 'string' && /^https:\/\/i\.pinimg\.com\/[\w/.-]+$/.test(url)

export function toArt(p: any): Art | null {
  const img = p?.images?.['564x'] ?? p?.images?.['236x']
  if (!/^\d{1,25}$/.test(p?.id) || !ours(img?.url)) return null
  const board = plain(p.board?.name)
  return {
    key: `pinterest:${p.id}`, source: 'pinterest', title: (plain(p.description) || board || 'Pin').slice(0, 200), artist: '', artistKey: '', tags: [],
    thumb: img.url, full: large(img.url), w: img.width || 2, h: img.height || 3, url: `https://www.pinterest.com/pin/${p.id}/`, createdAt: '', explicit: false,
  }
}
function read(place: string): Promise<any> {
  const [who, board, section] = place.split('/').map(encodeURIComponent)
  const path = section ? `sections/${who}/${board}/${section}` : board ? `boards/${who}/${board}` : `users/${who}`
  // One attempt at each board every minute is plenty, however many blocks show it.
  return cached(`pinterest:${place.toLowerCase()}`, 60_000, async () => (await getJson('Pinterest', `${API}/${path}/pins/`))?.data ?? {})
}
/** Pinterest keeps the order people gave a board. Several take turns, so none hides the others. */
export async function pins(places: string[]): Promise<Page<Art>> {
  const { results, failed } = await gather(places, async p => ((await read(p)).pins ?? []).map(toArt).filter(Boolean) as Art[])
  const items: Art[] = []
  for (let i = 0; results.some(r => i < r.length); i++) for (const r of results) if (r[i]) items.push(r[i])
  return { items: uniqueBy(items, a => a.key), next: null, ...(failed.length && { notice: `Couldn’t load ${failed.join(', ')}. It may be secret now, or gone.` }) }
}
/** Looks whether it's there, before a block shows it. */
export async function find(place: string): Promise<Found> {
  const [who, board, section] = place.split('/')
  let data: any
  try { data = await read(place) } catch (e) {
    if ((e as HttpError).status !== 404) throw e
    throw new HttpError(404, board ? 'Pinterest doesn’t show this board. It may be secret, or its address changed.' : `Pinterest knows nobody called “${who}”. Your name is in the address of your profile, right after pinterest.com/.`)
  }
  const boards = uniqueBy((data.pins ?? []).map((p: any) => ({ place: placeOf(p.board?.url), name: plain(p.board?.name), cover: ours(p.images?.['236x']?.url) ? p.images['236x'].url : '' })).filter((b: Board) => b.place && b.name) as Board[], b => b.place)
    // The first pin of each is its cover.
    .map(b => ({ ...b, cover: (data.pins.find((p: any) => placeOf(p.board?.url) === b.place)?.images?.['236x']?.url ?? b.cover) as string }))
  return { place, name: section ? section.replace(/-/g, ' ') : (board ? plain(data.board?.name) : plain(data.user?.full_name)) || place.split('/').at(-1)!, boards: board ? [] : boards, pins: (data.pins ?? []).length }
}
/** The board a pin is on. */
export async function boardOf(pin: string): Promise<string> {
  const res = await getJson('Pinterest', `${API}/pins/info/?pin_ids=${encodeURIComponent(pin)}`), place = placeOf(res?.data?.[0]?.board?.url)
  if (!place) throw new HttpError(404, 'Pinterest doesn’t say which board this pin is on. Paste the link of the board instead.')
  return place
}
