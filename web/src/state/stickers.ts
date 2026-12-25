/** Sticker packs: one's own and those kept from others. Making stickers out of pictures. */
import { create } from 'zustand'
import type { StickerPack } from '../../../shared/types.ts'
import { api, errorText, get } from '../lib/api.ts'
import { onLive, onReconnect } from '../lib/live.ts'
import { moves, prepare, shrunk, upload } from '../lib/upload.ts'
import { useSession } from './session.ts'
import { toast } from './ui.ts'

export const useStickers = create<{ packs: StickerPack[]; loaded: boolean }>(() => ({ packs: [], loaded: false }))
let asked = false
export async function needStickers(again = false) {
  if (asked && !again) return
  asked = true
  try { useStickers.setState({ packs: await get<StickerPack[]>('/stickers'), loaded: true }) } catch (e) { asked = false; toast(errorText(e)) }
}
onReconnect(() => { if (asked) void needStickers(true) })
useSession.subscribe((s, p) => { if (s.me?.id !== p.me?.id) { asked = false; useStickers.setState({ packs: [], loaded: false }) } })
onLive(e => {
  if (e.t === 'sticker-pack-gone') return useStickers.setState(s => ({ packs: s.packs.filter(p => p.id !== e.id) }))
  if (e.t === 'sticker-pack') useStickers.setState(s => ({ packs: s.packs.some(p => p.id === e.pack.id) ? s.packs.map(p => (p.id === e.pack.id ? e.pack : p)) : [...s.packs, e.pack] }))
})

const SIDE = 360, MOST = 1024 * 1024
/** Cut down to the size of a sticker. What moves keeps moving, as long as it's small enough to send. */
async function make(file: File) {
  const got = await prepare(file)
  URL.revokeObjectURL(got.preview)
  if (got.video) throw new Error('A sticker has to be a picture, not a video.')
  const alive = got.blob.type === 'image/gif' || await moves(got.blob), s = Math.min(1, SIDE / Math.max(got.w, got.h)), blob = alive ? got.blob : await shrunk(got.blob, SIDE)
  if (blob.size > MOST) throw new Error(alive ? `“${file.name}” is too big. Stickers that move can have up to 1 MB.` : `“${file.name}” is too big for a sticker.`)
  return { blob, w: Math.max(1, Math.round(got.w * s)), h: Math.max(1, Math.round(got.h * s)) }
}
export async function addStickers(pack: number, files: File[]) {
  const failed: string[] = []
  for (const f of files.slice(0, 60)) try {
    const { blob, w, h } = await make(f), name = f.name.replace(/\.\w+$/, '').slice(0, 60)
    await upload('POST', `/stickers/packs/${pack}/files?${new URLSearchParams({ w: String(w), h: String(h), name })}`, blob)
  } catch (e) { failed.push(errorText(e)) }
  if (failed.length) toast(failed.length === 1 ? failed[0] : `${failed.length} of ${files.length} didn’t work. ${failed[0]}`)
  return files.length - failed.length
}
export const newPack = async (name: string) => (await api<{ id: number }>('POST', '/stickers/packs', { name })).id
export const packOf = (sticker: string) => get<StickerPack>(`/stickers/of/${sticker}`)
export const keepPack = (sticker: string) => api('PUT', `/stickers/of/${sticker}`)
export const dropPack = (id: number) => api('DELETE', `/stickers/packs/${id}/keep`)
