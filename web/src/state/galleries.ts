/** Galleries: which one a block has, and adding, arranging and removing pictures. Shown at once, then sent. */
import { create } from 'zustand'
import type { Gallery, Pic, Place } from '../../../shared/types.ts'
import { api, errorText } from '../lib/api.ts'
import { fetchSource, type Source } from '../lib/pictures.ts'
import { onLive, sendLive } from '../lib/live.ts'
import { beside } from '../lib/pinboard.ts'
import { smallCopy, upload, type Ready, naming } from '../lib/upload.ts'
import { last as nameAt } from '../lib/save.ts'
import { store } from './joints.ts'
import { recordStep, Step } from './history.ts'
import { useSession } from './session.ts'
import { toast } from './ui.ts'

const order = (a: Pic, b: Pic) => a.pos - b.pos || (a.id < b.id ? -1 : 1)
const withPic = (g: Gallery, id: string, pic: Pic | null): Gallery => ({ ...g, pics: pic ? [...g.pics.filter(p => p.id !== id), pic].sort(order) : g.pics.filter(p => p.id !== id) })
export const galleries = store<Gallery>('gallerys', 'gallery', (e): Gallery | number | null | undefined => {
  if (e.t === 'gallery') return e.gallery
  if (e.t === 'gallery-gone') return e.id
  if (e.t === 'gallery-places') { const g = here(e.gallery); return g ? withPlaces(g, arriving(g.id, e.places)) : null }
  if (e.t !== 'gallery-pic') return undefined
  const g = here(e.gallery)
  return g ? withPic(g, e.id, e.pic) : null
})
function here(id: number): Gallery | undefined { return galleries.use.getState().all[id] }
export const keepPic = (gallery: number, pic: Pic) => put(gallery, pic.id, pic)
const put = (gallery: number, id: string, pic: Pic | null) => galleries.use.setState(s => (s.all[gallery] ? { all: { ...s.all, [gallery]: withPic(s.all[gallery], id, pic) } } : s))

type Places = Record<string, Place | null>
const withPlaces = (g: Gallery, places: Places): Gallery => ({ ...g, pics: g.pics.map(p => { if (!(p.id in places)) return p; const { at: _, ...rest } = p, at = places[p.id]; return at ? { ...rest, at } : rest }) })
/** Pictures being moved here, or whose move isn't confirmed yet. What others do with them meanwhile waits, so nothing jumps back and forth. */
const busy = new Map<string, { n: number; late?: Place | null }>()
const arriving = (gallery: number, places: Places) => Object.fromEntries(Object.entries(places).filter(([id, at]) => { const b = busy.get(`${gallery}/${id}`); if (b) b.late = at; return !b }))
export function hold(gallery: number, ids: string[]) { for (const id of ids) { const k = `${gallery}/${id}`, b = busy.get(k); if (b) b.n++; else busy.set(k, { n: 1 }) } }
export function letGo(gallery: number, ids: string[]) {
  const late: Places = {}
  for (const id of ids) { const k = `${gallery}/${id}`, b = busy.get(k); if (b && !--b.n) { busy.delete(k); if (b.late !== undefined) late[id] = b.late } }
  if (Object.keys(late).length) galleries.use.setState(s => (s.all[gallery] ? { all: { ...s.all, [gallery]: withPlaces(s.all[gallery], late) } } : s))
}
/** Puts pictures somewhere in the free layout. Ctrl+Z puts them back. */
export function placePics(gallery: number, places: Places, undoable = true) {
  const g = here(gallery), ids = Object.keys(places)
  if (!g || !ids.length) return
  if (undoable) recordStep(() => putBack(gallery, Object.fromEntries(g.pics.filter(p => p.id in places).map(p => [p.id, p.at ?? null]))))
  galleries.use.setState(s => ({ all: { ...s.all, [gallery]: withPlaces(g, places) } }))
  hold(gallery, ids)
  api('PUT', `/gallerys/${gallery}/places`, places).catch(e => { toast(errorText(e)); void galleries.load() }).finally(() => letGo(gallery, ids))
}
function putBack(gallery: number, places: Places): Step {
  const g = here(gallery), were = Object.fromEntries((g?.pics ?? []).filter(p => p.id in places).map(p => [p.id, p.at ?? null]))
  placePics(gallery, places, false)
  return new Step(() => putBack(gallery, were))
}
/** What others are moving right now, by gallery and picture. */
export const useShifts = create<Record<number, Record<string, { at: Place; by: number }>>>(() => ({}))
const quiet = new Map<string, number>()
const drop = (gallery: number, ids: string[]) => useShifts.setState(s => { const all = { ...s[gallery] }; for (const id of ids) delete all[id]; return { [gallery]: all } })
onLive(e => {
  if (e.t === 'gallery-places') return useShifts.getState()[e.gallery] && drop(e.gallery, Object.keys(e.places))
  if (e.t !== 'gallery-shift') return
  const ids = Object.keys(e.places).filter(id => !busy.has(`${e.gallery}/${id}`))
  useShifts.setState(s => ({ [e.gallery]: { ...s[e.gallery], ...Object.fromEntries(ids.map(id => [id, { at: e.places[id], by: e.by }])) } }))
  // They may have closed the page with it in their hand.
  for (const id of ids) { const k = `${e.gallery}/${id}`; clearTimeout(quiet.get(k)); quiet.set(k, window.setTimeout(() => { quiet.delete(k); drop(e.gallery, [id]) }, 4000)) }
})
let told = 0
/** Lets the others watch. Without `now` only as often as it takes to look smooth. */
export function tellShift(gallery: number, places: Record<string, Place>, now = false) {
  if ((here(gallery)?.members.length ?? 0) < 2 || (!now && Date.now() - told < 60)) return
  told = Date.now()
  sendLive({ t: 'gallery-shift', gallery, places })
}

/** Each block has its own, for the board it's on. See server/galleries.ts. */
export const galleryOf = (all: Record<number, Gallery>, block: string, desk: number | null) => Object.values(all).find(g => g.block === block && g.desk === desk)
/** Makes the one for a block, or brings along what it had elsewhere. */
export async function bindGallery(block: string, desk: number | null, from: number | null = null, frame = false) {
  const g = await api<Gallery>('POST', '/gallerys', { block, desk, from, frame })
  galleries.use.setState(s => ({ all: { ...s.all, [g.id]: g } }))
  return g.id
}
const find = (gallery: number, id: string) => galleries.use.getState().all[gallery]?.pics.find(p => p.id === id)

/** On their way up. Only this page sees them. */
export interface Coming { id: string; pos: number; preview: string; w: number; h: number; part: number; at?: Place }
export const useComing = create<Record<number, Coming[]>>(() => ({}))
const coming = (g: number, change: (all: Coming[]) => Coming[]) => useComing.setState(s => ({ [g]: change(s[g] ?? []) }))

export const newPicId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('')
let free = 3
const line: (() => void)[] = []
/** A few at a time, so a whole folder doesn't choke the browser. */
async function inTurn(job: () => Promise<void>) {
  if (free) free--; else await new Promise<void>(r => line.push(r))
  try { await job() } finally { const next = line.shift(); if (next) next(); else free++ }
}
/** Uploads one, and a small copy where that helps. */
export async function sendUp(gallery: number, got: Ready, onPart: (n: number) => void, name?: string) {
  const send = (b: Blob, w: number, h: number, part?: (n: number) => void, name?: string) => upload<{ id: string }>('POST', `/gallerys/${gallery}/files?w=${w}&h=${h}${naming(name)}`, b, part).then(f => `/api/files/${f.id}`)
  const src = await send(got.blob, got.w, got.h, onPart, name), small = got.video ? null : await smallCopy(got)
  return { src, thumb: small ? await send(small.blob, small.w, small.h) : undefined }
}
/** Where new pictures go in the free layout, and how tall they get. */
export interface Spot { x: number; y: number; tall: number }
/** Puts pictures at the end, or before the one with this id. With `spot`, they also get a place around it. */
export async function addPictures(gallery: number, sources: Source[], before?: string, spot?: Spot, ids?: string[]) {
  if (!sources.length) return toast('There’s no picture in what you dropped.')
  if (sources.length > 100) toast('That’s a lot of pictures. The first 100 are added.')
  const list = sources.slice(0, 100), pics = galleries.use.getState().all[gallery]?.pics ?? [], at = before ? pics.findIndex(p => p.id === before) : -1
  const last = Math.max(0, ...pics.map(p => p.pos), ...(useComing.getState()[gallery] ?? []).map(c => c.pos))
  const from = at < 0 ? last : pics[at - 1]?.pos ?? pics[at].pos - 1, step = at < 0 ? 1 : (pics[at].pos - from) / (list.length + 1)
  const waiting = list.map((source, i) => ({ source, id: ids?.[i] ?? newPicId(), pos: from + step * (i + 1) })), max = useSession.getState().features.maxUpload, failed: string[] = []
  coming(gallery, all => [...all, ...waiting.map(w => ({ id: w.id, pos: w.pos, preview: '', w: 1, h: 1, part: 0 }))])
  const top = Math.max(0, ...pics.map(p => p.at?.z ?? 0)), placed = (i: number, w: number, h: number): Place | undefined => spot && { ...beside(spot, i, list.length, w / h), r: 0, z: top + 1 + i }
  await Promise.all(waiting.map(({ source, id, pos }, i) => inTurn(async () => {
    let preview = ''
    try {
      const got = await fetchSource(source), meta = 'file' in source ? {} : { title: source.title, link: source.link, art: source.art }
      let src: string, thumb: string | undefined
      if ('src' in got) src = got.src
      else {
        preview = got.preview
        if (got.video) throw new Error('Galleries hold pictures. Drop a video on the canvas or into a chat instead.')
        if (got.blob.size > max) throw new Error(`One picture is too big. The limit is ${Math.floor(max / 1048576)} MB.`)
        coming(gallery, all => all.map(c => (c.id === id ? { ...c, preview, w: got.w, h: got.h, at: placed(i, got.w, got.h) } : c)))
        ;({ src, thumb } = await sendUp(gallery, got, part => coming(gallery, all => all.map(c => (c.id === id ? { ...c, part } : c))), 'file' in source ? source.file.name : source.art || !source.urls[0]?.startsWith('https:') ? undefined : nameAt(source.urls[0])))
      }
      put(gallery, id, await api<Pic>('POST', `/gallerys/${gallery}/pics`, { id, pos, src, thumb, w: got.w, h: got.h, explicit: source.explicit || undefined, at: placed(i, got.w, got.h), ...meta }))
    } catch (e) { failed.push(errorText(e)) } finally {
      coming(gallery, all => all.filter(c => c.id !== id))
      if (preview) setTimeout(() => URL.revokeObjectURL(preview), 1000)
    }
  })))
  if (failed.length) toast(failed.length === 1 ? failed[0] : `${failed.length} of ${list.length} didn’t work. ${failed[0]}`)
}
export function changePic(gallery: number, id: string, p: Partial<Pick<Pic, 'pos' | 'explicit'>>) {
  const old = find(gallery, id)
  if (!old) return
  put(gallery, id, { ...old, ...p })
  api<Pic>('PATCH', `/gallerys/${gallery}/pics/${id}`, p).catch(e => { toast(errorText(e)); void galleries.load() })
}
/** Moves one before another, or to the end. */
export function movePic(gallery: number, id: string, before?: string) {
  const pics = (galleries.use.getState().all[gallery]?.pics ?? []).filter(p => p.id !== id), at = before ? pics.findIndex(p => p.id === before) : pics.length
  if (id === before || at < 0) return
  const a = pics[at - 1]?.pos, b = pics[at]?.pos
  changePic(gallery, id, { pos: a === undefined ? (b ?? 1) - 1 : b === undefined ? a + 1 : (a + b) / 2 })
}
export function removePic(gallery: number, pic: Pic) {
  put(gallery, pic.id, null)
  const { by: _, ...back } = pic
  api('DELETE', `/gallerys/${gallery}/pics/${pic.id}`).then(
    () => toast('Picture removed.', { label: 'Undo', run: () => void api('POST', `/gallerys/${gallery}/pics`, back).catch(e => toast(errorText(e))) }),
    e => { toast(errorText(e)); void galleries.load() })
}
