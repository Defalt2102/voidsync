/** Shared folders: who's in them, and their artworks once someone opens one. */
import { fromSite } from '../lib/star.ts'
import { renew } from '../lib/renew.ts'
import { create } from 'zustand'
import type { Album, AlbumArt, Art } from '../../../shared/types.ts'
import { api, errorText, get } from '../lib/api.ts'
import { onLive, onReconnect } from '../lib/live.ts'
import { onlySfw, rated } from './library.ts'
import { addBlock, flyTo, seek, updateConfig } from './board.ts'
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
  const strict = useAlbums.getState().albums[id]?.sfw
  try {
    let ready = await shareable(art)
    if (strict) { const [fine] = await onlySfw([ready], useAlbums.getState().albums[id].name); if (!fine) return; ready = fine }
    put(id, ready.key, { art: ready, by: useSession.getState().me!.id }); await api('PUT', `/albums/${id}/arts`, ready)
  } catch (e) { toast(errorText(e)); if (useAlbums.getState().arts[id]) void openArts(id) }
}
/** Several at once, in small loads. */
export async function addAllToAlbum(id: number, arts: Art[]) {
  const sfw = useAlbums.getState().albums[id]?.sfw, all = arts.length
  if (!(arts = arts.filter(fromSite)).length) return toast('Shared folders only take artworks from Danbooru, Gelbooru, Pixiv and Pinterest.')
  if (arts.length < all) toast(`Shared folders only take artworks from Danbooru, Gelbooru, Pixiv and Pinterest, so ${all - arts.length} of these ${all} stayed out.`)
  if (arts.length === 1 && !sfw) return addToAlbum(id, arts[0])
  const by = useSession.getState().me!.id, name = useAlbums.getState().albums[id]?.name ?? ''
  let refused = 0
  try {
    if (sfw && !(arts = await onlySfw(arts, name)).length) return
    // From the end, so that they keep their order: the newest is shown first.
    for (let end = arts.length; end > 0; end -= 40) {
      const ready = (await Promise.all(arts.slice(Math.max(0, end - 40), end).map(shareable))).reverse()
      for (const art of ready) put(id, art.key, { art, by })
      refused += (await api<{ refused: number }>('PUT', `/albums/${id}/arts/many`, { arts: ready })).refused
    }
    toast(arts.length === 1 && !refused ? `Added to “${name}”.` : refused ? `${arts.length - refused} of ${arts.length} artworks added to “${name}”. The others can’t be shared.` : `${arts.length} artworks added to “${name}”.`)
  } catch (e) { toast(errorText(e)); refused = 1 }
  if (refused && useAlbums.getState().arts[id]) void openArts(id)
}
export async function takeFromAlbum(id: number, key: string) {
  put(id, key, null)
  try { await api('DELETE', `/albums/${id}/arts/${encodeURIComponent(key)}`) } catch (e) { toast(errorText(e)); void openArts(id) }
}
/** Makes a shared folder take SFW artworks only, or anything again. Only its owner can. The rest leaves the folder, for everyone. */
export async function setAlbumSfw(id: number, sfw: boolean) {
  const name = useAlbums.getState().albums[id]?.name
  try {
    const inside = sfw ? (await get<AlbumArt[]>(`/albums/${id}/arts`)).map(x => x.art) : [], open = new Set(inside.filter(a => a.explicit === undefined).map(a => a.key))
    // Those whose rating wasn't known, and is now.
    if (open.size) for (const a of await rated(inside)) if (open.has(a.key) && a.explicit === false) await api('PUT', `/albums/${id}/arts`, a)
    const { out } = await api<{ out: string[] }>('PUT', `/albums/${id}/sfw`, { on: sfw })
    if (!sfw) return
    const gone = inside.filter(a => out.includes(a.key)), n = gone.length
    toast(`“${name}” only takes SFW artworks now.${n ? ` ${n} that ${n > 1 ? 'aren’t' : 'isn’t'}, or couldn’t be checked, ${n > 1 ? 'were' : 'was'} taken out.` : ''}`, n ? { label: 'Undo', run: async () => { await setAlbumSfw(id, false); await addAllToAlbum(id, gone) } } : undefined)
  } catch (e) { toast(errorText(e)) }
}
export const deleteAlbum = (id: number) => api('DELETE', `/albums/${id}`)
/** Shows a shared folder in the collection block, or adds one. */
export function openAlbum(id: number) {
  const folder = `a${id}`, b = seek(b => b.type === 'saved' && b.config.folder === folder) ?? seek(b => b.type === 'saved')
  if (!b) return void addBlock('saved', { folder })
  updateConfig(b.id, { folder })
  flyTo(b)
}

onLive(e => {
  if (e.t === 'social' && e.user) useAlbums.setState(s => ({ albums: renew(s.albums, e.user!) }))
  else if (e.t === 'social' && !e.only && useAlbums.getState().loaded) reload()
  if (e.t === 'album') keep(e.album)
  if (e.t === 'album-art') { put(e.album, e.key, e.item); useAlbums.setState(s => (s.albums[e.album] ? { albums: { ...s.albums, [e.album]: { ...s.albums[e.album], count: e.count } } } : s)) }
  if (e.t === 'album-out') useAlbums.setState(s => ({ ...(s.arts[e.album] && { arts: { ...s.arts, [e.album]: s.arts[e.album].filter(x => !e.keys.includes(x.art.key)) } }), ...(s.albums[e.album] && { albums: { ...s.albums, [e.album]: { ...s.albums[e.album], count: e.count } } }) }))
  if (e.t === 'album-gone') useAlbums.setState(s => { const { [e.id]: _, ...albums } = s.albums, { [e.id]: __, ...arts } = s.arts; return { albums, arts } })
})
onReconnect(() => { reload(); for (const id of Object.keys(useAlbums.getState().arts)) void openArts(+id) })
useSession.subscribe((s, p) => { if (!s.me && p.me) useAlbums.setState({ albums: {}, loaded: false, arts: {} }) })
