/** Focusing, alone or with friends: what it is on the server (server/focus.ts), and how it's said. */
import { create } from 'zustand'
import type { Crew, User } from '../../../shared/types.ts'
import { api, errorText, get } from '../lib/api.ts'
import { go } from '../lib/go.ts'
import { onLive, onReconnect } from '../lib/live.ts'
import { renew } from '../lib/renew.ts'
import { focusOver } from './pings.ts'
import { useSession } from './session.ts'
import { toast } from './ui.ts'

export const timeOf = (t: number) => new Date(t).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
/** The line under someone's name: what they focus on, or else their status. */
export const lineOf = (u: User) => (!u.focus ? u.status : u.focus.text ? `Focusing: ${u.focus.text}` : `Focusing until ${timeOf(u.focus.until)}`)

const run = (job: Promise<unknown>) => job.then(() => true, e => { toast(errorText(e)); return false })
export const startFocus = (until: number, text: string, ask: number[] = []) => run(api('PUT', '/focus', { until, text, ask }))
export const focusWith = (id: number) => run(api('POST', `/focus/with/${id}`))
export const stopFocus = () => run(api('DELETE', '/focus'))

/** Who's focusing together with you, and whom you asked. Only known once the block asked for it. */
export const useCrew = create<Crew>(() => ({ here: [], asked: [] }))
let wanted = false
const load = () => get<Crew>('/focus').then(crew => useCrew.setState(crew), () => {})
export function needCrew() { wanted = true; void load() }
onReconnect(() => { if (wanted) void load() })
useSession.subscribe((s, p) => { if (p.me && !s.me?.focus && p.me.focus) useCrew.setState({ here: [], asked: [] }) })

onLive(e => {
  if (e.t === 'focus-crew') useCrew.setState(e.crew)
  if (e.t === 'social' && e.user) { const u = e.user; useCrew.setState(s => renew(s, u)) }
  if (e.t !== 'focus-over') return
  const more = e.missed > 0
  void focusOver(`Your focus time is over.${more ? ` ${e.missed} new under your bell.` : ' Time for a break.'}`, useSession.getState().me?.mode !== 'dnd', more ? () => go('bell') : undefined)
})
