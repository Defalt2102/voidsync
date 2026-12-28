/** Your watchlist, and how far friends are in the shows on it. */
import { create } from 'zustand'
import type { FriendWatched, Watched, WatchState } from '../../../shared/types.ts'
import { api, errorText, get } from '../lib/api.ts'
import { onLive, onReconnect } from '../lib/live.ts'
import { useSession } from './session.ts'
import { toast } from './ui.ts'

export const useWatchlist = create<{ items: Record<number, Watched>; friends: FriendWatched[]; loaded: boolean }>(() => ({ items: {}, friends: [], loaded: false }))
/** As many as fit on one, see server/watchlist.ts. */
export const MOST_WATCHED = 2000
const load = () => get<{ items: Watched[]; friends: FriendWatched[] }>('/watchlist').then(({ items, friends }) => useWatchlist.setState({ items: Object.fromEntries(items.map(i => [i.id, i])), friends, loaded: true }), () => {})
export const loadWatchlist = load
export const needWatchlist = () => { if (!useWatchlist.getState().loaded) void load() }

const place = (id: number, item: Watched | null) => useWatchlist.setState(s => { const { [id]: _, ...items } = s.items; return { items: item ? { ...items, [id]: item } : items } })
/** Shown at once. Reaching the last episode finishes it, and starting one means it's being watched. */
export function setWatched(show: Pick<Watched, 'id' | 'title' | 'cover' | 'total'>, to: { state?: WatchState; episode?: number }) {
  const old = useWatchlist.getState().items[show.id], total = show.total ?? old?.total ?? null
  let episode = Math.max(0, Math.min(total ?? 10_000, to.episode ?? old?.episode ?? 0)), state = to.state ?? old?.state ?? 'planned'
  if (to.state === 'finished' && total) episode = total
  else if (to.episode !== undefined && !to.state) state = total && episode >= total ? 'finished' : episode > 0 && (state === 'planned' || state === 'finished') ? 'watching' : state
  else if (to.state === 'watching' && total && episode >= total) episode = 0
  const item: Watched = { id: show.id, title: show.title, cover: show.cover, total, state, episode, at: Date.now() }
  place(show.id, item)
  const { id, at: _, ...body } = item
  // Friends' progress only comes along for shows on both lists.
  api('PUT', `/watchlist/${id}`, body).then(() => { if (!old) void load() }, e => { toast(errorText(e)); void load() })
}
export function dropWatched(item: Watched) {
  place(item.id, null)
  api('DELETE', `/watchlist/${item.id}`).then(() => toast(`“${item.title}” is off your watchlist.`, { label: 'Undo', run: () => setWatched(item, { state: item.state, episode: item.episode }) }), e => { toast(errorText(e)); void load() })
}
onLive(e => {
  if (!useWatchlist.getState().loaded) return
  if (e.t === 'watchlist') void load()
  if (e.t === 'watched') place(e.id, e.item)
  if (e.t === 'friend-watched') useWatchlist.setState(s => ({ friends: [...s.friends.filter(f => f.user !== e.user || f.show !== e.show), ...(e.at ? [e.at] : [])] }))
  if (e.t === 'social' && !e.only && !e.user) void load()
})
onReconnect(() => { if (useWatchlist.getState().loaded) void load() })
useSession.subscribe((s, p) => { if (!s.me && p.me) useWatchlist.setState({ items: {}, friends: [], loaded: false }) })
