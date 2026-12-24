/** What friends did, and what you let them see. */
import { renew } from '../lib/renew.ts'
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
  if (e.t === 'activity') useActivity.setState(s => ({ list: [e.entry, ...s.list.filter(x => x.id !== e.entry.id)].sort((a, b) => b.id - a.id).slice(0, 200) }))
  if (e.t === 'activity-gone') useActivity.setState(s => ({ list: s.list.filter(x => !e.ids.includes(x.id)) }))
  // Friends came or went, or changed how they look.
  if (e.t === 'social' && e.user) useActivity.setState(s => ({ list: renew(s.list, e.user!) }))
  else if (e.t === 'social' && !e.only) void load()
})
onReconnect(() => { if (useActivity.getState().loaded) void load() })
useSession.subscribe((s, p) => { if (!s.me && p.me) useActivity.setState({ list: [], loaded: false }) })

/** What videos are really called, by address. Their players say so while they're on. */
const titles = new Map<string, string>()
export const titled = (url: string, title?: string) => { if (title?.trim()) titles.set(url, title.trim().slice(0, 200)) }
/** Tells friends what's on, once it has been for a minute, if this person shares that. `label` is for videos that don't say their name. */
export function useWatched(url: string | undefined, label: string, playing: boolean) {
  const on = useSession(s => !!s.me?.shares.includes('watched'))
  useEffect(() => {
    if (!on || !url || !playing) return
    const t = setTimeout(() => void api('POST', '/activity/watched', { url, title: titles.get(url) ?? label }).catch(() => {}), 60_000)
    return () => clearTimeout(t)
  }, [on, url, label, playing])
}
