/**
 * Reminders for streams, countdowns, episodes and birthdays. They live in the blocks' settings, so they follow you everywhere. The server gets a
 * list of what's due when: it puts them under the bell and sends notifications (server/notices.ts). A companion gets it too and shows them in its
 * browser, even while VoidSync is closed. This only keeps both lists up to date.
 */
import type { Block } from '../../../shared/types.ts'
import { nextOf } from './countdown.ts'
import { needShows, useShows } from './releases.ts'
import { setReminders, useCompanion } from './companion.ts'
import { everything, playVideo, useBoard } from '../state/board.ts'
import { needBirthdays, useBirthdays } from '../state/birthdays.ts'
import { deskId } from '../state/desks.ts'
import { currencyOf, needFinance, show, useFinance } from '../state/finance.ts'
import { countdowns } from '../state/joints.ts'
import { useSession } from '../state/session.ts'
import { called } from '../state/social.ts'
import { canPush, pushOn, usePush } from '../state/push.ts'
import { toast } from '../state/ui.ts'
import { api } from './api.ts'
import { CALS, calsOf, eventsOf, needCalendar, useCalendars } from './calendars.ts'
import { dayEnds, energy, GAMES, listOf, open } from './gacha.ts'
import { dateOf, dayOf, nextDue } from './money.ts'
import { canRemind } from './reminding.ts'
import { needWatchlist, useWatchlist } from '../state/watchlist.ts'

export interface Reminder { id: string; /** When to show it. */ at: number; title: string; text: string; url?: string }
export const AHEAD: [string, string][] = [['0', 'When it starts'], ['10', '10 minutes'], ['60', '1 hour'], ['1440', '1 day']]
/** Where reminders show up besides the bell, for the hints in the blocks. */
export function useReminded() {
  const companion = useCompanion(c => canRemind(c.version)), push = usePush(p => p.on)
  return companion ? 'Your companion shows it, also while VoidSync is closed.' : push ? 'This device tells you, also while VoidSync is closed.' : 'It waits under the bell at the top right. To be told while VoidSync is closed, turn on notifications in your settings.'
}
/** Called with the click that sets one, as browsers only ask for notifications then. */
export function askToRemind() {
  if (canRemind(useCompanion.getState().version) || usePush.getState().on) return
  if (canPush() && Notification.permission === 'default') void pushOn().then(wrong => { if (wrong) toast(wrong) })
  else if (!usePush.getState().on) toast('You’ll find it under the bell at the top right.')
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
  for (const b of blocks) if (b.type === 'gacha' && Number(b.config.remind)) for (const m of listOf(b.config)) {
    const now = Date.now(), end = dayEnds(m, now), min = Number(b.config.remind), { name } = GAMES[m.id], e = energy(m, now), hours = min / 60, text = `The day ends in ${hours === 1 ? 'an hour' : `${hours} hours`}`
    // Today's if something's open, and the days after in case VoidSync isn't opened until then.
    for (let d = open(m, now).length ? 0 : 1; d < 4; d++) add(`gacha-${m.id}-${end + d * 86_400_000}`, end + d * 86_400_000, min, `${name}: dailies are still open`, undefined, text)
    if (e) add(`gacha-${m.id}-full-${e.full}`, e.full, 0, `${name}: ${GAMES[m.id].energy![0]} is full`, undefined, 'Time to spend it.')
  }
  for (const b of blocks) if (wantsCals(b)) {
    const min = Number(b.config.remind), now = Date.now()
    for (const e of eventsOf(calsOf(b.config), useCalendars.getState(), now, now + 14 * 86_400_000).slice(0, 60)) {
      // Whole days begin at midnight, which is no time to be told.
      const at = e.allDay ? new Date(e.start).setHours(9) : e.start, how = e.allDay && min < 1440 ? 0 : min
      if (e.start >= now - 86_400_000) add(`${b.type}-${e.id.slice(0, 300)}`, at, how, e.title, undefined, [e.allDay ? (how ? 'Tomorrow' : 'Today') : before(how), e.place].filter(Boolean).join(', ').slice(0, 200))
    }
  }
  if (blocks.some(b => b.type === 'finance')) {
    const { items } = useFinance.getState(), now = dayOf(new Date())
    for (const i of Object.values(items)) if (i.kind === 'bill' && i.remind && !i.paused) {
      // The morning before. Once that's over, it's about the next time.
      for (const from of [now, dayOf(new Date(Date.now() + 2 * 86_400_000))]) { const day = nextDue(i, from), at = day && dateOf(day).setHours(9); if (at && at - 86_400_000 > Date.now()) { add(`bill-${i.id}-${day}`, at, 1440, `${i.name} is due tomorrow`, undefined, show(i.amount, currencyOf(items))); break } }
    }
  }
  return [...all.values()].sort((a, b) => a.at - b.at).slice(0, 200)
}
const wantsCals = (b: Block) => (CALS as string[]).includes(b.type) && (b.config.remind ?? 'off') !== 'off'
/** Of shows that are followed without a reminder. Only what's known anyway, so nothing is loaded for it. Undefined if that isn't sure. */
function quietly(asked: Reminder[]) {
  const { loaded, items } = useWatchlist.getState(), { shows } = useShows.getState(), on = Object.values(items).filter(i => i.state === 'watching')
  if (!loaded || on.some(i => !shows[i.id])) return
  return on.flatMap((i): Reminder[] => { const next = shows[i.id].next, id = `episode-${i.id}-${next?.episode}`; return next && next.at > Date.now() && !asked.some(a => a.id === id) ? [{ id, at: next.at, title: `${i.title}, episode ${next.episode}`.slice(0, 200), text: 'It’s airing now' }] : [] }).slice(0, 200)
}
let timer = 0, told = '', left = ''
function soon() {
  clearTimeout(timer)
  timer = window.setTimeout(() => {
    const { version } = useCompanion.getState(), { loaded } = useBoard.getState()
    if (!loaded || !useSession.getState().me) return
    const blocks = Object.values(everything()), due = blocks.some(b => b.type === 'countdown' && b.config.remind !== undefined)
    // An unfinished list would take reminders away.
    if (due && !countdowns.use.getState().loaded) return countdowns.need()
    if (blocks.some(b => b.type === 'birthdays') && !useBirthdays.getState().loaded) return needBirthdays()
    if (blocks.some(b => b.type === 'watchlist' && b.config.remind) && !useWatchlist.getState().loaded) return needWatchlist()
    if (blocks.some(b => b.type === 'finance') && !useFinance.getState().loaded) return needFinance()
    const cals = blocks.filter(wantsCals).flatMap(b => calsOf(b.config))
    cals.forEach(c => needCalendar(c.url))
    if (cals.some(c => { const k = useCalendars.getState()[c.url]; return !k?.cal && !k?.gone })) return
    const shows = awaited(blocks).map(w => w.id)
    if (shows.some(id => !useShows.getState().shows[id])) return needShows(shows)
    const list = collect(blocks), key = JSON.stringify(list), episodes = quietly(list), all = JSON.stringify([list, episodes])
    if (all !== left) { left = all; api('PUT', '/reminders', { list, episodes }).catch(() => { left = '' }) }
    if (key !== told && canRemind(version)) setReminders(list).then(() => { told = key }, () => {})
  }, 600)
}
useBoard.subscribe((s, p) => { if (s.blocks !== p.blocks || s.elsewhere !== p.elsewhere || s.loaded !== p.loaded) soon() })
countdowns.use.subscribe(soon)
useBirthdays.subscribe(soon)
useCalendars.subscribe(soon)
// Reminders also follow changes in a calendar no block shows right now, and new days.
setInterval(soon, 10 * 60_000)
useFinance.subscribe(soon)
useWatchlist.subscribe((s, p) => { if (s.items !== p.items) soon() })
useShows.subscribe((s, p) => { if (s.shows !== p.shows) soon() })
useCompanion.subscribe((s, p) => { if (s.version !== p.version || s.starts !== p.starts) { told = ''; soon() } if (s.open && s.open !== p.open) playVideo(s.open.url) })
useSession.subscribe((s, p) => { if (!s.me && p.me) { told = left = ''; if (canRemind(useCompanion.getState().version)) void setReminders([]).catch(() => {}) } })
