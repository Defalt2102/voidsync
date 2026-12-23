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
  if (!art) setPlaces([key], null)
}

function setPlaces(keys: string[], folder: number | null) {
  useLibrary.setState(s => {
    const places = { ...s.places }
    for (const key of keys) if (folder) places[key] = folder; else delete places[key]
    return { places }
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
export async function putInFolder(given: Art | Art[], folder: number | null, undo = true) {
  const list = await Promise.all([given].flat().map(complete)), { saves, saved, places, folders } = useLibrary.getState(), at = (a: Art) => places[a.key] ?? null
  const fresh = list.filter(a => !saved.has(a.key)), old = list.filter(a => saved.has(a.key) && at(a) !== folder), keys = [...(folder ? fresh : []), ...old].map(a => a.key)
  if (!fresh.length && !old.length) return
  if (fresh.length) setSaves([...fresh, ...saves])
  setPlaces(keys, folder)
  try {
    // The one shown first is saved last, as the newest.
    for (const a of [...fresh].reverse()) await api('PUT', '/saves', a)
    for (let i = 0; i < keys.length; i += 1000) await api('PUT', '/places', { keys: keys.slice(i, i + 1000), folder })
  } catch (e) { toast(errorText(e)); return void await loadLibrary().catch(() => {}) }
  if (!undo || !old.length) return
  const name = folders.find(f => f.id === folder)?.name, n = keys.length
  toast(folder ? `${n > 1 ? `${n} artworks put` : 'Put'} in “${name ?? 'the new folder'}”.` : `${n > 1 ? `${n} artworks taken` : 'Taken'} out of the folder.`,
    { label: 'Undo', run: async () => { for (const back of new Set(old.map(at))) await putInFolder(old.filter(a => at(a) === back && useLibrary.getState().saved.has(a.key)), back, false) } })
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
  if (e.t === 'place') setPlaces([e.key], e.folder)
  if (e.t === 'places') setPlaces(e.keys, e.folder)
})
onReconnect(() => void loadLibrary().catch(() => {}))
useSession.subscribe((s, p) => { if (!s.me && p.me) useLibrary.setState(blank) })
