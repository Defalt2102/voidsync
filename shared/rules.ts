/** Which artworks a folder's rules mean. The server files new stars by this, and the search matches the same way. */
import type { Art, Folder, FolderRule } from './types.ts'

export const flat = (s: string) => s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/_/g, ' ')
export const has = (a: Pick<Art, 'artist' | 'tags'>, r: FolderRule) => (r.kind === 'artist' ? flat(a.artist) === flat(r.value) : a.tags.some(t => flat(t) === flat(r.value)))
/** Whether it goes into this folder by itself. */
export const takes = (f: Folder, a: Pick<Art, 'artist' | 'tags' | 'explicit'>) => !!f.auto?.some(r => has(a, r)) && (!f.sfw || a.explicit === false)
