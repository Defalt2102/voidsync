/** Something from another site, loaded once for every block that shows it, and again while someone looks. */
import { useEffect } from 'react'
import { create } from 'zustand'
import { errorText } from './api.ts'
import { useSession } from '../state/session.ts'

interface Held { value?: any; error?: string; at: number }
const useHeld = create<Record<string, Held>>(() => ({})), asking = new Set<string>()
function look(key: string, every: number, load: () => Promise<any>) {
  if (asking.has(key) || document.visibilityState !== 'visible' || Date.now() - (useHeld.getState()[key]?.at ?? 0) < every - 2000) return
  asking.add(key)
  load().then(value => useHeld.setState({ [key]: { value, at: Date.now() } }), e => useHeld.setState(s => ({ [key]: { value: s[key]?.value, error: errorText(e), at: Date.now() } }))).finally(() => asking.delete(key))
}
/** Nothing is loaded while `key` is null. An error keeps what was there. */
export function usePolled<T>(key: string | null, every: number, load: () => Promise<T>): { value?: T; error?: string } {
  const held = useHeld(s => (key ? s[key] : undefined))
  useEffect(() => {
    if (!key) return
    const go = () => look(key, every, load)
    go()
    const t = setInterval(go, every)
    document.addEventListener('visibilitychange', go)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', go) }
  }, [key, every])
  return held ?? {}
}
useSession.subscribe((s, p) => { if (!s.me && p.me) useHeld.setState({}, true) })
