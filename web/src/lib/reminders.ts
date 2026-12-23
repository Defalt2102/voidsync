/**
 * Reminders for streams, countdowns, episodes and birthdays. They live in the blocks' settings, so they follow you everywhere, and are handed to
 * the companion, which shows them even while VoidSync is closed. This only keeps the companion's list up to date.
 */
import type { Block } from '../../../shared/types.ts'
import { nextOf } from './countdown.ts'
import { needShows, useShows } from './releases.ts'
import { setReminders, useCompanion } from './companion.ts'
import { everything, playVideo, useBoard } from '../state/board.ts'
import { needBirthdays, useBirthdays } from '../state/birthdays.ts'
import { deskId } from '../state/desks.ts'
import { countdowns } from '../state/joints.ts'
import { useSession } from '../state/session.ts'
import { called } from '../state/social.ts'
import { useUI } from '../state/ui.ts'
import { needWatchlist, useWatchlist } from '../state/watchlist.ts'

export interface Reminder { id: string; /** When to show it. */ at: number; title: string; text: string; url?: string }
export const AHEAD: [string, string][] = [['0', 'When it starts'], ['10', '10 minutes'], ['60', '1 hour'], ['1440', '1 day']]
const NEEDS = [1, 7]
export const canRemind = (version: string | null) => { const [a, b] = (version ?? '0.0').split('.').map(Number); return a > NEEDS[0] || (a === NEEDS[0] && b >= NEEDS[1]) }
/** True if reminders work here. If not, opens the guide. */
export function readyToRemind() {
  if (canRemind(useCompanion.getState().version)) return true
  useUI.setState({ guide: true })
  return false
}
const before = (min: number) => (min >= 1440 ? 'Tomorrow at this time' : min >= 60 ? 'In an hour' : min > 0 ? `In ${min} minutes` : 'Now')

/** Whose episodes to wait for: what's being watched, by you or together on a shared board. Of what's planned, only the `first`. */
function awaited(blocks: Block[]) {
  const all = new Map<number, { id: number; title: string; first: boolean }>(), on = blocks.filter(b => b.type === 'watchlist' && b.config.remind)
  if (on.length) for (const i of Object.values(useWatchlist.getState().items)) if (i.state !== 'finished') all.set(i.id, { id: i.id, title: i.title, first: i.state === 'planned' })
  for (const b of on) if (deskId(b.board)) for (const s of (b.config.shows ?? []) as { id: number; title: string }[]) if (useWatchlist.getState().items[s.id]?.state !== 'finished') all.set(s.id, { ...s, first: false })
  return [...all.values()]
}
function collect(blocks: Block[]): Reminder[] {
  const all = new Map<string, Reminder>(), { all: known } = countdowns.use.getState()
  const add = (id: string, start: number, min: number, title: string, url?: string, text = before(min)) => { const at = start - min * 60_000; if (at > Date.now()) all.set(id, { id, at, title: title.slice(0, 200), text, url }) }
  for (const b of blocks) {
    if (b.type === 'calendar') for (const [url, s] of Object.entries((b.config.remind ?? {}) as Record<string, { at: number; title: string }>)) add(url, s.at, Number(b.config.ahead ?? 10), s.title, url)
    if (b.type === 'watchlist' && b.config.remind) for (const w of awaited([b])) { const next = useShows.getState().shows[w.id]?.next; if (next && (!w.first || next.episode === 1)) add(`episode-${w.id}-${next.episode}`, next.at, 0, `${w.title}, episode ${next.episode}`, undefined, 'It’s airing now') }
    const c = b.type === 'countdown' && b.config.remind !== undefined && b.config.remind !== 'off' ? known[b.config.id] : null, when = c && nextOf(c)
    if (c && when) add(`countdown-${c.id}`, when, Number(b.config.remind), c.name)
  }
  const cakes = blocks.filter(b => b.type === 'birthdays').map(b => b.config.remind ?? 'day').filter(r => r !== 'off'), me = useSession.getState().me!.id
  if (cakes.length) for (const { user, day } of useBirthdays.getState().list) if (user.id !== me) {
    // In the morning, wherever this computer is.
    const [m, d] = day.split('-').map(Number), when = nextOf({ at: new Date(2024, m - 1, d, 9).getTime(), yearly: true })!, name = called(user)
    add(`birthday-${user.id}-${new Date(when).getFullYear()}`, when, 0, `It’s ${name}’s birthday today`, undefined, 'Time for a message!')
    if (cakes.includes('both')) add(`birthday-${user.id}-${new Date(when).getFullYear()}-before`, when, 1440, `Tomorrow is ${name}’s birthday`, undefined, 'One day left to think of something.')
  }
  return [...all.values()].sort((a, b) => a.at - b.at).slice(0, 200)
}
let timer = 0, told = ''
function soon() {
  clearTimeout(timer)
  timer = window.setTimeout(() => {
    const { version } = useCompanion.getState(), { loaded } = useBoard.getState()
    if (!loaded || !canRemind(version) || !useSession.getState().me) return
    const blocks = Object.values(everything()), due = blocks.some(b => b.type === 'countdown' && b.config.remind !== undefined)
    // An unfinished list would take reminders away.
    if (due && !countdowns.use.getState().loaded) return countdowns.need()
    if (blocks.some(b => b.type === 'birthdays') && !useBirthdays.getState().loaded) return needBirthdays()
    if (blocks.some(b => b.type === 'watchlist' && b.config.remind) && !useWatchlist.getState().loaded) return needWatchlist()
    const shows = awaited(blocks).map(w => w.id)
    if (shows.some(id => !useShows.getState().shows[id])) return needShows(shows)
    const list = collect(blocks), key = JSON.stringify(list)
    if (key === told) return
    setReminders(list).then(() => { told = key }, () => {})
  }, 600)
}
useBoard.subscribe((s, p) => { if (s.blocks !== p.blocks || s.elsewhere !== p.elsewhere || s.loaded !== p.loaded) soon() })
countdowns.use.subscribe(soon)
useBirthdays.subscribe(soon)
useWatchlist.subscribe((s, p) => { if (s.items !== p.items) soon() })
useShows.subscribe((s, p) => { if (s.shows !== p.shows) soon() })
useCompanion.subscribe((s, p) => { if (s.version !== p.version || s.starts !== p.starts) { told = ''; soon() } if (s.open && s.open !== p.open) playVideo(s.open.url) })
useSession.subscribe((s, p) => { if (!s.me && p.me) { told = ''; if (canRemind(useCompanion.getState().version)) void setReminders([]).catch(() => {}) } })
