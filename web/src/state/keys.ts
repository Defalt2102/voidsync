/** Keys for your accounts elsewhere. They stay in this browser and never reach the VoidSync server. */
import { create } from 'zustand'
import type { Keys } from '../../../sources/keys.ts'
import { onServer, sourcesChanged } from '../lib/feeds.ts'
import { useSession } from './session.ts'

export const useKeys = create<Keys>(() => ({}))
const place = () => `voidsync-keys-${useSession.getState().me?.id}`
const names: (keyof Keys)[] = ['danbooruLogin', 'danbooruKey', 'holodex']
function use(k: Keys) {
  useKeys.setState(k, true)
  if (!onServer()) void sourcesChanged(keys => { for (const n of names) keys[n] = k[n] })
}
export function setKeys(patch: Keys) {
  const next = Object.fromEntries(Object.entries({ ...useKeys.getState(), ...patch }).filter(([, v]) => v)) as Keys
  localStorage.setItem(place(), JSON.stringify(next))
  use(next)
}
useSession.subscribe((s, p) => {
  if (s.me?.id === p.me?.id) return
  let saved: Keys = {}
  if (s.me) try { saved = JSON.parse(localStorage.getItem(place()) ?? '{}') } catch { /* private mode */ }
  // Until 1.85, there was a token for GitHub too. No need to keep that around.
  if ('github' in saved) { delete saved.github; localStorage.setItem(place(), JSON.stringify(saved)) }
  use(saved)
})
/** Whether Holodex can be asked, by whoever loads the feeds. */
export const useHolodex = () => {
  const f = useSession(s => s.features), key = useKeys(k => k.holodex)
  return f.demo || (f.serverFeeds ? f.holodex : !!key)
}
