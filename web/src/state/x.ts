/** Your X sign-in, as the companion reports it. VoidSync only learns whether there is one. */
import { create } from 'zustand'
import { newer } from '../lib/notes.ts'
import { prepareX, useCompanion } from '../lib/companion.ts'
import { openWindow } from '../lib/inside.ts'
import { useSession } from './session.ts'

/** Older companions can't show X. */
const NEEDS = '1.1.0'
export type XState = 'none' | 'old' | 'checking' | 'out' | 'in'
/** `theme` is the one X's page has been told about. */
export const useX = create<{ state: XState; theme: string }>(() => ({ state: 'none', theme: '' }))

let run = 0
async function check() {
  const { version } = useCompanion.getState(), { me, theme } = useSession.getState(), mine = ++run
  if (!me || !version) return useX.setState({ state: 'none' })
  if (newer(NEEDS, version)) return useX.setState({ state: 'old' })
  if (useX.getState().state !== 'in') useX.setState({ state: 'checking' })
  const signedIn = await prepareX(theme).catch(() => false)
  if (mine === run) useX.setState({ state: signedIn ? 'in' : 'out', theme })
}
useCompanion.subscribe((s, p) => { if (s.version !== p.version || s.x !== p.x) void check() })
useSession.subscribe((s, p) => { if (s.me?.id !== p.me?.id || s.theme !== p.theme) void check() })
// This loads with the first block that needs it, usually after the companion said hello and the person was known.
void check()

export const signInToX = () => openWindow('https://x.com/i/flow/login')
