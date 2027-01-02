/** What you follow and what you saved. Changes show at once and reach your other tabs live. */
import { create } from 'zustand'
import type { Art, Folder, FolderRule, Folders, Follow, FollowSource } from '../../../shared/types.ts'
import { complete, isExplicit } from '../lib/details.ts'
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
  // The server made a copy, which stays even if the gallery's picture goes.
  if (art?.source === 'own' && saved.has(key)) return useLibrary.setState({ saves: saves.map(a => (a.key === key ? art : a)) })
  // One saved long ago, whose rating is known now.
  if (art && art.explicit !== undefined && saves.some(a => a.key === key && a.explicit === undefined)) return useLibrary.setState({ saves: saves.map(a => (a.key === key ? { ...a, explicit: art.explicit } : a)) })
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
/** How many ratings are looked up in one go. Each is a request to the site. */
const MOST = 60
/** Finds out what's missing about ratings, and keeps it for artworks that are in the collection. */
export async function rated(list: Art[]): Promise<Art[]> {
  const out = [...list], open = list.flatMap((a, i) => (a.explicit === undefined ? [i] : [])).slice(0, MOST)
  await Promise.all(Array.from({ length: 4 }, async () => { for (let i = open.shift(); i !== undefined; i = open.shift()) out[i] = { ...out[i], explicit: await isExplicit(out[i]) } }))
  const before = new Map(useLibrary.getState().saves.map(a => [a.key, a]))
  for (const a of out) if (a.explicit !== undefined && before.has(a.key) && before.get(a.key)!.explicit === undefined) { setSave(a.key, a); await api('PUT', '/saves', a) }
  return out
}
/** Those that are surely SFW. */
export const onlyRated = async (list: Art[]) => (await rated(list)).filter(a => a.explicit === false)
/** What may go into a folder for SFW only. Says what's left out, and why. */
export async function onlySfw(list: Art[], name: string): Promise<Art[]> {
  const all = await rated(list), fine = all.filter(a => a.explicit === false), bad = all.filter(a => a.explicit).length, unknown = all.length - fine.length - bad
  if (bad || unknown) toast(`“${name}” only takes SFW artworks. ${[bad && `${bad === 1 ? 'One is' : `${bad} are`} questionable or explicit`, unknown && `${unknown === 1 ? 'one' : unknown} couldn’t be checked`].filter(Boolean).join(', and ')}, so ${bad + unknown === 1 ? 'it was' : 'they were'} left out.`.replace('. one', '. One'))
  return fine
}
/** Makes a folder take SFW artworks only, or anything again. What's in it and isn't SFW goes back among the unsorted. */
export async function setSfw(folder: Folder, sfw: boolean) {
  try {
    const { saves, places } = useLibrary.getState(), inside = saves.filter(a => places[a.key] === folder.id)
    if (sfw) await rated(inside)
    const { out } = await api<{ out: string[] }>('PATCH', `/folders/${folder.id}`, { sfw })
    if (!sfw) return
    const gone = inside.filter(a => out.includes(a.key)), n = gone.length
    toast(`“${folder.name}” only takes SFW artworks now.${n ? ` ${n} that ${n > 1 ? 'aren’t' : 'isn’t'}, or couldn’t be checked, went to Unsorted.` : ''}`, n ? { label: 'Undo', run: async () => { await setSfw(folder, false); await putInFolder(gone, folder.id, false) } } : undefined)
  } catch (e) { toast(errorText(e)) }
}
/** Sets what a folder fills itself with. What fits among the unsorted moves in at once. */
export async function setAuto(folder: Folder, auto: FolderRule[]) {
  try {
    const { moved } = await api<{ moved: string[] }>('PATCH', `/folders/${folder.id}`, { auto })
    const n = moved.length
    if (n) toast(`${n > 1 ? `${n} artworks` : 'One artwork'} moved into “${folder.name}”.`, { label: 'Undo', run: () => putInFolder(useLibrary.getState().saves.filter(a => moved.includes(a.key)), null, false) })
  } catch (e) { toast(errorText(e)) }
}
/** Moves artworks into a folder, or out of any with null. What isn't in the collection yet is saved first. */
export async function putInFolder(given: Art | Art[], folder: number | null, undo = true) {
  let list = await Promise.all([given].flat().map(complete))
  const strict = folder ? useLibrary.getState().folders.find(f => f.id === folder && f.sfw) : undefined
  if (strict) try { list = await onlySfw(list, strict.name) } catch (e) { return toast(errorText(e)) }
  const { saves, saved, places, folders } = useLibrary.getState(), at = (a: Art) => places[a.key] ?? null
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
/** Takes several out of the collection. Undo puts them back where they were. */
export async function removeSaves(keys: string[], said: (n: number) => string) {
  const before = new Map(useLibrary.getState().saves.map(a => [a.key, a])), arts = keys.filter(k => before.has(k))
  if (!arts.length) return
  const off = new Set(arts)
  setSaves(useLibrary.getState().saves.filter(a => !off.has(a.key))); setPlaces(arts, null)
  try {
    const gone = await api<{ key: string; created: number; folder: number | null }[]>('POST', '/saves/remove', { keys: arts })
    toast(said(gone.length), { label: 'Undo', run: () => void (async () => { for (let i = 0; i < gone.length; i += 100) await api('POST', '/saves/restore', gone.slice(i, i + 100).map(({ key, ...g }) => ({ art: before.get(key), ...g }))) })().then(loadLibrary).catch(e => toast(errorText(e))) })
  } catch (e) { toast(errorText(e)); void loadLibrary().catch(() => {}) }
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
