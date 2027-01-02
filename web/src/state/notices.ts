/** What's under the bell. Kept by the server (server/notices.ts), so it's the same on every device. */
import { create } from 'zustand'
import type { Notice } from '../../../shared/types.ts'
import { headline } from '../../../shared/notices.ts'
import { api, errorText, get } from '../lib/api.ts'
import { useCompanion } from '../lib/companion.ts'
import { go } from '../lib/go.ts'
import { onLive, onReconnect } from '../lib/live.ts'
import { canRemind } from '../lib/reminding.ts'
import { chime, usePings } from './pings.ts'
import { useSession } from './session.ts'
import { called, reading } from './social.ts'
import { toast } from './ui.ts'

export const useNotices = create<{ list: Notice[]; loaded: boolean }>(() => ({ list: [], loaded: false }))
export const useUnseen = () => useNotices(s => s.list.reduce((n, x) => n + (x.seen ? 0 : 1), 0))
export const says = (n: Notice) => headline(n, n.user ? called(n.user) : 'Someone')
export async function loadNotices() { useNotices.setState({ list: await get<Notice[]>('/notices'), loaded: true }) }

const change = (fn: (list: Notice[]) => Notice[]) => useNotices.setState(s => ({ list: fn(s.list) }))
export function seeAll() {
  if (!useNotices.getState().list.some(n => !n.seen)) return
  change(l => l.map(n => ({ ...n, seen: true })))
  api('POST', '/notices/seen').catch(() => {})
}
/** One line, or with null all of them. */
export function clearNotice(key: string | null) {
  change(l => (key === null ? [] : l.filter(n => n.key !== key)))
  api('DELETE', `/notices${key === null ? '' : `?key=${encodeURIComponent(key)}`}`).catch(e => { toast(errorText(e)); void loadNotices().catch(() => {}) })
}
onLive(e => {
  if (e.t === 'notice') {
    const n = e.notice, chat = Number(n.key.match(/^chat:(\d+)$/)?.[1])
    // Said in a chat that's being read right now.
    change(l => [chat && reading(chat) ? { ...n, seen: true } : n, ...l.filter(x => x.key !== n.key)])
    if (e.say && (n.kind !== 'remind' || !canRemind(useCompanion.getState().version)) && !document.hidden) { toast(`${says(n)}. ${n.text}`, { label: 'Open', run: () => go(n.go) }); if (usePings.getState().sound) chime() }
  }
  if (e.t === 'notices-seen') change(l => l.map(n => (e.key === undefined || n.key === e.key ? { ...n, seen: true } : n)))
  if (e.t === 'notice-gone') change(l => (e.key === null ? [] : l.filter(n => n.key !== e.key)))
})
onReconnect(() => void loadNotices().catch(() => {}))
useSession.subscribe((s, p) => { if (!s.me && p.me) useNotices.setState({ list: [], loaded: false }) })
