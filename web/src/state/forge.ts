/** Stable Diffusion blocks, as everyone on the board sees them. The server does the work, see server/forge.ts. */
import { useEffect } from 'react'
import { create } from 'zustand'
import type { Forge, ForgeEdit, ForgeSet, ForgeSource, ForgeStock } from '../../../shared/types.ts'
import { api, errorText, get } from '../lib/api.ts'
import { onLive, onReconnect } from '../lib/live.ts'
import { fetchSource, type Source } from '../lib/pictures.ts'
import { asPng, shrunk, upload } from '../lib/upload.ts'
import { toast } from './ui.ts'
import { useSession } from './session.ts'

/** `draft` is what was changed here and isn't saved yet. It wins over what comes in. */
interface Known extends Forge { draft: Partial<ForgeSet>; drafted: Partial<ForgeEdit> }
export const useForges = create<{ all: Record<string, Known>; stock: ForgeStock | null; trouble: string | null }>(() => ({ all: {}, stock: null, trouble: null }))
const keyOf = (desk: number | null, block: string) => `${desk ?? 0}/${block}`
export const forgeAt = (desk: number | null, block: string) => `/forge/${desk ?? 0}/${encodeURIComponent(block)}`
const change = (key: string, now: Partial<Known>) => useForges.setState(s => (s.all[key] ? { all: { ...s.all, [key]: { ...s.all[key], ...now } } } : s))

const open = new Map<string, { desk: number | null; block: string; n: number }>()
async function load(key: string, tries = 6) {
  const it = open.get(key)
  if (!it) return
  try { const f = await get<Forge>(forgeAt(it.desk, it.block)); useForges.setState(s => ({ all: { ...s.all, [key]: { ...f, draft: s.all[key]?.draft ?? {}, drafted: s.all[key]?.drafted ?? {} } } })) }
  // A block that was just placed takes a moment to be saved.
  catch (e) { if ((e as { status?: number }).status === 404 && tries) setTimeout(() => void load(key, tries - 1), 700) }
}
export function useForge(desk: number | null, block: string): Known | undefined {
  const key = keyOf(desk, block)
  useEffect(() => {
    const it = open.get(key) ?? { desk, block, n: 0 }
    it.n++; open.set(key, it)
    if (it.n === 1) void load(key)
    return () => { if (!--it.n) open.delete(key) }
  }, [key])
  return useForges(s => s.all[key])
}
onLive(e => { if (e.t === 'forge') change(keyOf(e.desk, e.block), e.now) })
onReconnect(() => { for (const key of open.keys()) void load(key) })
useSession.subscribe((s, p) => { if (s.me?.id !== p.me?.id) useForges.setState({ all: {}, stock: null, trouble: null }) })

let looked = 0
/** What Forge offers. Looked at again whenever someone is about to choose, so new models are just there. */
export async function lookForStock(desk: number | null, block: string, soon = false) {
  if (Date.now() - looked < (soon ? 20_000 : 60_000) && useForges.getState().stock) return
  looked = Date.now()
  try { useForges.setState({ stock: await get<ForgeStock>(`${forgeAt(desk, block)}/stock`), trouble: null }) }
  catch (e) { looked = 0; useForges.setState({ trouble: errorText(e) }) }
}

const timers = new Map<string, number>()
export const setForge = (desk: number | null, block: string, now: Partial<ForgeSet>) => put(desk, block, 'draft', now)
export const setEdit = (desk: number | null, block: string, now: Partial<ForgeEdit>) => put(desk, block, 'drafted', now)
function put(desk: number | null, block: string, which: 'draft' | 'drafted', now: object) {
  const key = keyOf(desk, block), had = useForges.getState().all[key]
  if (!had) return
  change(key, { [which]: { ...had[which], ...now } })
  clearTimeout(timers.get(key))
  timers.set(key, window.setTimeout(() => void saveForge(desk, block), 300))
}
/** True once everything that was changed is on the server. */
export async function saveForge(desk: number | null, block: string): Promise<boolean> {
  const key = keyOf(desk, block), { draft: set = {}, drafted: edit = {} } = useForges.getState().all[key] ?? {}, any = (o: object) => Object.keys(o).length > 0
  clearTimeout(timers.get(key))
  if (!any(set) && !any(edit)) return true
  let got: Pick<Forge, 'set' | 'edit'> | undefined
  try { got = await api('PATCH', forgeAt(desk, block), { ...(any(set) && { set }), ...(any(edit) && { edit }) }) } catch (e) { toast(errorText(e)); if (((e as { status?: number }).status ?? 0) < 400) return false }
  // What was changed again in the meantime stays.
  const now = useForges.getState().all[key], rest = <T extends object>(all: T, sent: T) => Object.fromEntries(Object.entries(all).filter(([k, v]) => v !== sent[k as keyof T])) as T
  if (now) change(key, { ...got, draft: rest(now.draft, set), drafted: rest(now.drafted, edit) })
  return !!got
}

export type Slot = 'source' | 'second' | 'third'
/** Puts a picture into the Image edit tab: one that was made here, or any other. */
export async function giveEdit(desk: number | null, block: string, slot: Slot, from: Source | { made: string } | null) {
  const at = `${forgeAt(desk, block)}/edit/${slot}`, key = keyOf(desk, block), pics = useForges.getState().all[key]?.pics ?? []
  if (!await saveForge(desk, block)) return
  const own = from && ('made' in from ? from.made : 'urls' in from ? pics.find(p => from.urls[0]?.endsWith(`/api/files/${p.id}`))?.id : undefined)
  if (!from) return change(key, { edit: await api<ForgeEdit>('DELETE', at) })
  if (own) return change(key, { edit: await api<ForgeEdit>('POST', `${at}/${own}`) })
  const got = await fetchSource(from as Source)
  if (!('blob' in got)) throw new Error('The website this is from doesn’t hand it out. Save it first, then drop the file.')
  URL.revokeObjectURL(got.preview)
  if (got.video) throw new Error('Only pictures can be edited.')
  let { blob, w, h } = await asPng(got, 40_000_000)
  if (Math.max(w, h) > 4096) { blob = await shrunk(blob, 4096, 'image/png', 1); const b = await createImageBitmap(blob); w = b.width; h = b.height; b.close() }
  change(key, { edit: await upload<ForgeEdit>('PUT', `${at}?w=${w}&h=${h}${'explicit' in from && from.explicit ? '&explicit=1' : ''}`, blob) })
}
/** What's painted over the source. Null takes it off. */
export async function paintEdit(desk: number | null, block: string, of: ForgeSource, mask: Blob | null) {
  const at = `${forgeAt(desk, block)}/edit/mask`
  change(keyOf(desk, block), { edit: mask ? await upload<ForgeEdit>('PUT', `${at}?w=${of.w}&h=${of.h}`, mask) : await api<ForgeEdit>('DELETE', at) })
}
