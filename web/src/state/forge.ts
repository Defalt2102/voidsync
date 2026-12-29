/** Stable Diffusion blocks, as everyone on the board sees them. The server does the work, see server/forge.ts. */
import { useEffect } from 'react'
import { create } from 'zustand'
import type { Forge, ForgeSet, ForgeStock } from '../../../shared/types.ts'
import { api, errorText, get } from '../lib/api.ts'
import { onLive, onReconnect } from '../lib/live.ts'
import { toast } from './ui.ts'
import { useSession } from './session.ts'

/** `draft` is what was changed here and isn't saved yet. It wins over what comes in. */
interface Known extends Forge { draft: Partial<ForgeSet> }
export const useForges = create<{ all: Record<string, Known>; stock: ForgeStock | null; trouble: string | null }>(() => ({ all: {}, stock: null, trouble: null }))
const keyOf = (desk: number | null, block: string) => `${desk ?? 0}/${block}`
export const forgeAt = (desk: number | null, block: string) => `/forge/${desk ?? 0}/${encodeURIComponent(block)}`
const change = (key: string, now: Partial<Known>) => useForges.setState(s => (s.all[key] ? { all: { ...s.all, [key]: { ...s.all[key], ...now } } } : s))

const open = new Map<string, { desk: number | null; block: string; n: number }>()
async function load(key: string, tries = 6) {
  const it = open.get(key)
  if (!it) return
  try { const f = await get<Forge>(forgeAt(it.desk, it.block)); useForges.setState(s => ({ all: { ...s.all, [key]: { ...f, draft: s.all[key]?.draft ?? {} } } })) }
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
export function setForge(desk: number | null, block: string, now: Partial<ForgeSet>) {
  const key = keyOf(desk, block), had = useForges.getState().all[key]
  if (!had) return
  change(key, { draft: { ...had.draft, ...now } })
  clearTimeout(timers.get(key))
  timers.set(key, window.setTimeout(() => void saveForge(desk, block), 300))
}
/** True once everything that was changed is on the server. */
export async function saveForge(desk: number | null, block: string): Promise<boolean> {
  const key = keyOf(desk, block), sent = useForges.getState().all[key]?.draft
  clearTimeout(timers.get(key))
  if (!sent || !Object.keys(sent).length) return true
  let set: ForgeSet | undefined
  try { set = await api<ForgeSet>('PATCH', forgeAt(desk, block), { set: sent }) } catch (e) { toast(errorText(e)); if (((e as { status?: number }).status ?? 0) < 400) return false }
  // What was changed again in the meantime stays.
  const now = useForges.getState().all[key]
  if (now) change(key, { ...(set && { set }), draft: Object.fromEntries(Object.entries(now.draft).filter(([k, v]) => v !== sent[k as keyof ForgeSet])) })
  return !!set
}
