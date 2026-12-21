/** Favourite GIFs, the same in every tab. */
import { create } from 'zustand'
import type { Gif } from '../../../shared/types.ts'
import { api, errorText, get } from '../lib/api.ts'
import { onLive, onReconnect } from '../lib/live.ts'
import { useSession } from './session.ts'
import { toast } from './ui.ts'

export const useGifs = create<{ favorites: Gif[]; loaded: boolean }>(() => ({ favorites: [], loaded: false }))
function set(id: string, gif: Gif | null) {
  useGifs.setState(s => (s.favorites.some(g => g.id === id) === !!gif ? s : { favorites: gif ? [gif, ...s.favorites] : s.favorites.filter(g => g.id !== id) }))
}
export async function loadGifs() { useGifs.setState({ favorites: await get<Gif[]>('/gifs'), loaded: true }) }
export async function toggleGif(g: Gif) {
  const on = !useGifs.getState().favorites.some(x => x.id === g.id)
  set(g.id, on ? g : null)
  try { await (on ? api('PUT', '/gifs', { id: g.id, title: g.title, src: g.src, thumb: g.thumb, w: g.w, h: g.h }) : api('DELETE', `/gifs/${encodeURIComponent(g.id)}`)) } catch (e) { set(g.id, on ? null : g); toast(errorText(e)) }
}
onLive(e => { if (e.t === 'gif') set(e.id, e.gif) })
onReconnect(() => void loadGifs().catch(() => {}))
useSession.subscribe((s, p) => { if (!s.me && p.me) useGifs.setState({ favorites: [], loaded: false }) })
