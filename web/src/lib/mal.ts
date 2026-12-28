/** What a list from MyAnimeList becomes here. Text only, so it can be tested. */
import type { MalShow, Watched, WatchState } from '../../../shared/types.ts'

/** Pauses are kept under "Planned", with how far they got. What was dropped stays out: a watchlist here has no place for it. */
const STATES: Record<string, WatchState> = { watching: 'watching', completed: 'finished', plan_to_watch: 'planned', on_hold: 'planned' }
export type Known = Pick<Watched, 'id' | 'title' | 'cover' | 'total'>
export interface Sorted { items: Watched[]; /** Further or just as far here. */ kept: number; dropped: number; /** Titles AniList has no show for that isn't for adults. */ missing: string[]; /** Didn't fit anymore. */ over: number }
export const wanted = (list: MalShow[]) => list.filter(s => STATES[s.status])

const RANK: Record<WatchState, number> = { planned: 0, watching: 1, finished: 2 }
/** `known` is what AniList says, by MyAnimeList's number. Nobody loses progress: a show that's further here stays as it is. */
export function sorted(list: MalShow[], known: Map<number, Known>, have: Record<number, Watched>, room: number): Sorted {
  const out: Sorted = { items: [], kept: 0, dropped: list.length - wanted(list).length, missing: [], over: 0 }, done = new Set<number>()
  for (const s of wanted(list).sort((a, b) => b.at - a.at)) {
    const k = known.get(s.id), state = STATES[s.status]
    if (!k) { out.missing.push(s.title); continue }
    if (done.has(k.id)) continue
    done.add(k.id)
    const episode = state === 'finished' ? k.total ?? s.episode : Math.min(s.episode, k.total ?? Infinity), old = have[k.id]
    if (old && (old.state === 'finished' || old.episode > episode || (old.episode === episode && RANK[old.state] >= RANK[state]))) { out.kept++; continue }
    out.items.push({ id: k.id, title: k.title, cover: k.cover, total: k.total, state, episode, at: s.at || 1 })
  }
  // What's being watched matters most if there's no room for all.
  const fits = [...out.items].sort((a, b) => Number(b.state === 'watching') - Number(a.state === 'watching')), fresh = new Set(fits.filter(i => !have[i.id]).slice(Math.max(0, room)).map(i => i.id))
  out.over = fresh.size; out.items = out.items.filter(i => !fresh.has(i.id))
  return out
}
/** In a sentence or two, what came of it. */
export function summed(s: Sorted): string {
  const n = (x: number, one: string, many: string) => (x === 1 ? `1 ${one}` : `${x.toLocaleString('en')} ${many}`)
  return [s.items.length ? `${n(s.items.length, 'show', 'shows')} imported.` : 'Nothing new to import.', s.kept && `${n(s.kept, 'show was', 'shows were')} already as far here.`, s.dropped && `${n(s.dropped, 'dropped show', 'dropped shows')} left out.`,
    s.over && `${n(s.over, 'show', 'shows')} didn’t fit: a watchlist holds up to 2,000.`, s.missing.length && `Not found: ${s.missing.slice(0, 5).join(', ')}${s.missing.length > 5 ? ` and ${s.missing.length - 5} more` : ''}.`].filter(Boolean).join(' ')
}
