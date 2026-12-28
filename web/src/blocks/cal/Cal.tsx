/** The Calendar block: what's next, the month, and adding calendars. How to find their addresses says ../cal.tsx. */
import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ChevronLeft, ChevronRight, MapPin } from 'lucide-react'
import { calendarAt, type CalKind } from '../../../../shared/calendars.ts'
import { IconButton, Segmented, spring } from '../../components/ui.tsx'
import { errorText } from '../../lib/api.ts'
import { calsOf, eventsOf, fetchCalendar, knownCalendar, useCalendars, useKeptUp, type Cal, type Event } from '../../lib/calendars.ts'
import { askToRemind, useReminded } from '../../lib/reminders.ts'
import { useNow } from '../../lib/time.ts'
import { toast } from '../../state/ui.ts'
import type { BlockProps } from '../registry.ts'
import './cal.css'

export interface Provider { kind: CalKind; name: string; steps: ReactNode[]; example: string }
type Part = Pick<BlockProps, 'config' | 'setConfig'>
const HUES = [300, 210, 150, 60, 12, 335, 185, 95], DAY = 86_400_000
const midnight = (t: number, days = 0) => { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + days); return d.getTime() }
const clock = (t: number) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
const say = (t: number, o: Intl.DateTimeFormatOptions) => new Date(t).toLocaleDateString('en', o)

export function CalView({ config, setConfig, from }: Part & { from: Provider[] }) {
  const cals = calsOf(config), known = useCalendars(), now = useNow()
  useKeptUp(cals)
  if (!cals.length) return <div className="cal scroll pad"><Add from={from} config={config} setConfig={setConfig} /></div>
  const bad = cals.map(c => known[c.url]?.error && `${c.name}: ${known[c.url].error}`).filter(Boolean), waiting = cals.some(c => !known[c.url])
  return (
    <div className="cal">
      <Segmented<'next' | 'month'> label="Page" value={config.tab === 'month' ? 'month' : 'next'} onChange={tab => setConfig({ tab })} options={[['next', 'Coming up'], ['month', 'Month']]} />
      <div className="page scroll">{bad.map(b => <p key={b} className="notice">{b}</p>)}{waiting && !bad.length ? <div className="skeleton" aria-label="Loading">{Array.from({ length: 5 }, (_, i) => <i key={i} />)}</div> : config.tab === 'month' ? <MonthPage cals={cals} now={now} sunday={!!config.sunday} /> : <Next cals={cals} now={now} />}</div>
    </div>
  )
}
/** Whole days first, then by time. `day` is the one it's listed under. */
function Row({ e, day, now }: { e: Event; day: number; now: number }) {
  const [open, set] = useState(false), on = !e.allDay && e.start <= now && e.end > now, next = midnight(day, 1)
  const time = e.allDay || (e.start < day && e.end >= next) ? 'All day' : e.start < day ? `Until ${clock(e.end)}` : clock(e.start)
  return <motion.li layout="position" transition={spring} className={`${on ? 'on' : ''} ${e.end <= now ? 'over' : ''}`} style={{ '--h': e.hue } as any}>
    <button aria-expanded={open} onClick={() => set(!open)}><time>{time}</time><span><b>{e.title}</b>{!open && e.place && <small>{e.place}</small>}{on && <em style={{ '--p': (now - e.start) / Math.max(1, e.end - e.start) } as any}><i /></em>}</span></button>
    <AnimatePresence>{open && <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}><div className="more">
      <p>{e.allDay ? (e.end - e.start > 1.5 * DAY ? `${say(e.start, { month: 'long', day: 'numeric' })} to ${say(e.end - 1, { month: 'long', day: 'numeric' })}` : say(e.start, { weekday: 'long', month: 'long', day: 'numeric' })) : `${clock(e.start)} to ${clock(e.end)}${midnight(e.start) !== midnight(e.end - 1) ? `, ${say(e.end, { month: 'long', day: 'numeric' })}` : ''}`}<small>{e.cal}</small></p>
      {e.place && <p><MapPin size={14} /><Linked text={e.place} /></p>}{e.about && <p className="about"><Linked text={e.about.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')} /></p>}</div></motion.div>}</AnimatePresence></motion.li>
}
const Linked = ({ text }: { text: string }) => <span>{text.split(/(https:\/\/[^\s<>"]+[^\s<>".,;:!?)\]])/).map((t, i) => (i % 2 ? <a key={i} href={t} target="_blank" rel="noreferrer">{t.replace(/^https:\/\/(www\.)?/, '').slice(0, 48)}</a> : t))}</span>
const heading = (d: number, now: number) => (d === midnight(now) ? 'Today' : d === midnight(now, 1) ? 'Tomorrow' : say(d, { weekday: 'long' }))

function Next({ cals, now }: { cals: Cal[]; now: number }) {
  const known = useCalendars(), today = midnight(now), [weeks, more] = useState(2), end = midnight(now, weeks * 7), list = useMemo(() => eventsOf(cals, known, today, end), [cals, known, today, end])
  const days = Array.from({ length: weeks * 7 }, (_, i) => { const from = midnight(now, i), to = midnight(now, i + 1); return { from, all: list.filter(e => e.start < to && (e.end > from || e.start >= from)) } }).filter(d => d.all.length)
  return <>
    {!days.length && <p className="nothing dim">Nothing in the next {weeks === 2 ? 'two' : weeks} weeks.</p>}
    {days.map(d => <section key={d.from}><h3>{heading(d.from, now)}<small>{say(d.from, { month: 'short', day: 'numeric' })}</small></h3><ul>{d.all.map(e => <Row key={e.id} e={e} day={d.from} now={now} />)}</ul></section>)}
    {weeks < 26 && <button className="btn further" onClick={() => more(weeks + 4)}>Look further ahead</button>}
  </>
}
function MonthPage({ cals, now, sunday }: { cals: Cal[]; now: number; sunday: boolean }) {
  const known = useCalendars(), [off, setOff] = useState(0), today = midnight(now), [picked, pick] = useState(today), first = new Date(now)
  first.setDate(1); first.setMonth(first.getMonth() + off); first.setHours(0, 0, 0, 0)
  const begin = midnight(first.getTime(), -((first.getDay() - (sunday ? 0 : 1) + 7) % 7)), days = Array.from({ length: 42 }, (_, i) => midnight(begin, i)), end = midnight(begin, 42)
  const list = useMemo(() => eventsOf(cals, known, begin, end), [cals, known, begin, end]), on = (d: number) => list.filter(e => e.start < midnight(d, 1) && (e.end > d || e.start >= d)), chosen = picked >= begin && picked < end ? on(picked) : []
  const turn = (by: number) => { setOff(off + by); const d = new Date(first); d.setMonth(d.getMonth() + by); pick(off + by === 0 ? today : d.getTime()) }
  return <>
    <header className="turn"><IconButton label="Month before" onClick={() => turn(-1)}><ChevronLeft size={17} /></IconButton><button onClick={() => { setOff(0); pick(today) }}>{say(first.getTime(), { month: 'long', year: 'numeric' })}</button><IconButton label="Next month" onClick={() => turn(1)}><ChevronRight size={17} /></IconButton></header>
    <div className="grid">{days.slice(0, 7).map(d => <small key={d}>{say(d, { weekday: 'short' })}</small>)}{days.map(d => { const all = on(d); return (
      <button key={d} className={`${new Date(d).getMonth() === first.getMonth() ? '' : 'other'} ${d === today ? 'today' : ''}`} aria-pressed={d === picked} aria-label={`${say(d, { month: 'long', day: 'numeric' })}, ${all.length || 'no'} event${all.length === 1 ? '' : 's'}`} onClick={() => pick(d)}><span>{new Date(d).getDate()}</span><i>{all.slice(0, 3).map(e => <b key={e.id} style={{ '--h': e.hue } as any}>{e.title}</b>)}{all.length > 3 && <u>+{all.length - 3}</u>}</i></button>) })}</div>
    <section><h3>{heading(picked, now)}<small>{say(picked, { month: 'short', day: 'numeric' })}</small></h3>{chosen.length ? <ul>{chosen.map(e => <Row key={e.id} e={e} day={picked} now={now} />)}</ul> : <p className="dim">Nothing planned.</p>}</section>
  </>
}

function Add({ from, config, setConfig, small }: Part & { from: Provider[]; small?: boolean }) {
  const [kind, setKind] = useState<CalKind>('gcal'), p = from.find(f => f.kind === kind)!
  const [url, setUrl] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), cals = calsOf(config)
  async function add(e: FormEvent) {
    e.preventDefault()
    const at = calendarAt(url)
    if (!at) return setError(/^https?:|^webcal/i.test(url.trim()) ? `That isn’t the address of the calendar’s file. ${p.example}` : 'Paste the address here first.')
    if (cals.some(c => c.url === at.url)) return setError('This calendar is already here.')
    setBusy(true); setError('')
    try { const cal = await fetchCalendar(at.url); knownCalendar(at.url, cal); setConfig({ cals: [...cals, { url: at.url, name: (cal.name || `${from.find(f => f.kind === at.kind)!.name} Calendar`).slice(0, 60), hue: HUES.find(h => !cals.some(c => c.hue === h)) ?? 300 }] }); setUrl(''); if (small) toast('Calendar added.') } catch (err) { setError(errorText(err)) } finally { setBusy(false) }
  }
  return <form className="cal-add" onSubmit={e => void add(e)}>
    {!small && <h3>Connect a calendar</h3>}
    <Segmented label="Where it’s from" value={kind} onChange={k => { setKind(k); setError('') }} options={from.map(f => [f.kind, f.name])} />
    <ol>{p.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
    {/* It opens the calendar to whoever has it, so it's covered like a password. */}
    <input type="password" autoComplete="off" value={url} placeholder="Paste the address here" aria-label="Address of the calendar" onChange={e => { setUrl(e.target.value); setError('') }} />
    {error && <p className="error" role="alert">{error}</p>}
    <button className="btn primary" disabled={busy}>{busy ? 'Looking…' : 'Add calendar'}</button>
    <p className="dim">VoidSync only reads it. Your VoidSync server fetches it, as {p.name} doesn’t let web pages do that. The address is kept with your account and never shown to others, also on shared boards.</p>
  </form>
}
export function CalSettings({ config, setConfig, from }: Part & { from: Provider[] }) {
  const cals = calsOf(config), reminded = useReminded(), [adding, add] = useState(false), change = (url: string, patch: Partial<Cal>) => setConfig({ cals: cals.map(c => (c.url === url ? { ...c, ...patch } : c)) })
  return <>
    {cals.map(c => <div key={c.url} className="cal-one"><button type="button" aria-label="Another colour" title="Another colour" style={{ '--h': c.hue } as any} onClick={() => change(c.url, { hue: HUES[(HUES.indexOf(c.hue) + 1) % HUES.length] })} /><input defaultValue={c.name} maxLength={60} aria-label="Name" onBlur={e => { if (e.target.value.trim()) change(c.url, { name: e.target.value.trim() }) }} /><button type="button" className="btn" onClick={() => setConfig({ cals: cals.filter(x => x.url !== c.url) })}>Remove</button></div>)}
    {adding ? <Add from={from} config={config} setConfig={c => { setConfig(c); add(false) }} small /> : cals.length < 8 && <button type="button" className="btn" onClick={() => add(true)}>Add {cals.length ? 'another' : 'a'} calendar</button>}
    <label className="field"><span className="label">Remind me</span><select value={config.remind ?? 'off'} onChange={e => { if (e.target.value !== 'off') askToRemind(); setConfig({ remind: e.target.value }) }}><option value="off">Never</option><option value="0">When it starts</option><option value="10">10 minutes before</option><option value="30">30 minutes before</option><option value="60">1 hour before</option><option value="1440">1 day before</option></select></label>
    {(config.remind ?? 'off') !== 'off' && <p className="dim">{reminded}</p>}
    <label className="field"><span className="label">A week starts on</span><select value={config.sunday ? 'su' : 'mo'} onChange={e => setConfig({ sunday: e.target.value === 'su' })}><option value="mo">Monday</option><option value="su">Sunday</option></select></label>
  </>
}
