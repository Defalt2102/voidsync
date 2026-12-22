/** Shared folders: who's in them, and their artworks once someone opens one. */
import { create } from 'zustand'
import type { Album, AlbumArt, Art } from '../../../shared/types.ts'
import { api, errorText, get } from '../lib/api.ts'
import { onLive, onReconnect } from '../lib/live.ts'
import { addBlock, flyTo, updateConfig, useBoard } from './board.ts'
import { useSession } from './session.ts'
import { shareable } from './social.ts'
import { toast } from './ui.ts'

export const useAlbums = create<{ albums: Record<number, Album>; loaded: boolean; arts: Record<number, AlbumArt[]> }>(() => ({ albums: {}, loaded: false, arts: {} }))
const keep = (a: Album) => useAlbums.setState(s => ({ albums: { ...s.albums, [a.id]: a } }))
export async function createAlbum(name: string) { const a = await api<Album>('POST', '/albums', { name }); keep(a); return a.id }
export async function joinAlbum(code: string) { const a = await api<Album>('POST', '/albums/join', { code }); keep(a); return a.id }

export async function loadAlbums() {
  const all = await get<Album[]>('/albums')
  useAlbums.setState({ albums: Object.fromEntries(all.map(a => [a.id, a])), loaded: true })
}
const reload = () => void loadAlbums().catch(() => {})
export async function openArts(id: number) {
  try { const arts = await get<AlbumArt[]>(`/albums/${id}/arts`); useAlbums.setState(s => ({ arts: { ...s.arts, [id]: arts } })) } catch (e) { toast(errorText(e)) }
}
function put(id: number, key: string, item: AlbumArt | null) {
  useAlbums.setState(s => {
    const now = s.arts[id]
    if (!now) return s
    const rest = now.filter(x => x.art.key !== key)
    return { arts: { ...s.arts, [id]: item ? (rest.length < now.length ? now : [item, ...now]) : rest } }
  })
}
export async function addToAlbum(id: number, art: Art) {
  try { const ready = await shareable(art); put(id, ready.key, { art: ready, by: useSession.getState().me!.id }); await api('PUT', `/albums/${id}/arts`, ready) } catch (e) { toast(errorText(e)); if (useAlbums.getState().arts[id]) void openArts(id) }
}
export async function takeFromAlbum(id: number, key: string) {
  put(id, key, null)
  try { await api('DELETE', `/albums/${id}/arts/${encodeURIComponent(key)}`) } catch (e) { toast(errorText(e)); void openArts(id) }
}
/** Shows a shared folder in the collection block, or adds one. */
export function openAlbum(id: number) {
  const all = Object.values(useBoard.getState().blocks).filter(b => b.type === 'saved'), folder = `a${id}`, b = all.find(b => b.config.folder === folder) ?? all[0]
  if (!b) return void addBlock('saved', { folder })
  updateConfig(b.id, { folder })
  flyTo(b)
}

onLive(e => {
  if (e.t === 'social' && useAlbums.getState().loaded) reload()
  if (e.t === 'album') keep(e.album)
  if (e.t === 'album-art') { put(e.album, e.key, e.item); useAlbums.setState(s => (s.albums[e.album] ? { albums: { ...s.albums, [e.album]: { ...s.albums[e.album], count: e.count } } } : s)) }
  if (e.t === 'album-gone') useAlbums.setState(s => { const { [e.id]: _, ...albums } = s.albums, { [e.id]: __, ...arts } = s.arts; return { albums, arts } })
})
onReconnect(() => { reload(); for (const id of Object.keys(useAlbums.getState().arts)) void openArts(+id) })
useSession.subscribe((s, p) => { if (!s.me && p.me) useAlbums.setState({ albums: {}, loaded: false, arts: {} }) })
