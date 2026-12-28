/** When people celebrate, for the birthdays block, its reminders, and a word on the day itself. */
import { renew } from '../lib/renew.ts'
import { create } from 'zustand'
import type { Birthday } from '../../../shared/types.ts'
import { get } from '../lib/api.ts'
import { nextOf } from '../lib/countdown.ts'
import { onLive, onReconnect } from '../lib/live.ts'
import { everything, showChat, useBoard } from './board.ts'
import { useSession } from './session.ts'
import { called, openDm, useSocial } from './social.ts'
import { toast } from './ui.ts'

export const useBirthdays = create<{ list: Birthday[]; loaded: boolean }>(() => ({ list: [], loaded: false }))
let asking = false, again = false
const load = async () => {
  if (asking) return void (again = true)
  asking = true
  try { useBirthdays.setState({ list: await get<Birthday[]>('/birthdays'), loaded: true }); greet() } catch { /* the next change tries again */ } finally { asking = false; if (again) { again = false; void load() } }
}
export const needBirthdays = () => { if (!useBirthdays.getState().loaded) void load() }
const today = () => { const d = new Date(); return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
/** How many days until then. Someone born on February 29 celebrates on the 28th in other years. */
export function daysTo(day: string, now = Date.now()) {
  const at = nextOf({ at: new Date(2024, +day.slice(0, 2) - 1, +day.slice(3)).getTime(), yearly: true }, new Date(now).setHours(0, 0, 0, 0) + 1)!, days = Math.round((at - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000)
  return days < 0 ? Math.round((nextOf({ at: new Date(2024, +day.slice(0, 2) - 1, +day.slice(3)).getTime(), yearly: true }, now + 3 * 86_400_000)! - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000) : days
}
/** Once a day, if there's a block for it. */
function greet() {
  const me = useSession.getState().me, key = 'voidsync-greeted', now = today()
  if (!me || !Object.values(everything()).some(b => b.type === 'birthdays')) return
  const who = useBirthdays.getState().list.filter(b => b.user.id !== me.id && daysTo(b.day) === 0)
  if (!who.length) return
  try { if (localStorage.getItem(key) === `${me.id} ${now}`) return; localStorage.setItem(key, `${me.id} ${now}`) } catch { /* private mode */ }
  const [first] = who, friend = useSocial.getState().friends.some(f => f.id === first.user.id)
  toast(who.length > 1 ? `${who.length} people have their birthday today: ${who.map(w => called(w.user)).join(', ')}.` : `It’s ${called(first.user)}’s birthday today.`, who.length === 1 && friend ? { label: 'Write to them', run: () => void openDm(first.user.id).then(showChat, () => {}) } : undefined)
}
let day = today()
setInterval(() => { if (day !== today()) { day = today(); if (useBirthdays.getState().loaded) greet() } }, 60_000)
onLive(e => {
  if (e.t === 'birthdays') return void load()
  if (e.t !== 'social' || !useBirthdays.getState().loaded) return
  if (e.user) useBirthdays.setState(s => ({ list: renew(s.list, e.user!) })); else void load()
})
onReconnect(() => { if (useBirthdays.getState().loaded) void load() })
useSession.subscribe((s, p) => {
  if (!s.me && p.me) useBirthdays.setState({ list: [], loaded: false })
  else if (s.me && p.me && s.me.birthday !== p.me.birthday && useBirthdays.getState().loaded) setTimeout(load, 300)
})
useBoard.subscribe((s, p) => { if (s.loaded && !p.loaded && Object.values(everything()).some(b => b.type === 'birthdays')) needBirthdays() })
