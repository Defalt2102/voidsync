/** Sorts a watchlist by what's out and what's next. Only arithmetic, tested in test/airing.test.ts. */
import type { Watched, WatchState } from '../../../shared/types.ts'
import type { Show } from './releases.ts'

/** How many episodes are out that weren't seen yet. */
export const behind = (i: Pick<Watched, 'episode'>, s?: Show) => Math.max(0, (s?.last?.episode ?? 0) - i.episode)
export interface Section { name: string; list: Watched[] }
export function sections(tab: WatchState, items: Watched[], shows: Record<number, Show | undefined>): Section[] {
  const recent = [...items].sort((a, b) => b.at - a.at)
  // Nothing is known yet, so nothing jumps around once it is.
  if (tab === 'finished' || !items.some(i => shows[i.id])) return recent.length ? [{ name: '', list: recent }] : []
  const at = (i: Watched) => shows[i.id]?.next?.at ?? Infinity, soonest = (a: Watched, b: Watched) => (at(a) === at(b) ? b.at - a.at : at(a) - at(b))
  const out: Watched[] = [], next: Watched[] = [], rest: Watched[] = []
  for (const i of recent) {
    const s = shows[i.id], running = !!s && (s.state === 'airing' || !!s.next || !!s.last?.at)
    if (tab === 'planned') (s && !s.last && (s.next || s.state === 'soon') ? next : rest).push(i)
    else (running && behind(i, s) ? out : s && (s.next || s.state === 'soon') ? next : rest).push(i)
  }
  out.sort((a, b) => (shows[b.id]!.last!.at ?? 0) - (shows[a.id]!.last!.at ?? 0))
  return [{ name: 'Out now', list: out }, { name: 'Coming up', list: next.sort(soonest) }, { name: tab === 'planned' ? 'Ready to watch' : 'Keep watching', list: rest }].filter(s => s.list.length)
}
/** "Today, 17:30", "Friday, 17:30" or "Mar 4, 17:30". */
export function day(t: number, now: number) {
  const d = new Date(t), days = Math.round((new Date(t).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000), time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  return `${!days ? 'Today' : days === 1 ? 'Tomorrow' : days > 0 && days < 7 ? d.toLocaleDateString('en', { weekday: 'long' }) : d.toLocaleDateString('en', { month: 'short', day: 'numeric' })}, ${time}`
}
/** How long until then: "2 d 4 h", "5 h 20 min" or "12 min". */
export function left(t: number, now: number) {
  const m = Math.max(1, Math.ceil((t - now) / 60_000)), h = Math.floor(m / 60), d = Math.floor(h / 24), two = (a: number, u: string, b: number, v: string) => `${a} ${u}${b ? ` ${b} ${v}` : ''}`
  return d ? two(d, 'd', h % 24, 'h') : h ? two(h, 'h', m % 60, 'min') : `${m} min`
}
/** When a show goes on, with the time left first, as narrow blocks cut off the end. Null for one that's over. */
export function goesOn(s: Show, now: number): string | null {
  if (s.next) return s.next.at > now ? `Episode ${s.next.episode} in ${left(s.next.at, now)}, ${day(s.next.at, now)}` : `Episode ${s.next.episode} is airing now`
  if (s.state === 'soon') return s.starts ? `Starts ${s.starts}` : 'No date yet'
  return s.state === 'paused' ? 'On a break' : s.state === 'airing' ? 'No date for the next episode yet' : null
}
