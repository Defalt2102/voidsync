/** Focus: a stretch of time without any notification, alone or along with friends, who see a purple mark on your picture. */
import { useEffect, useState } from 'react'
import { BellOff, Target, UserPlus } from 'lucide-react'
import type { Friend, User } from '../../../shared/types.ts'
import { Named } from '../components/flair/Named.tsx'
import { Avatar, Segmented } from '../components/ui.tsx'
import { focusWith, needCrew, startFocus, stopFocus, timeOf, useCrew } from '../state/focus.ts'
import { useSession } from '../state/session.ts'
import { called, useSocial } from '../state/social.ts'
import { PickFriends } from './chat/PickFriends.tsx'
import { useTick } from './countdown.tsx'
import type { BlockProps } from './registry.ts'
import './focus.css'

type Length = '25' | '50' | '90' | 'own'
const two = (n: number) => String(n).padStart(2, '0')
/** The next time the clock says this, today or tomorrow. */
function next(clock: string) {
  const [h, m] = clock.split(':').map(Number), d = new Date()
  d.setHours(h, m, 0, 0)
  if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1)
  return d.getTime()
}
const inAnHour = () => { const d = new Date(Date.now() + 3600_000); return `${two(d.getHours())}:${two(d.getMinutes())}` }

export function View({ config, setConfig }: BlockProps) {
  const mine = useSession(s => s.me!.focus), friends = useSocial(s => s.friends)
  const others = friends.filter(f => f.focus && f.focus.group !== mine?.group)
  return (
    <div className="scroll focus-time">
      {mine ? <Running friends={friends} /> : <Start friends={friends} length={config.length ?? '25'} onLength={length => setConfig({ length })} />}
      {others.length > 0 && <section><h3>{mine ? 'Also focusing' : 'Focusing now'}</h3>{others.map(f => <Person key={f.id} u={f} line={`${f.focus!.text ? `${f.focus!.text}, until` : 'Until'} ${timeOf(f.focus!.until)}`}>
        <button type="button" className="btn" onClick={() => void focusWith(f.id)}>Focus along</button></Person>)}</section>}
    </div>
  )
}
const Person = ({ u, line, children }: { u: User; line: string; children?: React.ReactNode }) => { const online = useSocial(s => s.online.includes(u.id)); return <div className="person"><Avatar user={u} online={online} size={34} /><span><b><Named user={u} name={called(u)} /></b><small title={line}>{line}</small></span>{children}</div> }

function Start({ friends, length, onLength }: { friends: Friend[]; length: Length; onLength: (l: Length) => void }) {
  const [clock, setClock] = useState(inAnHour), [text, setText] = useState(''), [ask, setAsk] = useState<number[]>([]), [picking, setPicking] = useState(false), [busy, setBusy] = useState(false)
  const start = async () => { setBusy(true); await startFocus(length === 'own' ? next(clock) : Date.now() + Number(length) * 60_000, text.trim(), ask.filter(id => friends.some(f => f.id === id))); setBusy(false) }
  return (
    <form className="start" onSubmit={e => { e.preventDefault(); void start() }}>
      <Segmented<Length> label="How long" value={length} options={[['25', '25 min'], ['50', '50 min'], ['90', '90 min'], ['own', 'Until']]} onChange={onLength} />
      {length === 'own' && <label className="until">Focus until<input type="time" required value={clock} onChange={e => setClock(e.target.value)} /></label>}
      <input value={text} maxLength={80} placeholder="What are you working on? (optional)" aria-label="What you’re working on" onChange={e => setText(e.target.value)} />
      {friends.length > 0 && (picking ? <Asking friends={friends} picked={ask} onChange={setAsk} /> : <button type="button" className="btn ghost" onClick={() => setPicking(true)}><UserPlus size={16} />Ask friends along</button>)}
      <button className="btn primary big" disabled={busy || (length === 'own' && !clock)}><Target size={18} />{ask.length ? `Start and ask ${ask.length}` : 'Start focusing'}</button>
      <p className="dim hush"><BellOff size={15} />Until then nothing makes a sound or pops up. It all waits under your bell, and friends see that you’re focusing.</p>
    </form>
  )
}
const Asking = (p: { friends: Friend[]; picked: number[]; onChange: (ids: number[]) => void }) => <div className="ask"><PickFriends {...p} /></div>

function Running({ friends }: { friends: Friend[] }) {
  const mine = useSession(s => s.me!.focus)!, now = useTick(), left = Math.max(0, Math.ceil((mine.until - now) / 1000)), h = Math.floor(left / 3600), m = Math.floor(left / 60) % 60
  const [text, setText] = useState(mine.text), [asking, setAsking] = useState(false), [ask, setAsk] = useState<number[]>([])
  const { here, asked } = useCrew(), free = friends.filter(f => f.focus?.group !== mine.group)
  useEffect(needCrew, [])
  useEffect(() => setText(mine.text), [mine.text])
  const save = () => { if (text.trim() !== mine.text) void startFocus(mine.until, text.trim()) }
  return <>
    <div className="clock"><strong role="timer">{h > 0 && `${h}:`}{h > 0 ? two(m) : m}:{two(left % 60)}</strong><span>Until {timeOf(mine.until)}. Nothing disturbs you.</span></div>
    <section className="crew"><h3>Focusing with you{here.length > 0 && <span>{here.length}</span>}</h3>
      {here.filter(u => u.focus).map(u => <Person key={u.id} u={u} line={`${u.focus!.text ? `${u.focus!.text}, until` : 'Until'} ${timeOf(u.focus!.until)}`} />)}
      {asked.map(u => <div key={u.id} className="waits"><Person u={u} line="Asked, not here yet" /></div>)}
      {!here.length && !asked.length && <p className="dim">Nobody yet. Ask friends along, they can also join by themselves.</p>}</section>
    <input value={text} maxLength={80} placeholder="What are you working on?" aria-label="What you’re working on" onChange={e => setText(e.target.value)} onBlur={save} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur() }} />
    {asking && <Asking friends={free} picked={ask} onChange={setAsk} />}
    <div className="row">
      {asking ? <button type="button" className="btn primary" disabled={!ask.length} onClick={() => void startFocus(mine.until, text.trim(), ask).then(done => { if (done) { setAsking(false); setAsk([]) } })}>Ask them</button>
        : free.length > 0 && <button type="button" className="btn" onClick={() => setAsking(true)}><UserPlus size={16} />Ask friends along</button>}
      <button type="button" className="btn" onClick={() => void stopFocus()}>Stop focusing</button>
    </div>
  </>
}

export function Settings() {
  return <p className="dim">While you focus, VoidSync sends no sounds, pop-ups, reminders or notifications to any of your devices. Friends see a purple mark on your picture, and your text if you wrote one.</p>
}
