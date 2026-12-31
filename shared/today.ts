/**
 * Blocks as they are today. In 1.85 some became part of others, and a few left, later the News block too. The server turns old ones into today's when it starts (server/onelist.ts)
 * and whenever a page that's still open from before sends one (`block` in server/board.ts).
 */
/** `first` is the tab a block opens on until someone picks one. Unlike `tab` it's the same for everyone on a shared board, and stays in templates. */
const GONE = ['deskchat', 'github', 'duel', 'clock', 'patchnotes', 'news']
type Old = { type: string; w: number; h: number; config: Record<string, any> }
const as = (b: Old, type: string, w: number, h: number, config = b.config) => ({ ...b, type, w: Math.max(w, b.w), h: Math.max(h, b.h), config })

/** Null if there's no such block anymore. Anything else is handed back as it is, also what isn't a block at all. */
export function today<T>(block: T): T | null {
  const b = block as Old
  if (typeof b?.type !== 'string') return block
  if (GONE.includes(b.type)) return null
  const c = b.config ?? {}
  if (b.type === 'video') return as(b, 'room', 288, 264, { ...c, solo: true }) as T
  if (b.type === 'calendar') { const { everyone, ...rest } = c; return as(b, 'streams', 264, 240, { ...rest, mode: everyone ? 'all' : 'following', org: c.org ?? '', links: [], first: 'planned' }) as T }
  if (b.type === 'season') return as(b, 'watchlist', 288, 288, { ...c, first: 'season' }) as T
  if (b.type === 'gcal' || b.type === 'applecal' || b.type === 'outlookcal') return as(b, 'cal', 288, 264) as T
  // Release trackers from before 1.57.
  if (b.type === 'releases') return as(b, 'watchlist', 288, 264) as T
  return block
}
export const allToday = <T>(list: T[]): T[] => list.flatMap(b => { const now = today(b); return now === null ? [] : [now] })
