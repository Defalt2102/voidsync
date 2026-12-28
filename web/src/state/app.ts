/**
 * Application mode: a sidebar with blocks and chats, and one of them open, instead of the canvas. Whether it's on belongs to the account (`me.view`),
 * what's open to this browser. Phones and single windows have their own way. The parts are in components/app/. Nothing here may import board.ts, which asks this file.
 */
import { useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'
import { create } from 'zustand'
import type { Layout } from '../../../shared/types.ts'
import type { Pin } from '../lib/pins.ts'
import { part } from '../lib/fresh.ts'
import { PHONE } from '../lib/phone.ts'
import { dive } from '../lib/dive.ts'
import { WIDGET } from '../lib/widget.ts'
import { updateMe, useSession } from './session.ts'

export type Place = { kind: 'friends' } | { kind: 'new' } | { kind: 'block'; id: string } | { kind: 'chat'; id: number }
interface App {
  at: Place
  /** Counts up when a chat is picked, which puts the cursor into its message box. */ focus: number
  /** The board outside of groups, to come back to. */ home: string
  /** What was open last: by `home` or `g5` for a group. */ last: Record<string, Place>
  /** The profile or the members on the right. */ side: boolean
  /** Parts of the sidebar that are folded. */ shut: string[]
  /** Where the small players were dragged to, by block. The others stay in the corner. */ floats: Record<string, Pin>
  /** Whether friends who are offline are shown. Until someone chose, only while nobody is online. */ offline: boolean | null
}
const KEY = 'voidsync-app', start: App = { at: { kind: 'friends' }, focus: 0, home: 'main', last: {}, side: true, shut: [], floats: {}, offline: null }
const kept = (): Partial<App> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') } catch { return {} } }
const narrow = matchMedia('(max-width: 1080px)')
let wanted = true
export const useApp = create<App>(() => ({ ...start, ...kept(), focus: 0 }))
useApp.subscribe(({ focus: _, ...s }) => { try { localStorage.setItem(KEY, JSON.stringify({ ...s, side: narrow.matches ? wanted : s.side })) } catch { /* private mode */ } })
export const open = (at: Place) => useApp.setState(s => ({ at, focus: s.focus + 1 }))

const phone = matchMedia(PHONE)
export const inApp = () => !WIDGET && !phone.matches && useSession.getState().me?.view === 'app'
export const useInApp = () => useSyncExternalStore(f => { phone.addEventListener('change', f); const stop = useSession.subscribe(f); return () => { phone.removeEventListener('change', f); stop() } }, inApp)

/** Falls through a black hole into the other look. */
export async function setView(view: Layout) {
  // Loaded first, or there'd be nothing underneath yet.
  if (view === 'app') await part(() => import('../components/app/AppMode.tsx')).catch(() => {})
  await dive(() => flushSync(() => void updateMe({ view })), view === 'app' ? 1 : -1)
}
useSession.subscribe((s, p) => { if (!s.me && p.me) useApp.setState(start) })

// In a narrow window the right side would lie over the chat, so it only opens when asked for.
const fit = () => { if (narrow.matches) { wanted = useApp.getState().side; useApp.setState({ side: false }) } else useApp.setState({ side: wanted }) }
narrow.addEventListener('change', fit)
if (narrow.matches) fit()
