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
