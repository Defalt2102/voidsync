/** Someone changed their name, picture or status: puts that in wherever they appear, without loading the lists again. */
import type { User } from '../../../shared/types.ts'

/** The same value if they aren't in it, so nothing is drawn anew for nothing. */
export function renew<T>(value: T, u: User): T {
  if (!value || typeof value !== 'object') return value
  if (Array.isArray(value)) {
    let same = true
    const next = value.map(x => { const n = renew(x, u); if (n !== x) same = false; return n })
    return same ? value : next as T
  }
  const v = value as any, person = v.id === u.id && 'username' in v && 'displayName' in v
  if (person) return Object.keys(u).every(k => v[k] === (u as any)[k]) ? value : { ...v, ...u }
  let next = v
  for (const k in v) { const n = renew(v[k], u); if (n !== v[k]) { if (next === v) next = { ...v }; next[k] = n } }
  return next
}
