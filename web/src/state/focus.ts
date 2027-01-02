/** Focusing, alone or with friends: what it is on the server (server/focus.ts), and how it's said. */
import type { User } from '../../../shared/types.ts'
import { api, errorText } from '../lib/api.ts'
import { go } from '../lib/go.ts'
import { onLive } from '../lib/live.ts'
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

onLive(e => {
  if (e.t !== 'focus-over') return
  const more = e.missed > 0
  void focusOver(`Your focus time is over.${more ? ` ${e.missed} new under your bell.` : ' Time for a break.'}`, useSession.getState().me?.mode !== 'dnd', more ? () => go('bell') : undefined)
})
