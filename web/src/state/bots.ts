/** Discord Bot Connection blocks of this admin: what each posts, and how it's going. The server does the posting. */
import { create } from 'zustand'
import type { FolderRef } from '../../../shared/bots.ts'
import type { Block, Bot } from '../../../shared/types.ts'
import { api, get } from '../lib/api.ts'
import { onLive, onReconnect } from '../lib/live.ts'
import { useAlbums } from './albums.ts'
import { useLibrary } from './library.ts'
import { useSession } from './session.ts'

/** `shared`: the server has a bot for emotes, which can post too. */
export const useBots = create<{ all: Record<string, Bot>; shared: boolean; loaded: boolean }>(() => ({ all: {}, shared: false, loaded: false }))
const keep = (bots: Bot[]) => useBots.setState({ all: Object.fromEntries(bots.map(b => [b.block, b])) })
let wanted = false
export async function loadBots() {
  wanted = true
  const { bots, shared } = await get<{ bots: Bot[]; shared: boolean }>('/admin/bots')
  keep(bots); useBots.setState({ shared, loaded: true })
}
onLive(e => { if (e.t === 'bots') keep(e.bots) })
onReconnect(() => { if (wanted) void loadBots().catch(() => {}) })
useSession.subscribe((s, p) => { if (!s.me && p.me) { wanted = false; useBots.setState({ all: {}, shared: false, loaded: false }) } })

const at = (block: string) => `/admin/bots/${encodeURIComponent(block)}`
export const setBot = (block: string, now: Partial<Pick<Bot, 'every' | 'order' | 'again' | 'running'> & { token: string; channel: string }>) => api('PUT', at(block), now)
export const postNow = (block: string) => api('POST', `${at(block)}/post`)
export const startOver = (block: string) => api('POST', `${at(block)}/reset`)

/** What a collection block shows right now. A folder that's gone counts as everything, as it does there. */
export function folderOf(b: Block): FolderRef {
  const f = b.config.folder, { folders } = useLibrary.getState()
  if (typeof f === 'number') return folders.some(x => x.id === f) ? f : 'all'
  if (f === 'none') return folders.length ? f : 'all'
  return typeof f === 'string' && /^a\d+$/.test(f) && useAlbums.getState().albums[+f.slice(1)] ? (f as FolderRef) : 'all'
}
