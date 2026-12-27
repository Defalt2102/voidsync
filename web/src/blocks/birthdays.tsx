/** Birthdays of friends and people you share chats with: a calendar, who's next, and your own. */
import { useEffect, useState } from 'react'
import { Cake, ChevronLeft, ChevronRight, LockKeyhole, MessageCircle, Bell, Pencil, Plus } from 'lucide-react'
import type { Birthday } from '../../../shared/types.ts'
import { IconButton, Avatar, Segmented } from '../components/ui.tsx'
import { dayName, OwnBirthday, PickDay } from '../components/You.tsx'
import { api, errorText } from '../lib/api.ts'
import { useCompanion } from '../lib/companion.ts'
import { canRemind } from '../lib/reminding.ts'
import { useReminded } from '../lib/reminders.ts'
import { canPush, pushOn, usePush } from '../state/push.ts'
import { useNow } from '../lib/time.ts'
import { daysTo, needBirthdays, useBirthdays } from '../state/birthdays.ts'
import { showChat } from '../state/board.ts'
import { useSession } from '../state/session.ts'
import { called, openDm, useSocial } from '../state/social.ts'
import { toast } from '../state/ui.ts'
import { fits, MANY } from '../lib/crowd.ts'
import { Seek } from './chat/Seek.tsx'
import { Named } from '../components/flair/Named.tsx'
import type { BlockProps } from './registry.ts'
import './birthdays.css'

const until = (n: number) => (!n ? 'Today' : n === 1 ? 'Tomorrow' : n < 14 ? `In ${n} days` : n < 60 ? `In ${Math.round(n / 7)} weeks` : `In ${Math.round(n / 30.4)} months`)
/** One for yourself: someone who isn't on VoidSync. */
function Entry({ b, onDone }: { b?: Birthday; onDone: () => void }) {
  const now = new Date(), [name, setName] = useState(b?.user.displayName ?? ''), [day, setDay] = useState(b?.day ?? `${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const run = (job: Promise<unknown>) => { setBusy(true); setError(''); job.then(onDone, e => { setError(errorText(e)); setBusy(false) }) }
  return (
    <form className="entry" onSubmit={e => { e.preventDefault(); run(b ? api('PUT', `/birthdays/${b.own}`, { name, day }) : api('POST', '/birthdays', { name, day })) }} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onDone() } }}>
      <input autoFocus value={name} maxLength={40} placeholder="Name" aria-label="Name" onChange={e => setName(e.target.value)} />
      <PickDay value={day} onChange={setDay} />
      <div className="row"><button className="btn primary" disabled={busy || !name.trim()}>Save</button><button type="button" className="btn" onClick={onDone}>Cancel</button>{b && <button type="button" className="btn ghost" disabled={busy} onClick={() => run(api('DELETE', `/birthdays/${b.own}`))}>Remove</button>}</div>
      {error ? <p className="error" role="alert">{error}</p> : <small>Only you see this one. The other person isn’t told.</small>}
    </form>
  )
}
export function View({ config }: BlockProps) {
  const { list, loaded } = useBirthdays(), me = useSession(s => s.me!), now = useNow(), friends = useSocial(s => s.friends), [off, setOff] = useState(0), [open, setOpen] = useState(false), [entry, setEntry] = useState<number | 'new' | null>(null), [q, setQ] = useState(''), version = useCompanion(s => s.version), push = usePush(s => s.on)
  useEffect(needBirthdays, [])
  if (!loaded) return null
  const next = list.map(b => ({ ...b, days: daysTo(b.day, now) })).sort((a, b) => a.days - b.days), party = next.filter(b => !b.days), rest = next.filter(b => b.days && b.user.id !== me.id)
  const first = new Date(now); first.setDate(1); first.setMonth(first.getMonth() + off)
  const year = first.getFullYear(), month = first.getMonth(), lead = (first.getDay() + 6) % 7, length = new Date(year, month + 1, 0).getDate(), on = (d: number) => list.filter(b => +b.day.slice(0, 2) === month + 1 && (+b.day.slice(3) === d || (b.day === '02-29' && length === 28 && d === 28)))
  const write = (b: Birthday) => void openDm(b.user.id).then(showChat, e => toast(errorText(e))), name = (b: Birthday) => (b.user.id === me.id ? 'You' : called(b.user))
  return (
    <div className="birthdays scroll">
      {party.length > 0 && <div className="party">{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ '--i': i } as any} />)}
        {party.map(b => <div key={b.user.id}><Avatar user={b.user} size={52} /><span><b>{b.user.id === me.id ? 'Happy birthday!' : `It’s ${called(b.user)}’s birthday`}</b><small>{b.user.id === me.id ? 'Have a lovely day.' : b.own ? 'Only you see this one.' : 'Time for a message.'}</small></span>{b.own && <IconButton label={`Edit ${b.user.displayName}`} onClick={() => setEntry(b.own!)}><Pencil size={15} /></IconButton>}{friends.some(f => f.id === b.user.id) && <button type="button" className="btn primary" onClick={() => write(b)}><MessageCircle size={15} />Write</button>}</div>)}</div>}
      {party.filter(b => b.own && b.own === entry).map(b => <Entry key={b.own} b={b} onDone={() => setEntry(null)} />)}
      <section className="month"><header><IconButton label="Previous month" onClick={() => setOff(off - 1)}><ChevronLeft size={17} /></IconButton><button type="button" title="Back to today" onClick={() => setOff(0)}><b>{first.toLocaleDateString('en', { month: 'long' })}</b>{off !== 0 && ` ${year}`}</button><IconButton label="Next month" onClick={() => setOff(off + 1)}><ChevronRight size={17} /></IconButton></header>
        <div className="days">{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <small key={i}>{d}</small>)}{Array.from({ length: lead }, (_, i) => <span key={`x${i}`} />)}
          {Array.from({ length }, (_, i) => { const who = on(i + 1), today = !off && new Date(now).getDate() === i + 1; return <span key={i} className={`${today ? 'today' : ''} ${who.length ? 'some' : ''}`} title={who.map(name).join(', ') || undefined}>{who.length ? <><Avatar user={who[0].user} size={26} />{who.length > 1 && <em>+{who.length - 1}</em>}</> : i + 1}</span> })}</div></section>
      {rest.length > 0 && <section><h3>Coming up</h3>{rest.length > MANY && <Seek value={q} onChange={setQ} label="Search birthdays" />}{rest.filter(b => fits(q, called(b.user))).map(b => entry === b.own && b.own ? <Entry key={b.user.id} b={b} onDone={() => setEntry(null)} /> : <article key={b.user.id} className={b.days < 8 ? 'near' : ''}><Avatar user={b.user} size={34} /><span><b><Named user={b.user} name={called(b.user)} /></b><small>{dayName(b.day)}{b.own && <LockKeyhole size={12} aria-label="Only you see this" />}</small></span><em>{until(b.days)}</em>{b.own && <IconButton label={`Edit ${b.user.displayName}`} onClick={() => setEntry(b.own!)}><Pencil size={15} /></IconButton>}</article>)}</section>}
      {!rest.length && !party.length && <p className="dim none">Nobody you know has entered a birthday yet. Friends and people you share a chat with can do that here or in their profile. For everyone else, add one yourself.</p>}
      {entry === 'new' ? <Entry onDone={() => setEntry(null)} /> : <button type="button" className="btn add-one" onClick={() => setEntry('new')}><Plus size={16} />Add a birthday</button>}
      <section className="mine">{me.birthday && !open ? <button type="button" className="btn ghost" onClick={() => setOpen(true)}><Cake size={15} />Yours is on {dayName(me.birthday)}</button> : <OwnBirthday />}</section>
      {(config.remind ?? 'day') !== 'off' && !canRemind(version) && !push && canPush() && Notification.permission !== 'denied' && <button type="button" className="btn ghost no-companion" onClick={() => void pushOn().then(wrong => { if (wrong) toast(wrong) })}><Bell size={15} /><span>Turn on notifications to be reminded even while VoidSync is closed.</span></button>}
    </div>
  )
}
export function Settings({ block, config, setConfig }: BlockProps) {
  const reminded = useReminded()
  return <>
    <div className="field"><span className="label">Remind me at 9 in the morning</span><Segmented label={`Remind ${block.id}`} value={config.remind ?? 'day'} onChange={remind => setConfig({ remind })} options={[['off', 'Never'], ['day', 'On the day'], ['both', 'Also the day before']]} />
      <small>{reminded}</small></div>
    <OwnBirthday />
  </>
}
