/** Reads calendar files (iCalendar, RFC 5545): events, repeats, exceptions and time zones. Nothing here knows about the screen or the network. Tested in test/ical.test.ts. */
export interface Happening { id: string; title: string; start: number; end: number; allDay: boolean; place: string; about: string }
/** A wall clock time without a zone, as if it were UTC. Repeats are counted in it, so nine o'clock stays nine o'clock all year. */
type Wall = number
interface Rule { freq: string; every: number; count: number; until: number | null; untilWall: boolean; days: [number, number][]; dates: number[]; months: number[]; pos: number[]; first: number }
interface Entry { uid: string; title: string; place: string; about: string; wall: Wall; zone: string | null; allDay: boolean; length: number; rule: Rule | null; not: Set<number>; also: Wall[]; instead: number | null; off: boolean }
const DAY = 86_400_000, DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']

/** Outlook names time zones as Windows does. */
const WINDOWS: Record<string, string> = {
  'W. Europe Standard Time': 'Europe/Berlin', 'Central Europe Standard Time': 'Europe/Budapest', 'Central European Standard Time': 'Europe/Warsaw', 'Romance Standard Time': 'Europe/Paris', 'GMT Standard Time': 'Europe/London', 'Greenwich Standard Time': 'Atlantic/Reykjavik',
  'E. Europe Standard Time': 'Europe/Chisinau', 'FLE Standard Time': 'Europe/Kiev', 'GTB Standard Time': 'Europe/Bucharest', 'Turkey Standard Time': 'Europe/Istanbul', 'Russian Standard Time': 'Europe/Moscow', 'Israel Standard Time': 'Asia/Jerusalem', 'South Africa Standard Time': 'Africa/Johannesburg', 'Egypt Standard Time': 'Africa/Cairo',
  'Eastern Standard Time': 'America/New_York', 'Central Standard Time': 'America/Chicago', 'Mountain Standard Time': 'America/Denver', 'US Mountain Standard Time': 'America/Phoenix', 'Pacific Standard Time': 'America/Los_Angeles', 'Alaskan Standard Time': 'America/Anchorage', 'Hawaiian Standard Time': 'Pacific/Honolulu', 'Atlantic Standard Time': 'America/Halifax',
  'E. South America Standard Time': 'America/Sao_Paulo', 'Argentina Standard Time': 'America/Argentina/Buenos_Aires', 'SA Pacific Standard Time': 'America/Bogota', 'Central Standard Time (Mexico)': 'America/Mexico_City',
  'Arabian Standard Time': 'Asia/Dubai', 'Arab Standard Time': 'Asia/Riyadh', 'India Standard Time': 'Asia/Kolkata', 'SE Asia Standard Time': 'Asia/Bangkok', 'China Standard Time': 'Asia/Shanghai', 'Singapore Standard Time': 'Asia/Singapore', 'Taipei Standard Time': 'Asia/Taipei', 'Tokyo Standard Time': 'Asia/Tokyo', 'Korea Standard Time': 'Asia/Seoul',
  'AUS Eastern Standard Time': 'Australia/Sydney', 'E. Australia Standard Time': 'Australia/Brisbane', 'W. Australia Standard Time': 'Australia/Perth', 'Cen. Australia Standard Time': 'Australia/Adelaide', 'New Zealand Standard Time': 'Pacific/Auckland', UTC: 'UTC', 'Coordinated Universal Time': 'UTC',
}
const clocks = new Map<string, Intl.DateTimeFormat | null>()
function clock(zone: string) {
  if (!clocks.has(zone)) try { clocks.set(zone, new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })) } catch { clocks.set(zone, null) }
  return clocks.get(zone)!
}
/** The name browsers know it by, or null for the clock of this computer. */
function zoneOf(name: string | undefined): string | null {
  if (!name) return null
  const plain = name.replace(/^"|"$/g, ''), known = WINDOWS[plain] ?? (plain.match(/[A-Z][A-Za-z]+\/[\w/+-]+$/)?.[0] ?? plain)
  return clock(known) ? known : null
}
/** What the clocks there show at this moment. */
function wallAt(t: number, zone: string): Wall {
  const p = Object.fromEntries(clock(zone)!.formatToParts(t).map(x => [x.type, Number(x.value)]))
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second)
}
export function moment(wall: Wall, zone: string | null): number {
  if (zone === 'UTC') return wall
  if (!zone) { const d = new Date(wall); return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()).getTime() }
  // Twice, as the first guess may lie on the other side of a change of the clocks.
  let t = wall
  for (let i = 0; i < 2; i++) t += wall - wallAt(t, zone)
  return t
}

const text = (s: string) => s.replace(/\\([\\;,nN])/g, (_, c) => (c === 'n' || c === 'N' ? '\n' : c))
function time(value: string, params: Record<string, string>): { wall: Wall; zone: string | null; allDay: boolean } | null {
  const m = value.match(/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?$/)
  if (!m) return null
  return { wall: Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0)), zone: m[7] ? 'UTC' : zoneOf(params.TZID), allDay: !m[4] }
}
function span(s: string): number {
  const m = s.match(/^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/)
  return m ? (m[1] === '-' ? -1 : 1) * (((+(m[2] ?? 0) * 7 + +(m[3] ?? 0)) * 24 + +(m[4] ?? 0)) * 3600 + +(m[5] ?? 0) * 60 + +(m[6] ?? 0)) * 1000 : 0
}
function ruleOf(value: string): Rule | null {
  const r = Object.fromEntries(value.split(';').map(p => p.split('=') as [string, string])), nums = (s?: string) => (s ? s.split(',').map(Number).filter(Number.isFinite) : [])
  if (!['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(r.FREQ)) return null
  const until = r.UNTIL ? time(r.UNTIL, {}) : null
  return { freq: r.FREQ, every: Math.max(1, Number(r.INTERVAL) || 1), count: Number(r.COUNT) || 0, until: until ? until.wall + (until.allDay ? DAY - 1 : 0) : null, untilWall: until?.zone !== 'UTC', dates: nums(r.BYMONTHDAY), months: nums(r.BYMONTH), pos: nums(r.BYSETPOS), first: Math.max(0, DAYS.indexOf(r.WKST ?? 'MO')),
    days: (r.BYDAY ?? '').split(',').flatMap(d => { const m = d.match(/^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/); return m ? [[Number(m[1] ?? 0), DAYS.indexOf(m[2])] as [number, number]] : [] }) }
}
export interface Calendar { name: string; entries: Entry[] }
export function readCalendar(source: string): Calendar {
  if (!/^\uFEFF?\s*BEGIN:VCALENDAR/i.test(source)) throw new Error('That address doesn’t lead to a calendar.')
  const entries: Entry[] = [], lines = source.replace(/\r?\n[ \t]/g, '').split(/\r?\n/)
  let name = '', e: (Partial<Entry> & { end?: { wall: Wall; zone: string | null }; lasts?: number; start?: ReturnType<typeof time>; not: Set<number>; also: Wall[] }) | null = null, inside = 0
  for (const line of lines) {
    // The value starts at the first colon that isn't in quotes.
    const m = line.match(/^([A-Za-z-]+)((?:;[A-Za-z-]+=(?:"[^"]*"|[^";:]*)(?:,(?:"[^"]*"|[^";:]*))*)*):(.*)$/)
    if (!m) continue
    const key = m[1].toUpperCase(), value = m[3], params = Object.fromEntries([...m[2].matchAll(/;([A-Za-z-]+)=("[^"]*"|[^;]*)/g)].map(p => [p[1].toUpperCase(), p[2]]))
    if (key === 'BEGIN') { if (value === 'VEVENT') { e = { not: new Set(), also: [] }; inside = 0 } else if (e) inside++; continue }
    if (key === 'END') {
      if (value !== 'VEVENT') { if (e && inside) inside--; continue }
      const s = e?.start
      if (e && s) {
        const ends = e.end ? moment(e.end.wall, e.end.zone) - moment(s.wall, s.zone) : e.lasts ?? (s.allDay ? DAY : 0)
        entries.push({ uid: e.uid ?? `${entries.length}`, title: e.title || 'Busy', place: e.place ?? '', about: e.about ?? '', wall: s.wall, zone: s.zone, allDay: s.allDay, length: Math.max(0, s.allDay && e.end ? e.end.wall - s.wall : ends), rule: e.rule ?? null, not: e.not, also: e.also, instead: e.instead ?? null, off: !!e.off })
      }
      e = null; continue
    }
    if (key === 'X-WR-CALNAME' && !e) name = text(value)
    if (!e || inside) continue
    if (key === 'UID') e.uid = value
    else if (key === 'SUMMARY') e.title = text(value).trim().slice(0, 300)
    else if (key === 'LOCATION') e.place = text(value).trim().slice(0, 300)
    else if (key === 'DESCRIPTION') e.about = text(value).trim().slice(0, 2000)
    else if (key === 'DTSTART') e.start = time(value, params)
    else if (key === 'DTEND') { const t = time(value, params); if (t) e.end = t }
    else if (key === 'DURATION') e.lasts = span(value)
    else if (key === 'RRULE') e.rule = ruleOf(value)
    else if (key === 'STATUS') e.off = value.toUpperCase() === 'CANCELLED'
    else if (key === 'EXDATE') for (const v of value.split(',')) { const t = time(v, params); if (t) e.not.add(t.allDay ? t.wall : moment(t.wall, t.zone)) }
    else if (key === 'RDATE') for (const v of value.split(',')) { const t = time(v, params); if (t) e.also.push(t.wall) }
    else if (key === 'RECURRENCE-ID') { const t = time(value, params); if (t) e.instead = t.allDay ? t.wall : moment(t.wall, t.zone) }
  }
  return { name, entries }
}

const utc = (y: number, m: number, d: number) => Date.UTC(y, m, d), monthDays = (y: number, m: number) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
/** The days a rule names in one month: by date, by weekday such as the second Tuesday, or the day it began on. */
function inMonth(r: Rule, y: number, m: number, own: number): number[] {
  const n = monthDays(y, m), out: number[] = []
  for (let d = 1; d <= n; d++) {
    const week = new Date(utc(y, m, d)).getUTCDay(), date = !r.dates.length || r.dates.includes(d) || r.dates.includes(d - n - 1)
    const day = !r.days.length || r.days.some(([nth, w]) => w === week && (!nth || (nth > 0 ? Math.ceil(d / 7) === nth : Math.ceil((n - d + 1) / 7) === -nth)))
    if (r.dates.length || r.days.length ? date && day : d === own) out.push(utc(y, m, d))
  }
  return out
}
/** Every start of a repeating entry, in order, until `to`. */
function* starts(e: Entry, from: Wall, to: Wall): Generator<Wall> {
  const r = e.rule!, s = new Date(e.wall), clockTime = e.wall % DAY < 0 ? (e.wall % DAY) + DAY : e.wall % DAY, day0 = e.wall - clockTime, y0 = s.getUTCFullYear(), m0 = s.getUTCMonth(), own = s.getUTCDate()
  let given = 0
  // Without a count, everything long before what's asked for can be left out.
  const skip = (step: number) => (r.count ? 0 : Math.max(0, Math.floor((from - e.wall) / (step * r.every)) - 1))
  for (let i = skip(r.freq === 'DAILY' ? DAY : r.freq === 'WEEKLY' ? 7 * DAY : r.freq === 'MONTHLY' ? 31 * DAY : 366 * DAY), guard = 0; guard < 20_000; i++, guard++) {
    let days: number[]
    if (r.freq === 'DAILY') days = [day0 + i * r.every * DAY].filter(d => !r.days.length || r.days.some(([, w]) => w === new Date(d).getUTCDay()))
    else if (r.freq === 'WEEKLY') { const begin = day0 - ((s.getUTCDay() - r.first + 7) % 7) * DAY + i * r.every * 7 * DAY, on = r.days.length ? r.days.map(([, w]) => w) : [s.getUTCDay()]; days = on.map(w => begin + ((w - r.first + 7) % 7) * DAY).sort((a, b) => a - b) }
    else if (r.freq === 'MONTHLY') { const all = y0 * 12 + m0 + i * r.every; days = inMonth(r, Math.floor(all / 12), all % 12, own) }
    else { const y = y0 + i * r.every; days = r.months.length || r.days.some(([n]) => n) ? (r.months.length ? r.months.map(m => m - 1) : [m0]).sort((a, b) => a - b).flatMap(m => inMonth(r, y, m, own)) : inMonth(r, y, m0, own) }
    if (r.months.length && r.freq !== 'YEARLY') days = days.filter(d => r.months.includes(new Date(d).getUTCMonth() + 1))
    if (r.pos.length) days = days.filter((_, k) => r.pos.includes(k + 1) || r.pos.includes(k - days.length))
    // Months without the day it falls on, such as the 31st, go by without one.
    const period = r.freq === 'DAILY' ? day0 + i * r.every * DAY : r.freq === 'WEEKLY' ? day0 + (i * r.every - 1) * 7 * DAY : r.freq === 'MONTHLY' ? utc(y0, m0 + i * r.every, 1) : utc(y0 + i * r.every, 0, 1)
    if (period > to) return
    for (const d of days) {
      const w = d + clockTime
      if (w < e.wall) continue
      if (r.until !== null && (r.untilWall || e.allDay ? w : moment(w, e.zone)) > r.until) return
      if (r.count && ++given > r.count) return
      if (w > to) return
      yield w
    }
  }
}
/** Everything that happens between two moments, sorted. */
export function happenings(cal: Calendar, from: number, to: number): Happening[] {
  const moved = new Map<string, Set<number>>(), out: Happening[] = []
  for (const e of cal.entries) if (e.instead !== null) moved.set(e.uid, (moved.get(e.uid) ?? new Set()).add(e.instead))
  for (const e of cal.entries) {
    if (e.off) continue
    const add = (w: Wall) => {
      const start = moment(w, e.allDay ? null : e.zone), key = e.allDay ? w : start
      if (e.instead === null && (e.not.has(key) || moved.get(e.uid)?.has(key))) return
      // Days are whole days, also those with 23 or 25 hours.
      const end = e.allDay ? moment(w + Math.max(DAY, e.length), null) : start + e.length
      if (start < to && (end > from || (end === start && start >= from))) out.push({ id: `${e.uid}/${key}`, title: e.title, start, end, allDay: e.allDay, place: e.place, about: e.about })
    }
    if (!e.rule || e.instead !== null) add(e.wall); else for (const w of starts(e, from - e.length - 2 * DAY, to + DAY)) add(w)
    for (const w of e.also) if (w !== e.wall) add(w)
  }
  return out.sort((a, b) => a.start - b.start || Number(b.allDay) - Number(a.allDay) || a.title.localeCompare(b.title))
}
