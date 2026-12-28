/** What you're trying on. It shows at once, and is kept a moment after the last change: a colour picker sends dozens. */
import { create } from 'zustand'
import { FLAIR, readFlair, writeFlair, type Flair, type Slot } from '../../../shared/flair.ts'
import { updateMe, useSession } from './session.ts'

export const COLORS = ['#a06cff', '#d65cff', '#ff5fa2', '#ff5a4d', '#ffab3d', '#5fe08a', '#3fd8e0', '#5b8cff', '#e9e4f5']
export const useTrying = create<{ on: string | null }>(() => ({ on: null }))
let timer = 0
async function keep() {
  timer = 0; const { on } = useTrying.getState()
  if (on === null) return
  await updateMe({ flair: on })
  if (useTrying.getState().on === on) useTrying.setState({ on: null })
}
export function wear(change: (f: Flair) => Flair) {
  useTrying.setState({ on: writeFlair(change(readFlair(useTrying.getState().on ?? useSession.getState().me!.flair))) })
  clearTimeout(timer); timer = window.setTimeout(keep, 400)
}
// Also when the page is closed right away.
addEventListener('pagehide', () => { if (timer) { clearTimeout(timer); void keep() } })
export const kindsOf = (slot: Slot) => Object.entries(FLAIR[slot]) as [string, string][]
