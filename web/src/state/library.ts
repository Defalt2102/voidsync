/** What you follow and what you saved. Changes show at once and reach your other tabs live. */
import { create } from 'zustand'
import type { Art, Folder, Folders, Follow, FollowSource } from '../../../shared/types.ts'
import { complete } from '../lib/details.ts'
import { api, errorText, get } from '../lib/api.ts'
import { onLive, onReconnect } from '../lib/live.ts'
import { useSession } from './session.ts'
import { toast } from './ui.ts'

interface Library { follows: Follow[]; saves: Art[]; saved: Set<string>; folders: Folder[]; places: Folders['places']; loaded: boolean }
const blank: Library = { follows: [], saves: [], saved: new Set(), folders: [], places: {}, loaded: false }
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
  if (!art) setPlace(key, null)
}

function setPlace(key: string, folder: number | null) {
  useLibrary.setState(s => {
    const { [key]: _, ...places } = s.places
    return { places: folder ? { ...places, [key]: folder } : places }
  })
}
function setFolders(folders: Folder[]) {
  const ids = new Set(folders.map(f => f.id))
  useLibrary.setState(s => ({ folders, places: Object.fromEntries(Object.entries(s.places).filter(([, id]) => ids.has(id))) }))
}

export async function loadLibrary() {
  const [follows, saves, { folders, places }] = await Promise.all([get<Follow[]>('/follows'), get<Art[]>('/saves'), get<Folders>('/folders')])
  setSaves(saves)
  useLibrary.setState({ follows, folders, places, loaded: true })
}
export async function toggleFollow(f: Follow) {
  const on = !useLibrary.getState().follows.some(x => same(x, f))
  setFollow(f, on)
  try { await api(on ? 'PUT' : 'DELETE', '/follows', on ? f : { source: f.source, value: f.value }) } catch (e) { setFollow(f, !on); toast(errorText(e)) }
}
export async function toggleSave(art: Art) {
  const on = !useLibrary.getState().saved.has(art.key)
  if (on) art = await complete(art)
  setSave(art.key, on ? art : null)
  try { await (on ? api('PUT', '/saves', art) : api('DELETE', `/saves/${encodeURIComponent(art.key)}`)) } catch (e) { setSave(art.key, on ? null : art); toast(errorText(e)) }
}
/** Moves artworks into a folder, or out of any with null. What isn't in the collection yet is saved first. */
export async function putInFolder(art: Art, folder: number | null) {
  art = await complete(art)
  const { saved, places } = useLibrary.getState(), before = places[art.key] ?? null, fresh = !saved.has(art.key)
  if (!fresh && before === folder) return
  setSave(art.key, art); setPlace(art.key, folder)
  try {
    if (fresh) await api('PUT', '/saves', art)
    if (folder || !fresh) await api('PUT', `/saves/${encodeURIComponent(art.key)}/folder`, { folder })
  } catch (e) { toast(errorText(e)); await loadLibrary().catch(() => {}) }
}
export const newFolder = (name: string) => api<Folder>('POST', '/folders', { name })
/** A name nobody has to think about. */
export const freeName = () => { const has = new Set(useLibrary.getState().folders.map(f => f.name)); let n = 1; while (has.has(n > 1 ? `New folder ${n}` : 'New folder')) n++; return n > 1 ? `New folder ${n}` : 'New folder' }
export const useFollowing = (source: FollowSource, value: string) => useLibrary(s => s.follows.some(f => f.source === source && f.value === value))
/** Joined, so the result is stable between renders. */
export const useFollowValues = (source: FollowSource) => useLibrary(s => s.follows.filter(f => f.source === source).map(f => f.value).join(','))

onLive(e => {
  if (e.t === 'follow') setFollow(e.follow, e.on)
  if (e.t === 'save') setSave(e.key, e.art)
  if (e.t === 'folders') setFolders(e.folders)
  if (e.t === 'place') setPlace(e.key, e.folder)
})
onReconnect(() => void loadLibrary().catch(() => {}))
useSession.subscribe((s, p) => { if (!s.me && p.me) useLibrary.setState(blank) })
