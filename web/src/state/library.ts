/** What you follow and what you saved. Changes show at once and reach your other tabs live. */
import { create } from 'zustand'
import type { Art, Follow, FollowSource } from '../../../shared/types.ts'
import { api, errorText, get } from '../lib/api.ts'
import { onLive, onReconnect } from '../lib/live.ts'
import { useSession } from './session.ts'
import { toast } from './ui.ts'

interface Library { follows: Follow[]; saves: Art[]; saved: Set<string>; loaded: boolean }
const blank: Library = { follows: [], saves: [], saved: new Set(), loaded: false }
export const useLibrary = create<Library>(() => blank)

const same = (a: { source: string; value: string }, b: { source: string; value: string }) => a.source === b.source && a.value === b.value
function setFollow(f: Follow, on: boolean) {
  useLibrary.setState(s => {
    const has = s.follows.some(x => same(x, f))
    if (has === on) return s
    return { follows: on ? [...s.follows, f] : s.follows.filter(x => !same(x, f)) }
  })
}
function setSaves(saves: Art[]) { useLibrary.setState({ saves, saved: new Set(saves.map(a => a.key)) }) }
function setSave(key: string, art: Art | null) {
  const { saves, saved } = useLibrary.getState()
  if (saved.has(key) === !!art) return
  setSaves(art ? [art, ...saves] : saves.filter(a => a.key !== key))
}

export async function loadLibrary() {
  const [follows, saves] = await Promise.all([get<Follow[]>('/follows'), get<Art[]>('/saves')])
  useLibrary.setState({ follows, loaded: true })
  setSaves(saves)
}
export async function toggleFollow(f: Follow) {
  const on = !useLibrary.getState().follows.some(x => same(x, f))
  setFollow(f, on)
  try { await api(on ? 'PUT' : 'DELETE', '/follows', on ? f : { source: f.source, value: f.value }) } catch (e) { setFollow(f, !on); toast(errorText(e)) }
}
export async function toggleSave(art: Art) {
  const on = !useLibrary.getState().saved.has(art.key)
  setSave(art.key, on ? art : null)
  try { await (on ? api('PUT', '/saves', art) : api('DELETE', `/saves/${encodeURIComponent(art.key)}`)) } catch (e) { setSave(art.key, on ? null : art); toast(errorText(e)) }
}
export const useFollowing = (source: FollowSource, value: string) => useLibrary(s => s.follows.some(f => f.source === source && f.value === value))
/** Joined, so the result is stable between renders. */
export const useFollowValues = (source: FollowSource) => useLibrary(s => s.follows.filter(f => f.source === source).map(f => f.value).join(','))

onLive(e => {
  if (e.t === 'follow') setFollow(e.follow, e.on)
  if (e.t === 'save') setSave(e.key, e.art)
})
onReconnect(() => void loadLibrary().catch(() => {}))
useSession.subscribe((s, p) => { if (!s.me && p.me) useLibrary.setState(blank) })
