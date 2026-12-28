/** Circles of friends: sorting them, and which ones see your activity. */
import { useEffect, useState } from 'react'
import { ArrowLeft, CircleDashed, Pencil, Plus, Trash2 } from 'lucide-react'
import type { Circle, Friend } from '../../../shared/types.ts'
import { PickFriends } from '../blocks/chat/PickFriends.tsx'
import type { Item } from '../lib/menu.ts'
import { addCircle, changeCircle, dropCircle, needCircles, shareTo, useCircles } from '../state/circles.ts'
import { useSession } from '../state/session.ts'
import { useSocial } from '../state/social.ts'
import { openProfile } from '../state/ui.ts'
import { IconButton, Segmented } from './ui.tsx'
import './circles.css'

const count = (n: number) => `${n} ${n === 1 ? 'friend' : 'friends'}`
/** Making and filling them. */
export function CircleList() {
  const { list, loaded } = useCircles(), friends = useSocial(s => s.friends), [at, setAt] = useState<number | null>(null), [name, setName] = useState(''), now = list.find(c => c.id === at)
  useEffect(needCircles, [])
  if (now) return <OneCircle circle={now} onBack={() => setAt(null)} />
  const add = async () => { const c = await addCircle(name.trim()); if (c) { setName(''); setAt(c.id) } }
  return (
    <section className="accounts circles"><h3>Circles of friends</h3>
      <p className="dim">Sort friends into circles, such as close friends or people from a game. Nobody but you sees them.</p>
      {list.length > 0 && <ul>{list.map(c => <li key={c.id}><button type="button" onClick={() => setAt(c.id)}><CircleDashed size={18} /><span><b>{c.name}</b><small>{count(c.people.length)}</small></span><Pencil size={15} /></button></li>)}</ul>}
      {friends.length ? <form className="row" onSubmit={e => { e.preventDefault(); void add() }}><input value={name} maxLength={30} placeholder="Close friends" aria-label="Name of a new circle" onChange={e => setName(e.target.value)} /><button className="btn" disabled={!name.trim() || !loaded}><Plus size={16} />New circle</button></form>
        : <small>Add a friend first, then you can sort them.</small>}
    </section>
  )
}
function OneCircle({ circle, onBack }: { circle: Circle; onBack: () => void }) {
  const friends = useSocial(s => s.friends), [sure, setSure] = useState(false)
  return (
    <section className="accounts circles">
      <div className="row"><IconButton label="All circles" onClick={onBack}><ArrowLeft size={17} /></IconButton><input key={circle.name} defaultValue={circle.name} maxLength={30} aria-label="Name of the circle" onBlur={e => { const name = e.target.value.trim(); if (name && name !== circle.name) void changeCircle(circle.id, { name }) }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
        <IconButton label="Delete this circle" onClick={() => setSure(true)}><Trash2 size={16} /></IconButton></div>
      {sure && <div className="field" role="alert"><span>Delete this circle? Your friends stay.</span><div className="row"><button type="button" className="btn danger" autoFocus onClick={() => { onBack(); void dropCircle(circle.id) }}>Delete</button><button type="button" className="btn" onClick={() => setSure(false)}>Keep</button></div></div>}
      <PickFriends friends={friends} picked={circle.people} onChange={people => { useCircles.setState(s => ({ list: s.list.map(c => (c.id === circle.id ? { ...c, people } : c)) })); void changeCircle(circle.id, { people }) }} />
    </section>
  )
}
/** Who sees what's shared: below the switches for that. */
export function Audience() {
  const { list, loaded } = useCircles(), to = useSession(s => s.me!.sharesTo), friends = useSocial(s => s.friends), seen = friends.filter(f => list.some(c => to?.includes(c.id) && c.people.includes(f.id))).length
  useEffect(needCircles, [])
  return (
    <div className="field circles"><span className="label">Who sees what you save, watch and finish</span>
      <Segmented<'all' | 'some'> label="Who sees your activity" value={to ? 'some' : 'all'} options={[['all', 'All friends'], ['some', 'Only some circles']]} onChange={v => void shareTo(v === 'all' ? null : list.slice(0, 1).map(c => c.id))} />
      {to && loaded && (list.length ? <><div className="which" role="group" aria-label="Circles that see it">{list.map(c => { const on = to.includes(c.id); return <button key={c.id} type="button" aria-pressed={on} onClick={() => void shareTo(on ? to.filter(x => x !== c.id) : [...to, c.id])}>{c.name}</button> })}</div>
        <small>{seen ? `${count(seen)} can see it. ` : 'Nobody sees it right now. '}Everyone else loses what was there before too.</small></> : <small>Nobody sees it until you make a circle and choose it here.</small>)}
      {to && !list.length && loaded && <button type="button" className="btn" onClick={() => openProfile('privacy')}>Make a circle</button>}
    </div>
  )
}
/** For the menu of a friend. */
export const circleItem = (f: Friend): Item | false => {
  const { list } = useCircles.getState()
  return { label: 'Circles', icon: CircleDashed, more: [...list.map((c): Item => { const on = c.people.includes(f.id); return { label: on ? `${c.name} (in it)` : c.name, icon: CircleDashed, run: () => changeCircle(c.id, { people: on ? c.people.filter(x => x !== f.id) : [...c.people, f.id] }) } }), { label: list.length ? 'Manage circles' : 'Make your first circle', icon: Pencil, run: () => openProfile('privacy') }] }
}
/** Narrows the friends list down. Only there once there are circles. */
export function CircleChips({ value, onChange }: { value: number | null; onChange: (id: number | null) => void }) {
  const { list } = useCircles()
  useEffect(needCircles, [])
  if (!list.length) return null
  return <div className="circles which" role="group" aria-label="Circles"><button type="button" aria-pressed={value === null} onClick={() => onChange(null)}>All</button>{list.map(c => <button key={c.id} type="button" aria-pressed={value === c.id} onClick={() => onChange(value === c.id ? null : c.id)}>{c.name}</button>)}<IconButton label="Manage circles" onClick={() => openProfile('privacy')}><Pencil size={14} /></IconButton></div>
}
