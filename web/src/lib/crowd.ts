/** Lists of many people and chats: searching, and naming them in little space. */
import type { User } from '../../../shared/types.ts'

const fold = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
/** Lists longer than this get a search field. */
export const MANY = 7
export const fits = (q: string, ...names: (string | null | undefined)[]) => { const words = fold(q).split(/\s+/).filter(Boolean), all = fold(names.filter(Boolean).join(' ')); return words.every(w => all.includes(w)) }
export const fitsUser = (q: string, u: User) => fits(q.replace(/^@/, ''), u.displayName, u.username)
/** “Ann, Ben, Cleo and 12 more”. */
export const several = (names: string[], most = 10) => (names.length <= most + 1 ? names.join(', ') : `${names.slice(0, most).join(', ')} and ${names.length - most} more`)
/** For badges. */
export const upTo99 = (n: number) => (n > 99 ? '99+' : n)
/** Who's here first, then by name. */
const RANK = { on: 0, dnd: 1, away: 2 }
/** Online, then busy, then away, then everyone who isn't there. */
export function inOrder<T extends User>(people: T[], here: (u: T) => boolean) {
  const rank = (u: T) => (here(u) ? (u.focus ? 1 : RANK[u.mode] ?? 0) : 3)
  return [...people].sort((a, b) => rank(a) - rank(b) || a.displayName.localeCompare(b.displayName))
}
