/** Calendars from Google, Apple and Outlook, kept up to date while a block shows them or a reminder needs them. */
import { useEffect } from 'react'
import { create } from 'zustand'
import type { CalKind } from '../../../shared/calendars.ts'
import { onReconnect } from './live.ts'
import { happenings, readCalendar, type Calendar, type Happening } from './ical.ts'

/** One calendar in a block's settings. The address stays with whoever entered it: `cals` is in OWN, shared/own.ts. */
export interface Cal { url: string; name: string; hue: number }
export interface Event extends Happening { hue: number; cal: string }
export const CALS: CalKind[] = ['gcal', 'applecal', 'outlookcal']
export const calsOf = (config: Record<string, any>): Cal[] => (Array.isArray(config.cals) ? config.cals : []).filter((c: Cal) => typeof c?.url === 'string')

const EVERY = 5 * 60_000
export const useCalendars = create<Record<string, { cal?: Calendar; error?: string; /** The address is wrong now, rather than a site not answering. */ gone?: boolean; at: number }>>(() => ({}))
const asking = new Map<string, Promise<void>>()
export async function fetchCalendar(url: string): Promise<Calendar> {
  const res = await fetch('/api/ical', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) }).catch(() => { throw new Error('VoidSync can’t be reached right now.') }), text = await res.text()
  if (!res.ok) throw Object.assign(new Error((() => { try { return JSON.parse(text).error } catch { return null } })() ?? 'The calendar couldn’t be loaded.'), { gone: res.status === 404 || res.status === 400 })
  return readCalendar(text)
}
export function needCalendar(url: string) {
  const had = useCalendars.getState()[url]
  if (had && Date.now() - had.at < EVERY - 5000) return
  if (!asking.has(url)) asking.set(url, fetchCalendar(url).then(cal => useCalendars.setState({ [url]: { cal, at: Date.now() } }), e => useCalendars.setState(s => ({ [url]: { cal: s[url]?.cal, error: e.message, gone: !!e.gone, at: Date.now() } }))).finally(() => asking.delete(url)))
}
export const knownCalendar = (url: string, cal: Calendar) => useCalendars.setState({ [url]: { cal, at: Date.now() } })
export function useKeptUp(cals: Cal[]) {
  const urls = cals.map(c => c.url).join('\n')
  useEffect(() => {
    const go = () => { if (urls && document.visibilityState === 'visible') urls.split('\n').forEach(needCalendar) }
    go()
    const t = setInterval(go, EVERY)
    document.addEventListener('visibilitychange', go)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', go) }
  }, [urls])
}
onReconnect(() => useCalendars.setState(s => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, { ...v, at: 0 }]))))
export const eventsOf = (cals: Cal[], known: ReturnType<typeof useCalendars.getState>, from: number, to: number): Event[] =>
  cals.flatMap(c => { const k = known[c.url]?.cal; return k ? happenings(k, from, to).map(h => ({ ...h, hue: c.hue, cal: c.name })) : [] }).sort((a, b) => a.start - b.start || Number(b.allDay) - Number(a.allDay))
