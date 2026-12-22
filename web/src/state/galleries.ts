/** Galleries: which one a block has, and adding, arranging and removing pictures. Shown at once, then sent. */
import { create } from 'zustand'
import type { Gallery, Pic } from '../../../shared/types.ts'
import { api, errorText } from '../lib/api.ts'
import { fetchSource, type Source } from '../lib/pictures.ts'
import { smallCopy, upload } from '../lib/upload.ts'
import { store } from './joints.ts'
import { useSession } from './session.ts'
import { toast } from './ui.ts'

const order = (a: Pic, b: Pic) => a.pos - b.pos || (a.id < b.id ? -1 : 1)
const withPic = (g: Gallery, id: string, pic: Pic | null): Gallery => ({ ...g, pics: pic ? [...g.pics.filter(p => p.id !== id), pic].sort(order) : g.pics.filter(p => p.id !== id) })
export const galleries = store<Gallery>('gallerys', 'gallery', (e): Gallery | number | null | undefined => {
  if (e.t === 'gallery') return e.gallery
  if (e.t === 'gallery-gone') return e.id
  if (e.t !== 'gallery-pic') return undefined
  const g = here(e.gallery)
  return g ? withPic(g, e.id, e.pic) : null
})
function here(id: number): Gallery | undefined { return galleries.use.getState().all[id] }
const put = (gallery: number, id: string, pic: Pic | null) => galleries.use.setState(s => (s.all[gallery] ? { all: { ...s.all, [gallery]: withPic(s.all[gallery], id, pic) } } : s))
/** Each block has its own, for the board it's on. See server/galleries.ts. */
export const galleryOf = (all: Record<number, Gallery>, block: string, desk: number | null) => Object.values(all).find(g => g.block === block && g.desk === desk)
/** Makes the one for a block, or brings along what it had elsewhere. */
export async function bindGallery(block: string, desk: number | null, from: number | null = null) {
  const g = await api<Gallery>('POST', '/gallerys', { block, desk, from })
  galleries.use.setState(s => ({ all: { ...s.all, [g.id]: g } }))
  return g.id
}
const find = (gallery: number, id: string) => galleries.use.getState().all[gallery]?.pics.find(p => p.id === id)

/** On their way up. Only this page sees them. */
export interface Coming { id: string; pos: number; preview: string; w: number; h: number; part: number }
export const useComing = create<Record<number, Coming[]>>(() => ({}))
const coming = (g: number, change: (all: Coming[]) => Coming[]) => useComing.setState(s => ({ [g]: change(s[g] ?? []) }))

const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('')
let free = 3
const line: (() => void)[] = []
/** A few at a time, so a whole folder doesn't choke the browser. */
async function inTurn(job: () => Promise<void>) {
  if (free) free--; else await new Promise<void>(r => line.push(r))
  try { await job() } finally { const next = line.shift(); if (next) next(); else free++ }
}
/** Puts pictures at the end, or before the one with this id. */
export async function addPictures(gallery: number, sources: Source[], before?: string) {
  if (!sources.length) return toast('There’s no picture in what you dropped.')
  if (sources.length > 100) toast('That’s a lot of pictures. The first 100 are added.')
  const list = sources.slice(0, 100), pics = galleries.use.getState().all[gallery]?.pics ?? [], at = before ? pics.findIndex(p => p.id === before) : -1
  const last = Math.max(0, ...pics.map(p => p.pos), ...(useComing.getState()[gallery] ?? []).map(c => c.pos))
  const from = at < 0 ? last : pics[at - 1]?.pos ?? pics[at].pos - 1, step = at < 0 ? 1 : (pics[at].pos - from) / (list.length + 1)
  const waiting = list.map((source, i) => ({ source, id: newId(), pos: from + step * (i + 1) })), max = useSession.getState().features.maxUpload, failed: string[] = []
  coming(gallery, all => [...all, ...waiting.map(w => ({ id: w.id, pos: w.pos, preview: '', w: 1, h: 1, part: 0 }))])
  await Promise.all(waiting.map(({ source, id, pos }) => inTurn(async () => {
    let preview = ''
    try {
      const got = await fetchSource(source), meta = 'file' in source ? {} : { title: source.title, link: source.link, art: source.art }
      let src: string, thumb: string | undefined
      if ('src' in got) src = got.src
      else {
        preview = got.preview
        if (got.video) throw new Error('Galleries hold pictures. Videos can go into a chat.')
        if (got.blob.size > max) throw new Error(`One picture is too big. The limit is ${Math.floor(max / 1048576)} MB.`)
        coming(gallery, all => all.map(c => (c.id === id ? { ...c, preview, w: got.w, h: got.h } : c)))
        const send = (b: Blob, w: number, h: number, part?: (n: number) => void) => upload<{ id: string }>('POST', `/gallerys/${gallery}/files?w=${w}&h=${h}`, b, part).then(f => `/api/files/${f.id}`)
        src = await send(got.blob, got.w, got.h, part => coming(gallery, all => all.map(c => (c.id === id ? { ...c, part } : c))))
        const small = await smallCopy(got)
        if (small) thumb = await send(small.blob, small.w, small.h)
      }
      put(gallery, id, await api<Pic>('POST', `/gallerys/${gallery}/pics`, { id, pos, src, thumb, w: got.w, h: got.h, explicit: source.explicit || undefined, ...meta }))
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
