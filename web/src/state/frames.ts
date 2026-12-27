/** Frames: one picture or video each. Dropped on the canvas it becomes a new one. What's in it is kept like a gallery of one, see galleries.ts. */
import { create } from 'zustand'
import type { Pic } from '../../../shared/types.ts'
import { api, errorText } from '../lib/api.ts'
import { last } from '../lib/save.ts'
import { fetchSource, type Source } from '../lib/pictures.ts'
import { addBlock, everything, GRID, removeAll, roomFor, snap, updateBlock, useBoard, type Rect } from './board.ts'
import { deskId } from './desks.ts'
import { bindGallery, galleries, keepPic, newPicId, sendUp } from './galleries.ts'
import { useSession } from './session.ts'
import { toast } from './ui.ts'

type Got = Awaited<ReturnType<typeof fetchSource>>
const MIN_W = 120, MIN_H = 96, LONG = 480, SIDE = 240, MAX = 10
/** A frame this wide, as tall as what's in it asks for. */
export const inShape = (w: number, ratio: number) => { const wide = Math.max(MIN_W, w); return { w: wide, h: Math.max(MIN_H, Math.round(wide / ratio)) } }
/** Pulled at some edges, in the shape of what's in it. */
export const pulled = (w: number, h: number, edges: { x: number; y: number }, ratio: number, round = false) => {
  const wide = edges.x && edges.y ? Math.max(w, h * ratio) : edges.x ? w : h * ratio
  return inShape(round ? snap(wide) : wide, ratio)
}
const sizeFor = (w: number, h: number) => inShape(snap(w * Math.min(1, LONG / Math.max(w, h))), w / h)

/** On their way up, by block. Only this page sees them. */
export const useFilling = create<Record<string, { preview: string; video: boolean; part: number } | undefined>>(() => ({}))
/** Still being fetched, so there's no block yet. */
export const useAwaited = create<{ list: (Rect & { key: number })[] }>(() => ({ list: [] }))
let keys = 0

async function take(source: Source): Promise<Got> {
  const got = await fetchSource(source), max = useSession.getState().features.maxUpload
  if ('blob' in got && got.blob.size > max) { URL.revokeObjectURL(got.preview); throw new Error(`That file is too big. The limit is ${Math.floor(max / 1048576)} MB.`) }
  return got
}
/** Puts something into a frame. What was in it goes. */
export async function fill(block: string, source: Source, got?: Got) {
  try {
    got ??= await take(source)
    const b = everything()[block]
    if (!b) return
    const old = b.config.id ? galleries.use.getState().all[b.config.id]?.pics ?? [] : [], video = 'video' in got && got.video, ratio = got.w / got.h
    if ('blob' in got) useFilling.setState({ [block]: { preview: got.preview, video, part: 0 } })
    const id = await bindGallery(block, deskId(b.board), Number(b.config.id) || null, true)
    const sent = 'src' in got ? { src: got.src } : await sendUp(id, got, part => useFilling.setState(s => (s[block] ? { [block]: { ...s[block], part } } : s)), 'file' in source ? source.file.name : source.art || !source.urls[0]?.startsWith('https:') ? undefined : last(source.urls[0]))
    const meta = 'file' in source ? { title: source.file.name.slice(0, 300) } : { title: source.title, link: source.link, art: source.art }
    keepPic(id, await api<Pic>('POST', `/gallerys/${id}/pics`, { id: newPicId(), pos: Math.max(0, ...old.map(p => p.pos)) + 1, ...sent, w: got.w, h: got.h, explicit: source.explicit || undefined, ...meta }))
    const now = everything()[block]
    if (now) updateBlock(block, { ...(now.config.ratio !== ratio && inShape(now.w, ratio)), config: { ...now.config, id, ratio } })
    await Promise.all(old.map(p => api('DELETE', `/gallerys/${id}/pics/${p.id}`)))
    return true
  } catch (e) { toast(errorText(e)); return false } finally {
    useFilling.setState({ [block]: undefined })
    if (got && 'blob' in got && got.preview) { const { preview } = got; setTimeout(() => URL.revokeObjectURL(preview), 1000) }
  }
}

/** One frame for each, side by side. `at` is the middle of the first, in canvas coordinates. */
export async function dropFrames(sources: Source[], at: { x: number; y: number }) {
  if (!sources.length) return toast('There’s no picture in what you dropped.')
  if (sources.length > MAX) toast(`The first ${MAX} are added. For many pictures, there’s the gallery.`)
  const list = sources.slice(0, MAX), { board } = useBoard.getState()
  if (!roomFor(list.length)) return
  const waiting = list.map((_, i) => ({ key: ++keys, x: at.x - SIDE / 2 + i * (SIDE + GRID), y: at.y - SIDE / 2, w: SIDE, h: SIDE }))
  useAwaited.setState(s => ({ list: [...s.list, ...waiting] }))
  // Where each one goes depends on how wide those before it are.
  const got = await Promise.all(list.map(source => take(source).catch(e => { toast(errorText(e)); return null })))
  useAwaited.setState(s => ({ list: s.list.filter(a => !waiting.includes(a as never)) }))
  // On another board by now, they wouldn't land where they were dropped.
  if (useBoard.getState().board !== board) return
  let left: number | null = null
  const made = list.flatMap((source, i) => {
    const it = got[i]
    if (!it) return []
    const size = sizeFor(it.w, it.h), x = left === null ? at.x : left + size.w / 2, block = addBlock('frame', { ratio: it.w / it.h }, { x, y: at.y }, size)
    left = snap(x - size.w / 2) + size.w + GRID
    return block ? [{ source, it, block }] : []
  })
  await Promise.all(made.map(async ({ source, it, block }) => {
    // An empty one isn't what they wanted.
    if (await fill(block, source, it)) return
    const b = useBoard.getState().blocks[block]
    if (b && !b.config.id) removeAll([b])
  }))
}
