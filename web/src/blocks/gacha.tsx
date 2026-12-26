/** Gacha dailies: what's left to do today, when each game's day ends, and which events end soon. Games and arithmetic: lib/gacha.ts. */
import { useState, type FormEvent } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { CalendarClock, Check, ChevronDown, Plus, Search, X, Zap } from 'lucide-react'
import { IconButton, Segmented, spring } from '../components/ui.tsx'
import { dayEnds, energy, GAMES, isDone, listOf, open, resetAt, tasks, weekEnds, type Mine } from '../lib/gacha.ts'
import { HOYO, hoyo } from '../lib/games.ts'
import { usePolled } from '../lib/polled.ts'
import { askToRemind, useReminded } from '../lib/reminders.ts'
import { useNow } from '../lib/time.ts'
import type { BlockProps } from './registry.ts'
import './gacha.css'

const left = (ms: number) => { const m = Math.max(0, Math.ceil(ms / 60_000)), h = Math.floor(m / 60), d = Math.floor(h / 24); return d ? `${d} d ${h % 24} h` : h ? `${h} h ${m % 60} min` : `${m} min` }
const short = (name: string) => { const words = name.replace(/[^\p{L}\d ]/gu, ' ').split(/\s+/).filter(w => w && !/^(of|to|and)$/.test(w)); return words.length > 1 ? words.slice(0, 2).map(w => w[0]).join('') : name.slice(0, 2) }
const Badge = ({ id }: { id: string }) => <i className="game-badge" style={{ '--h': GAMES[id].hue } as any} aria-hidden>{short(GAMES[id].name)}</i>
type Part = Pick<BlockProps, 'config' | 'setConfig'>

export function View({ config, setConfig }: BlockProps) {
  const mine = listOf(config), now = useNow(), [picking, pick] = useState(!mine.length), [shown, show] = useState<string | null>(null)
  const change = (id: string, patch: Partial<Mine>) => setConfig({ mine: listOf(config).map(m => (m.id === id ? { ...m, ...patch } : m)) })
  const order = [...mine].sort((a, b) => Number(!open(a, now).length) - Number(!open(b, now).length) || dayEnds(a, now) - dayEnds(b, now)), todo = mine.reduce((n, m) => n + open(m, now).length, 0)
  const known = HOYO.filter(g => mine.some(m => m.id === g)), outside = usePolled(known.length ? `hoyo:${known}` : null, 60 * 60_000, () => hoyo(known))
  if (picking || !mine.length) return <Picker config={config} setConfig={setConfig} onDone={mine.length ? () => pick(false) : undefined} />
  const ending: Ending[] = mine.flatMap(m => [...(m.events ?? []).map(e => ({ ...e, game: m.id })), ...(outside.value?.[m.id] ?? []).filter(e => !m.skip?.includes(e.id)).map(e => ({ ...e, game: m.id, auto: true }))]).filter(e => e.end > now).sort((a, b) => a.end - b.end)
  return (
    <div className="gacha">
      <Segmented<'games' | 'events'> label="Page" value={config.tab === 'events' ? 'events' : 'games'} onChange={tab => setConfig({ tab })} options={[['games', todo ? `${todo} left today` : 'All done'], ['events', 'Events']]} />
      <div className="page scroll">
        {config.tab === 'events' ? <Events mine={mine} list={ending} error={outside.error} now={now} change={change} /> : <>
          <AnimatePresence initial={false}>{order.map(m => <GameCard key={m.id} m={m} now={now} wide={shown === m.id} onWide={() => show(shown === m.id ? null : m.id)} change={p => change(m.id, p)} />)}</AnimatePresence>
          <button className="add-game" onClick={() => pick(true)}><Plus size={16} />Add or remove games</button></>}
      </div>
    </div>
  )
}
function GameCard({ m, now, wide, onWide, change }: { m: Mine; now: number; wide: boolean; onWide: () => void; change: (p: Partial<Mine>) => void }) {
  const g = GAMES[m.id], todo = open(m, now), end = dayEnds(m, now), e = energy(m, now), soon = !!todo.length && end - now < 3 * 3_600_000
  const tick = (which: 'daily' | 'weekly', t: string) => { const key = `${which}:${t}`, { [key]: was, ...rest } = m.done ?? {}; change({ done: isDone(m, which, t, now) ? rest : { ...rest, [key]: Date.now() } }) }
  const all = () => { const at = Date.now(); change({ done: { ...m.done, ...Object.fromEntries(tasks(m, 'daily').map(t => [`daily:${t}`, todo.length ? at : 0])) } }) }
  const line = (which: 'daily' | 'weekly') => <div className="ticks">{tasks(m, which).map(t => { const on = isDone(m, which, t, now); return <button key={t} className={on ? 'on' : ''} aria-pressed={on} onClick={() => tick(which, t)}><i>{on && <Check size={11} strokeWidth={3.5} />}</i>{t}</button> })}</div>
  return (
    <motion.section layout="position" transition={spring} initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className={`game ${todo.length ? '' : 'finished'}`} style={{ '--h': g.hue } as any}>
      <header><Badge id={m.id} /><button className="name" aria-expanded={wide} onClick={onWide}><b>{g.name}</b><small className={soon ? 'soon' : ''}>{todo.length ? `${left(end - now)} left` : `New day in ${left(end - now)}`}{e && <span><Zap size={11} />{e.v}</span>}</small></button>
        <button className={`all ${todo.length ? '' : 'on'}`} aria-label={todo.length ? `All done in ${g.name}` : 'Not done after all'} onClick={all}><Check size={17} strokeWidth={2.6} /></button>
        <IconButton label={wide ? 'Show less' : 'Show more'} aria-expanded={wide} onClick={onWide}><ChevronDown size={16} /></IconButton></header>
      {(wide || !!todo.length) && line('daily')}
      {wide && <><h4>This week <small>{left(weekEnds(m, now) - now)} left</small></h4>{line('weekly')}{g.energy && <Energy m={m} now={now} change={change} />}<Clock m={m} change={change} /></>}
    </motion.section>
  )
}
function Energy({ m, now, change }: { m: Mine; now: number; change: (p: Partial<Mine>) => void }) {
  const [name, max] = GAMES[m.id].energy!, e = energy(m, now), [text, setText] = useState('')
  return <form className="energy" onSubmit={ev => { ev.preventDefault(); const v = Math.floor(Number(text)); if (text && v >= 0 && v <= 9999) { change({ energy: { v, at: Date.now() } }); setText('') } }}>
    <div className="bar" style={{ '--p': e ? Math.min(1, e.v / max) : 0 } as any}><i /></div><label><span>{name}{e && <small>{e.v >= max ? ' is full' : ` is full at ${new Date(e.full).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' })}`}</small>}</span><input inputMode="numeric" value={text} placeholder={e ? `${e.v} / ${max}` : `How much now? / ${max}`} onChange={ev => setText(ev.target.value.replace(/\D/g, ''))} /></label></form>
}
/** Its server, and the reset in the time of whoever looks. */
function Clock({ m, change }: { m: Mine; change: (p: Partial<Mine>) => void }) {
  const g = GAMES[m.id], servers = Object.keys(g.servers), at = resetAt(m), d = new Date(); d.setUTCHours(0, at, 0, 0)
  const here = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  const set = (v: string) => { const [h, min] = v.split(':').map(Number); if (h >= 0) { const t = new Date(); t.setHours(h, min, 0, 0); change({ at: t.getUTCHours() * 60 + t.getUTCMinutes() }) } }
  return <div className="when">
    {servers.length > 1 && <select aria-label="Server" value={g.servers[m.server] === undefined ? servers[0] : m.server} onChange={e => change({ server: e.target.value, at: undefined })}>{servers.map(s => <option key={s}>{s}</option>)}</select>}
    <label>New day at<input type="time" value={here} onChange={e => set(e.target.value)} /></label>
    {g.unsure && m.at === undefined && <p>VoidSync isn’t sure about this time. Compare it with the game.<button className="btn" onClick={() => change({ at })}>It’s right</button></p>}
  </div>
}

interface Ending { id: string; name: string; start?: number; end: number; game: string; banner?: boolean; /** From outside, see lib/games.ts. */ auto?: true }
function Events({ mine, list, error, now, change }: { mine: Mine[]; error?: string; list: Ending[]; now: number; change: (id: string, p: Partial<Mine>) => void }) {
  const [adding, add] = useState(false), [name, setName] = useState(''), [game, setGame] = useState(mine[0].id), [day, setDay] = useState('')
  function save(e: FormEvent) {
    e.preventDefault()
    const m = mine.find(x => x.id === game)!, end = new Date(`${day}T23:59`).getTime()
    if (!name.trim() || !(end > now)) return
    change(game, { events: [...(m.events ?? []).filter(x => x.end > now), { id: `${Date.now().toString(36)}`, name: name.trim(), end }] })
    add(false); setName('')
  }
  return <>
    {error && !list.length && <p className="none dim">{error}</p>}
    {!list.length && !adding && <p className="none dim">Write down banners and events you don’t want to miss. The ones ending first are on top.</p>}
    <ul className="events">{list.map(e => <li key={`${e.game}${e.id}`} className={e.end - now < 2 * 86_400_000 ? 'soon' : ''}><Badge id={e.game} /><span><b>{e.name}</b><small>{e.banner ? 'Banner, ' : ''}{e.start && e.start > now ? `begins in ${left(e.start - now)}` : e.auto ? `${e.end - now > 86_400_000 ? `${Math.floor((e.end - now) / 86_400_000)} d` : 'less than a day'} left` : `${left(e.end - now)} left`}</small></span>
      <IconButton label={e.auto ? 'Hide' : 'Remove'} onClick={() => change(e.game, e.auto ? { skip: [...(mine.find(m => m.id === e.game)!.skip ?? []).slice(-60), e.id] } : { events: mine.find(m => m.id === e.game)!.events!.filter(x => x.id !== e.id) })}><X size={14} /></IconButton></li>)}</ul>
    {adding ? <form className="new-event" onSubmit={save}><input autoFocus maxLength={80} placeholder="A banner or event" aria-label="Name" value={name} onChange={e => setName(e.target.value)} />
      <select aria-label="Game" value={game} onChange={e => setGame(e.target.value)}>{mine.map(m => <option key={m.id} value={m.id}>{GAMES[m.id].name}</option>)}</select>
      <label>Ends on<input type="date" required max="9999-12-31" value={day} onChange={e => setDay(e.target.value)} /></label><div className="row"><button className="btn primary">Add</button><button type="button" className="btn" onClick={() => add(false)}>Cancel</button></div></form>
      : <button className="add-game" onClick={() => add(true)}><CalendarClock size={16} />Add a banner or event</button>}
    {list.some(e => e.auto) && <p className="none dim">Genshin, Star Rail and Zenless fill in by themselves, with help from the fan project <a href="https://github.com/torikushiii/hoyoverse-api" target="_blank" rel="noreferrer">api.ennead.cc</a>. Others you add yourself.</p>}
  </>
}
function Picker({ config, setConfig, onDone }: Part & { onDone?: () => void }) {
  const [q, setQ] = useState(''), mine = listOf(config), word = q.trim().toLowerCase()
  const flip = (id: string) => setConfig({ mine: mine.some(m => m.id === id) ? mine.filter(m => m.id !== id) : [...mine, { id, server: guessServer(Object.keys(GAMES[id].servers)) }] })
  return <div className="gacha"><div className="find"><Search size={15} /><input value={q} placeholder="Which games do you play?" aria-label="Search games" onChange={e => setQ(e.target.value)} />{onDone && <button className="btn primary" onClick={onDone}>Done</button>}</div>
    <div className="page scroll"><div className="shelf">{Object.entries(GAMES).filter(([, g]) => g.name.toLowerCase().includes(word)).map(([id, g]) => { const on = mine.some(m => m.id === id); return <button key={id} aria-pressed={on} className={on ? 'on' : ''} onClick={() => flip(id)}><Badge id={id} /><b>{g.name}</b>{on && <Check size={15} strokeWidth={3} />}</button> })}</div></div></div>
}
/** By where this computer is. */
function guessServer(servers: string[]) {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone, part = zone.startsWith('America/') ? 'America' : /^(Asia|Australia|Pacific)\//.test(zone) ? 'Asia' : 'Europe'
  return servers.find(s => s.includes(part)) ?? servers[0]
}

export function Settings({ config, setConfig }: BlockProps) {
  const reminded = useReminded(), mine = listOf(config)
  return <>
    <label className="field"><span className="label">Remind me when dailies are still open</span><select value={config.remind ?? 'off'} onChange={e => { if (e.target.value !== 'off') askToRemind(); setConfig({ remind: e.target.value }) }}>
      <option value="off">Never</option><option value="60">1 hour before the day ends</option><option value="180">3 hours before</option><option value="360">6 hours before</option></select></label>
    {(config.remind ?? 'off') !== 'off' && <p className="dim">Also when energy is full, where you entered it. {reminded}</p>}
    {mine.map(m => <Tasks key={m.id} m={m} change={p => setConfig({ mine: mine.map(x => (x.id === m.id ? { ...x, ...p } : x)) })} />)}
  </>
}
/** One line for each thing to do. */
function Tasks({ m, change }: { m: Mine; change: (p: Partial<Mine>) => void }) {
  const lines = (s: string) => [...new Set(s.split('\n').map(l => l.trim().slice(0, 40)).filter(Boolean))].slice(0, 12)
  const box = (which: 'daily' | 'weekly', label: string) => <label className="field"><span className="label">{label}</span><textarea rows={3} defaultValue={tasks(m, which).join('\n')} onBlur={e => { const l = lines(e.target.value); if (l.join() !== tasks(m, which).join()) change({ [which]: l.length ? l : undefined }) }} /></label>
  return <details className="gacha-tasks"><summary>{GAMES[m.id].name}</summary>{box('daily', 'Every day, one per line')}{box('weekly', 'Every week, one per line')}</details>
}
