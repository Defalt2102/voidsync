import { useSyncExternalStore } from 'react'

const listeners = new Set<() => void>()
let now = Date.now()
setInterval(() => { now = Date.now(); listeners.forEach(l => l()) }, 30_000)
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
/** Re-renders twice a minute so relative times stay true. */
export const useNow = () => useSyncExternalStore(subscribe, () => now)

export function relative(then: string | number, from = Date.now()) {
  const s = Math.round((from - new Date(then).getTime()) / 1000)
  const a = Math.abs(s)
  const [n, u] = a < 3600 ? [Math.max(1, Math.round(a / 60)), 'min'] : a < 86400 ? [Math.round(a / 3600), 'h'] : [Math.round(a / 86400), 'd']
  if (a < 45) return 'now'
  return s < 0 ? `in ${n} ${u}` : `${n} ${u}`
}
export const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format
