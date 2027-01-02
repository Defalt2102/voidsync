/** Someone's profile, opened by clicking their name or picture. */
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { create } from 'zustand'
import { Ban, Check, MessageCircle, NotebookPen, RadioTower, ScreenShare, Target, TvMinimalPlay, UserMinus, UserPlus, UsersRound } from 'lucide-react'
import type { Card, User } from '../../../shared/types.ts'
import { api, errorText, get } from '../lib/api.ts'
import { go } from '../lib/go.ts'
import { layer, usePopover, type Spot } from '../lib/popover.ts'
import { showChat } from '../state/board.ts'
import { focusWith, lineOf, timeOf } from '../state/focus.ts'
import { joinFriend } from '../state/rooms.ts'
import { useSession } from '../state/session.ts'
import { openDm, useSocial } from '../state/social.ts'
import { needStreams, useStreams } from '../state/streams.ts'
import { toast } from '../state/ui.ts'
import { showProfile } from './FullProfile.tsx'
import { Named } from './flair/Named.tsx'
import { Worn } from './flair/Worn.tsx'
import { Avatar, bannerStyle, modes } from './ui.tsx'
import './profile-card.css'

const useCard = create<{ open: { user: User; at: Spot } | null }>(() => ({ open: null }))
const close = () => useCard.setState({ open: null })
export function showCard(user: User, by: Element) {
  const r = by.getBoundingClientRect()
  useCard.setState(s => ({ open: s.open?.user.id === user.id ? null : { user, at: { x: r.right + 10, y: r.top - 10, by } } }))
}
export function ProfileCard() {
  const open = useCard(s => s.open)
  return open && createPortal(<Profile key={open.user.id} {...open} />, layer())
}

const attempt = (p: Promise<unknown>) => void p.catch(e => toast(errorText(e)))
function Profile({ user, at }: { user: User; at: Spot }) {
  const me = useSession(s => s.me!), { friends, outgoing, incoming, conversations, notes, watching, blocked, online } = useSocial()
  const [card, setCard] = useState<Card | null>(null), [asking, ask] = useState<'remove' | 'block' | null>(null), [gone, setGone] = useState('')
  const { id } = user, mine = id === me.id, kept = notes[id], friend = friends.some(f => f.id === id), barred = blocked.some(b => b.id === id)
  const [writing, setWriting] = useState(!!kept)
  // Whatever changed about them arrives with the friends list.
  const live = useStreams(s => s.lives.find(l => l.user.id === id && id !== me.id))
  useEffect(needStreams, [])
  useEffect(() => { let on = true; get<Card>(`/users/${id}/card`).then(c => on && setCard(c), e => on && setGone(errorText(e))); return () => { on = false } }, [id, friends, me])
  const el = usePopover(at, close, `${!!card}${writing}${asking}`)
  const u = card ?? user, here = mine || online.includes(id), groups = mine ? [] : conversations.filter(c => c.type === 'group' && c.members.some(m => m.id === id)), room = watching[id]
  const act = (p: Promise<unknown>) => { ask(null); attempt(p) }
  return (
    <div ref={el} className="card" role="dialog" aria-label={`Profile of ${u.displayName}`} popover="manual" tabIndex={-1} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') close() }}><div className="card-in">
      <div className="top" style={{ '--h': u.hue, ...bannerStyle(u) } as any} />
      <Avatar user={u} online={here} size={72} />
      <div className="who"><b><Named user={u} name={kept?.nick} /></b><span className="dim">{kept?.nick && `${u.displayName}, `}@{u.username}{card?.pronouns && `, ${card.pronouns}`}</span></div>
      <p className="now"><i className={u.focus ? 'focus' : here ? u.mode : 'off'} />{lineOf(u) || (here ? modes[u.mode] : 'Offline')}</p>
      {gone && <p className="error">{gone}</p>}
      {card?.bio && <p className="bio">{card.bio}</p>}
      {live && <div className="row watch"><ScreenShare size={17} /><span>{live.title || `Streaming their ${live.cam === 'large' ? 'webcam' : 'screen'}`}</span><button type="button" className="btn primary" onClick={() => { close(); go(`streams:${id}`) }}>Watch</button></div>}
      {room && <div className="row watch">{room.radio ? <RadioTower size={17} /> : <TvMinimalPlay size={17} />}<span>{room.radio ? 'Listening to' : 'In'} {room.name}</span><button type="button" className="btn primary" onClick={() => { close(); attempt(joinFriend(id)) }}>Join</button></div>}
      {friend && u.focus && u.focus.group !== me.focus?.group && <div className="row watch"><Target size={17} /><span>Focusing until {timeOf(u.focus.until)}</span><button type="button" className="btn primary" onClick={() => { close(); void focusWith(id).then(on => { if (on) go('focus') }) }}>Focus along</button></div>}
      {groups.length > 0 && <><span className="label">Groups you share</span><div className="to-chats">{groups.map(g => <button key={g.id} type="button" className="btn" onClick={() => { close(); showChat(g.id) }}><UsersRound size={14} />{g.name}</button>)}</div></>}
      {card && <small className="dim">Here since {new Date(card.since).toLocaleDateString('en', { month: 'long', year: 'numeric' })}</small>}
      {mine ? <button type="button" className="btn" onClick={() => { close(); showProfile(me) }}>Your full profile</button> : <>
        {writing ? <Notes id={id} nick={kept?.nick ?? ''} note={kept?.note ?? ''} /> : null}
        {asking ? <div className="field" role="alert"><span>{asking === 'remove' ? 'Remove this friend? Your chat stays, but becomes read-only.' : 'Block them? They can’t write to you or add you, you won’t see their messages in groups, and they aren’t told.'}</span>
          <div className="row"><button type="button" className="btn danger" autoFocus onClick={() => act(asking === 'remove' ? api('DELETE', `/friends/${id}`) : api('PUT', `/users/${id}/block`))}>{asking === 'remove' ? 'Remove' : 'Block'}</button><button type="button" className="btn" onClick={() => ask(null)}>Keep</button></div></div>
        : <div className="row acts">
          {barred ? <button type="button" className="btn" onClick={() => act(api('DELETE', `/users/${id}/block`))}>Unblock</button> : <>
            {friend ? <button type="button" className="btn primary" onClick={() => { close(); attempt(openDm(id).then(showChat)) }}><MessageCircle size={16} />Message</button>
              : incoming.some(f => f.id === id) ? <button type="button" className="btn primary" onClick={() => act(api('POST', `/friends/${id}/accept`))}><Check size={16} />Accept request</button>
              : <button type="button" className="btn primary" disabled={outgoing.some(f => f.id === id)} onClick={() => act(api('POST', '/friends', { username: u.username }))}><UserPlus size={16} />{outgoing.some(f => f.id === id) ? 'Request sent' : 'Add friend'}</button>}
            {!writing && <button type="button" className="icon-btn" aria-label="Nickname and note" title="Nickname and note" onClick={() => setWriting(true)}><NotebookPen size={17} /></button>}
            {friend && <button type="button" className="icon-btn" aria-label="Remove friend" title="Remove friend" onClick={() => ask('remove')}><UserMinus size={17} /></button>}
            <button type="button" className="icon-btn" aria-label="Block" title="Block" onClick={() => ask('block')}><Ban size={16} /></button></>}
        </div>}
        {!asking && !gone && <button type="button" className="btn ghost" onClick={() => { close(); showProfile(u) }}>View full profile</button>}</>}
    </div><Worn flair={u.flair} k={.62} r={20} /></div>
  )
}

/** Saved when you leave them, also by closing the card. */
export function Notes({ id, ...kept }: { id: number; nick: string; note: string }) {
  const [nick, setNick] = useState(kept.nick), [note, setNote] = useState(kept.note), now = useRef({ nick, note }), was = useRef(kept)
  now.current = { nick, note }
  const save = () => {
    const n = { nick: now.current.nick.trim(), note: now.current.note.trim() }
    if (n.nick === was.current.nick && n.note === was.current.note) return
    was.current = n
    attempt(api('PUT', `/users/${id}/note`, n))
  }
  useEffect(() => save, [])
  return (
    <div className="field"><span className="label">Only you see this</span>
      <input value={nick} maxLength={32} placeholder="Nickname" aria-label="Nickname" onChange={e => setNick(e.target.value)} onBlur={save} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
      <textarea value={note} maxLength={1000} rows={2} placeholder="Note" aria-label="Note" onChange={e => setNote(e.target.value)} onBlur={save} /></div>
  )
}
