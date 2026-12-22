/** What friends did, and what you let them see. */
import { useEffect } from 'react'
import { create } from 'zustand'
import type { Activity, Me, Share } from '../../../shared/types.ts'
import { api, errorText, get } from '../lib/api.ts'
import { onLive, onReconnect } from '../lib/live.ts'
import { useSession } from './session.ts'
import { toast } from './ui.ts'

export const useActivity = create<{ list: Activity[]; loaded: boolean }>(() => ({ list: [], loaded: false }))
const load = () => get<Activity[]>('/activity').then(list => useActivity.setState({ list, loaded: true }), () => {})
export const needActivity = () => { if (!useActivity.getState().loaded) void load() }
export async function setShares(shares: Share[]) { try { useSession.setState({ me: await api<Me>('PUT', '/activity/shares', { shares }) }) } catch (e) { toast(errorText(e)) } }

onLive(e => {
  if (!useActivity.getState().loaded) return
  if (e.t === 'activity') useActivity.setState(s => ({ list: [e.entry, ...s.list.filter(x => x.id !== e.entry.id)].slice(0, 200) }))
  if (e.t === 'activity-gone') useActivity.setState(s => ({ list: s.list.filter(x => !e.ids.includes(x.id)) }))
  // Friends came or went, or changed how they look.
  if (e.t === 'social') void load()
})
onReconnect(() => { if (useActivity.getState().loaded) void load() })
useSession.subscribe((s, p) => { if (!s.me && p.me) useActivity.setState({ list: [], loaded: false }) })

/** Tells friends what's on, once it has been for a minute, if this person shares that. */
export function useWatched(url: string | undefined, title: string, playing: boolean) {
  const on = useSession(s => !!s.me?.shares.includes('watched'))
  useEffect(() => {
    if (!on || !url || !playing) return
    const t = setTimeout(() => void api('POST', '/activity/watched', { url, title }).catch(() => {}), 60_000)
    return () => clearTimeout(t)
  }, [on, url, title, playing])
}
