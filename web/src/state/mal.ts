/** Importing from MyAnimeList: the small window for signing in, then matching the shows with AniList's and putting them on the watchlist. The server's part is server/mal.ts. */
import { create } from 'zustand'
import type { MalShow, Watched } from '../../../shared/types.ts'
import { api, errorText, get } from '../lib/api.ts'
import { sorted, summed, wanted } from '../lib/mal.ts'
import { showsByMal } from '../lib/releases.ts'
import { useSession } from './session.ts'
import { toast } from './ui.ts'
import { loadWatchlist, MOST_WATCHED, useWatchlist } from './watchlist.ts'

/** `part` is how much of the list has been looked up, from 0 to 1. `said` is how the last import went. */
export const useMal = create<{ step: 'no' | 'signing' | 'reading'; part: number; said: string; bad: boolean }>(() => ({ step: 'no', part: 0, said: '', bad: false }))
const end = (said: string, bad = false) => { useMal.setState({ step: 'no', part: 0, said, bad }); if (said) toast(said) }
const WHY: Record<string, string> = {
  cancelled: 'You didn’t let VoidSync read your MyAnimeList, so nothing was imported.', expired: 'That took too long. Sign in to MyAnimeList again.',
  refused: 'MyAnimeList doesn’t accept this server’s app. Whoever runs VoidSync can check it in the admin panel.', failed: 'MyAnimeList didn’t send the list. Try again in a moment.',
}
/** Runs in the click, or the browser wouldn't allow the window. */
export async function importMal() {
  const w = window.open('', 'voidsync-mal', `popup,width=560,height=${Math.min(760, screen.availHeight - 80)}`)
  if (!w) return end('The browser didn’t allow another window. Allow pop-ups for this site and try again.', true)
  useMal.setState({ step: 'signing', part: 0, said: '', bad: false })
  try { w.location.href = (await api<{ url: string }>('POST', '/mal/start')).url } catch (e) { w.close(); end(errorText(e), true) }
}
export const cancelMal = () => end('')

async function take() {
  useMal.setState({ step: 'reading' })
  const user = useSession.getState().me?.id, gone = () => useSession.getState().me?.id !== user
  try {
    const list = await get<MalShow[]>('/mal/list')
    await loadWatchlist()
    const known = await showsByMal(wanted(list).map(s => s.id), part => useMal.setState({ part }))
    if (gone()) return
    const have = useWatchlist.getState().items, all = sorted(list, known, have, MOST_WATCHED - Object.keys(have).length)
    for (let i = 0; i < all.items.length; i += 200) await api('POST', '/watchlist/import', { items: all.items.slice(i, i + 200) satisfies Watched[] })
    end(summed(all))
  } catch (e) { if (!gone()) end(errorText(e), true) }
}
new BroadcastChannel('voidsync-mal').onmessage = e => {
  // Every tab hears it. Only the one that opened the window is waiting.
  if (useMal.getState().step !== 'signing') return
  if (e.data === 'ready') void take(); else end(WHY[e.data] ?? WHY.failed, true)
}
useSession.subscribe((s, p) => { if (!s.me && p.me) useMal.setState({ step: 'no', part: 0, said: '', bad: false }) })
