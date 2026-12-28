/** What checklists, watchrooms and the like have in common: starting or joining one, its header, and sharing it by code or in a chat. */
import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Check, ChevronRight, Copy, RefreshCw, UserPlus, type LucideIcon } from 'lucide-react'
import type { Joint, Outgoing } from '../../../shared/types.ts'
import { api, errorText } from '../lib/api.ts'
import { useSeeing, useSeen } from '../lib/seeing.ts'
import { copyText } from '../lib/save.ts'
import { useSession } from '../state/session.ts'
import { fits, MANY } from '../lib/crowd.ts'
import { Seek } from '../blocks/chat/Seek.tsx'
import { called, recent, sendMessage, titleOf, useSocial, writable } from '../state/social.ts'
import { toast } from '../state/ui.ts'
import { Named } from './flair/Named.tsx'
import { Avatar, IconButton } from './ui.tsx'
import './joint.css'

export interface Kit<T extends Joint> {
  noun: string; /** Under /api. */ path: string; example: string; icon: LucideIcon
  detail: (it: T) => string
  create: (name: string) => Promise<number>; join: (code: string) => Promise<number>; outgoing: (id: number) => Outgoing
  /** What the code is for, if not a block. */ how?: string
  /** Its owner may end it for everyone: what that's called, and what it means. */ closable?: { button: string; yes: string; what: string }
}
/** Something about the whole. The new version arrives as an event. */
async function call(method: string, path: string, body?: unknown) { try { await api(method, `/${path}`, body) } catch (e) { toast(errorText(e)) } }

/** Which one a block shows: a new one, a friend's by code, or one you already have. */
export function Start<T extends Joint>({ kit, mine, gone, current, onPick }: { kit: Kit<T>; mine: Record<number, T>; gone?: boolean; current?: number; onPick: (id: number) => void }) {
  const [name, setName] = useState(''), [code, setCode] = useState(''), [error, setError] = useState('')
  const others = Object.values(mine).filter(l => l.id !== current), Icon = kit.icon, id = kit.path
  const run = (job: () => Promise<number>) => (e: FormEvent) => { e.preventDefault(); setError(''); job().then(onPick, e => setError(errorText(e))) }
  return <>
    {gone && <p className="dim">This {kit.noun} was deleted, or you’re not part of it anymore.</p>}
    <form className="field joint-start" onSubmit={run(() => kit.create(name))}>
      <label className="label" htmlFor={`${id}-name`}>New {kit.noun}</label>
      <div className="row"><input id={`${id}-name`} className="grow" value={name} maxLength={60} placeholder={kit.example} onChange={e => setName(e.target.value)} /><button className="btn primary" disabled={!name.trim()}>Create</button></div></form>
    <form className="field joint-start" onSubmit={run(() => kit.join(code))}>
      <label className="label" htmlFor={`${id}-code`}>Join with a code</label>
      <div className="row"><input id={`${id}-code`} className="grow code" value={code} maxLength={12} placeholder="ABCD-2345" autoComplete="off" spellCheck={false} onChange={e => setCode(e.target.value.toUpperCase())} /><button className="btn" disabled={code.replace(/[^A-Z0-9]/g, '').length !== 8}>Join</button></div></form>
    {error && <p className="error" role="alert">{error}</p>}
    {others.length > 0 && <div className="field"><span className="label">Your {kit.noun}s</span>
      {others.map(l => <button key={l.id} type="button" className="btn pick-list" onClick={() => onPick(l.id)}><Icon size={16} /><span>{l.name}</span><small>{kit.detail(l)}</small></button>)}</div>}
  </>
}

/** The block's settings: another one, or leaving this one. */
export function Manage<T extends Joint>({ kit, mine, id, onPick }: { kit: Kit<T>; mine: Record<number, T>; id: number; onPick: (id: number) => void }) {
  const me = useSession(s => s.me)!, [sure, setSure] = useState<'leave' | 'close' | null>(null), it = mine[id]
  if (!it) return null
  const last = it.members.length === 1, close = kit.closable && !last && it.ownerId === me.id
  return <>
    <Start kit={kit} mine={mine} current={id} onPick={onPick} />
    <div className="field"><span className="label">{it.name}</span>
      {sure ? <div className="row"><button className="btn danger" onClick={() => void call('DELETE', sure === 'close' ? `${kit.path}/${id}` : `${kit.path}/${id}/members/${me.id}`)}>{sure === 'close' ? kit.closable!.yes : last ? 'Delete for good' : 'Leave'}</button><button className="btn" onClick={() => setSure(null)}>Keep it</button></div>
        : <div className="row wrap"><button className="btn" onClick={() => setSure('leave')}>{last ? 'Delete' : 'Leave'} this {kit.noun}</button>{close && <button className="btn danger" onClick={() => setSure('close')}>{kit.closable!.button}</button>}</div>}
      {sure === 'close' ? <small>This {kit.noun} ends for all {it.members.length} people. {kit.closable!.what} It can’t be brought back.</small> : <small>Removing the block keeps the {kit.noun}. You can pick it again in a new block.</small>}</div>
  </>
}

/** Its name, which anyone on it can change. */
export function Name<T extends Joint>({ kit, it }: { kit: Kit<T>; it: T }) {
  const [draft, setDraft] = useState<string | null>(null)
  return <input className="name" value={draft ?? it.name} maxLength={60} aria-label={`Name of the ${kit.noun}`} onChange={e => setDraft(e.target.value)}
    onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
    onBlur={() => { if (draft?.trim() && draft.trim() !== it.name) void call('PATCH', `${kit.path}/${it.id}`, { name: draft }); setDraft(null) }} />
}
/** Its name, who has it in view right now (or `faces`, where that's not what matters), buttons, and Share. */
export function Head<T extends Joint>({ kit, it, share, onShare, faces, children }: { kit: Kit<T>; it: T; share: boolean; onShare: (on: boolean) => void; faces?: { title: string; users: Joint['members'] }; children?: ReactNode }) {
  const el = useRef<HTMLElement>(null), seen = useSeeing(`${kit.path}:${it.id}`, el), now = it.members.filter(m => seen.includes(m.id))
  const { users, title } = faces ?? { users: now, title: `Here now: ${now.map(called).join(', ')}` }
  return (
    <header ref={el}>
      <Name kit={kit} it={it} />
      {it.members.length > 1 && users.length > 0 && <span className="faces" title={title}>{users.slice(0, 4).map(m => <Avatar key={m.id} user={m} size={24} />)}{users.length > 4 && <small>+{users.length - 4}</small>}</span>}
      {children}
      <button type="button" className={`btn ghost ${share ? 'on' : ''}`} aria-expanded={share} onClick={() => onShare(!share)}><UserPlus size={16} />Share</button>
    </header>
  )
}

/** The code, your chats, and who's part of it. */
export function Share<T extends Joint>({ kit, it, listening }: { kit: Kit<T>; it: T; /** Who counts as here, if not those who have it in view. */ listening?: number[] }) {
  const me = useSession(s => s.me)!
  const conversations = useSocial(s => s.conversations), friends = useSocial(s => s.friends)
  const [sent, setSent] = useState<number[]>([]), [all, setAll] = useState(false), [q, setQ] = useState(''), inView = useSeen(`${kit.path}:${it.id}`), seen = listening ?? inView
  const here = it.members.filter(m => seen.includes(m.id)), rest = it.members.filter(m => !seen.includes(m.id))
  const chats = recent(conversations).filter(c => writable(c, me.id, friends)), mine = it.ownerId === me.id
  const send = (id: number) => { setSent(s => [...s, id]); sendMessage(id, '', kit.outgoing(it.id)).catch(e => { setSent(s => s.filter(x => x !== id)); toast(errorText(e)) }) }
  const person = (m: Joint['members'][number]) => (
    <div className="row" key={m.id}><Avatar user={m} size={26} /><span className="grow"><Named user={m} name={called(m)} />{m.id === me.id && ' (you)'}</span>
      {m.id === it.ownerId ? <small className="dim">Owner</small> : mine && <button type="button" className="btn ghost" onClick={() => void call('DELETE', `${kit.path}/${it.id}/members/${m.id}`)}>Remove</button>}</div>
  )
  return (
    <div className="scroll share">
      <p className="dim">{kit.how ?? `Whoever enters this code in a ${kit.noun} block joins, and everyone sees changes as they happen.`}</p>
      <div className="row">
        <button type="button" className="the-code" title="Copy the code" onClick={() => copyText(it.code).then(() => toast('Code copied.'), e => toast(errorText(e)))}><b key={it.code}>{it.code}</b><Copy size={15} /></button>
        {mine && <IconButton label="Make a new code. The old one stops working" onClick={() => void call('POST', `${kit.path}/${it.id}/code`)}><RefreshCw size={15} /></IconButton>}
      </div>
      {chats.length > 0 && <><span className="label">Or send it to a chat</span>
        {chats.length > MANY && <Seek value={q} onChange={setQ} label="Search chats" />}
        <div className="to-chats">{chats.filter(c => fits(q, titleOf(c, me.id))).slice(0, 12).map(c => <button key={c.id} type="button" className="btn" disabled={sent.includes(c.id)} onClick={() => send(c.id)}>{sent.includes(c.id) && <Check size={14} />}{titleOf(c, me.id)}</button>)}</div></>}
      {it.members.length > 1 && <><span className="label">Here now</span>{here.map(person)}
        {rest.length > 0 && <button type="button" className="btn ghost" aria-expanded={all} onClick={() => setAll(!all)}><ChevronRight size={15} className={all ? 'turned' : ''} />{rest.length === 1 ? '1 other isn’t here right now' : `${rest.length} others aren’t here right now`}</button>}
        {all && rest.map(person)}</>}
    </div>
  )
}
