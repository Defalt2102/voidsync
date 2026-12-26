/** Artworks from the collection as something to draw from: all of it, one folder, or a shared one. */
import { useEffect, useMemo } from 'react'
import type { Art } from '../../../shared/types.ts'
import { fromSite } from '../lib/star.ts'
import { openArts, useAlbums } from '../state/albums.ts'
import { useLibrary } from '../state/library.ts'
import { useSession } from '../state/session.ts'

/** A folder's id, a shared one's with an a before it, or `all`. */
export type PoolFolder = number | string | undefined
export const albumIn = (f: unknown) => (typeof f === 'string' && /^a\d+$/.test(f) ? +f.slice(1) : 0)
/** Null while it loads. `sites` leaves out one's own pictures, for what others see too. Others' explicit artworks only come with explicit pictures turned on. */
export function usePool(folder: PoolFolder, on = true, sites = false): Art[] | null {
  const { saves, places, loaded } = useLibrary(), id = on ? albumIn(folder) : 0, arts = useAlbums(s => s.arts[id]), explicit = useSession(s => !!s.me?.explicit)
  useEffect(() => { if (id && !arts) void openArts(id) }, [id, !arts])
  return useMemo(() => {
    if (!on) return null
    if (id) return arts?.map(a => a.art).filter(a => explicit || !a.explicit) ?? null
    return loaded ? saves.filter(a => (typeof folder !== 'number' || places[a.key] === folder) && (!sites || fromSite(a))) : null
  }, [on, folder, id, arts, saves, places, loaded, explicit, sites])
}
export function FolderSelect({ value, onChange, label = 'Folder' }: { value: PoolFolder; onChange: (f: number | string) => void; label?: string }) {
  const folders = useLibrary(s => s.folders), albums = useAlbums(s => s.albums)
  return (
    <select aria-label={label} value={String(value ?? 'all')} onChange={e => onChange(/^\d+$/.test(e.target.value) ? +e.target.value : e.target.value)}>
      <option value="all">Everything I saved</option>{folders.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}{Object.values(albums).map(a => <option key={a.id} value={`a${a.id}`}>{a.name} (shared)</option>)}</select>)
}
