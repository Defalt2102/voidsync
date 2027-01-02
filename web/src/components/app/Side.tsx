/** Beside a chat: who someone is, or who's in the group. */
import { useEffect, useState } from 'react'
import { lineOf } from '../../state/focus.ts'
import { ArrowLeft, Crown, Settings2 } from 'lucide-react'
import type { Card, Conversation, User } from '../../../../shared/types.ts'
import { GroupInfo } from '../../blocks/chat/GroupInfo.tsx'
import { get } from '../../lib/api.ts'
import { fitsUser, inOrder, MANY } from '../../lib/crowd.ts'
import { open } from '../../state/app.ts'
import { useSession } from '../../state/session.ts'
import { called, useSocial } from '../../state/social.ts'
import { useUI } from '../../state/ui.ts'
import { Seek } from '../../blocks/chat/Seek.tsx'
import { showProfile } from '../FullProfile.tsx'
import { Notes, showCard } from '../ProfileCard.tsx'
import { Named } from '../flair/Named.tsx'
import { Worn } from '../flair/Worn.tsx'
import { Avatar, bannerStyle, IconButton, modes } from '../ui.tsx'
import { openGroup } from './places.ts'
import { GroupFace } from '../../blocks/chat/GroupFace.tsx'

export function Side({ chat, other }: { chat: Conversation; other?: User }) {
  return <aside className="app-right" aria-label={other ? `Profile of ${other.displayName}` : 'Members'}>{other ? <Preview user={other} /> : chat.type === 'group' ? <Members chat={chat} /> : null}</aside>
}
function Preview({ user }: { user: User }) {
  const [card, setCard] = useState<Card | null>(null), online = useSocial(s => s.online.includes(user.id)), kept = useSocial(s => s.notes[user.id]), groups = useSocial(s => s.conversations), shared = groups.filter(c => c.type === 'group' && c.members.some(m => m.id === user.id))
  // Whatever changed about them arrives as a new `user`.
  useEffect(() => { let on = true; get<Card>(`/users/${user.id}/card`).then(c => on && setCard(c), () => {}); return () => { on = false } }, [user])
  const u = card ?? user
  return <>
    <div className="scroll profile-side">
      <div className="top" style={{ '--h': u.hue, ...bannerStyle(u) } as object} />
      <Avatar user={u} online={online} size={80} />
      <div className="names"><b><Named user={u} name={kept?.nick} /></b><p>{u.username}{card?.pronouns && ` • ${card.pronouns}`}</p>{(lineOf(u) || online) && <p className="status">{lineOf(u) || modes[u.mode]}</p>}</div>
      <section>{card?.bio && <><h4>About me</h4><p className="bio">{card.bio}</p></>}
        {card && <><h4>Here since</h4><p>{new Date(card.since).toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' })}</p></>}</section>
      {shared.length > 0 && <section><h4>Groups you share, {shared.length}</h4>{shared.map(g => <button key={g.id} type="button" className="row-btn" onClick={() => openGroup(g.id)}><GroupFace chat={g} size={26} /><span>{g.name}</span></button>)}</section>}
      <section><Notes key={user.id} id={user.id} nick={kept?.nick ?? ''} note={kept?.note ?? ''} /></section>
    </div>
    <Worn flair={u.flair} only="effect" idles />
    <footer><button type="button" className="btn ghost" onClick={() => showProfile(user)}>View full profile</button></footer>
  </>
}
function Members({ chat }: { chat: Conversation }) {
  const me = useSession(s => s.me!.id), online = useSocial(s => s.online), info = useUI(s => s.groupInfo === chat.id), setInfo = (on: boolean) => useUI.setState({ groupInfo: on ? chat.id : null }), [q, setQ] = useState('')
  const isHere = (m: User) => m.id === me || online.includes(m.id), found = inOrder(chat.members.filter(m => fitsUser(q, m)), isHere), here = found.filter(isHere), away = found.filter(m => !isHere(m))
  useEffect(() => () => setInfo(false), [])
  if (info) return <div className="scroll chat app-info"><header><IconButton label="Back to the members" onClick={() => setInfo(false)}><ArrowLeft size={17} /></IconButton><b>Group settings</b></header><GroupInfo chat={chat} onLeft={() => open({ kind: 'friends' })} /></div>
  const list = (name: string, all: User[]) => all.length > 0 && <section><h4>{name}, {all.length}</h4>{all.map(m => <button key={m.id} type="button" className={`row-btn dm ${isHere(m) ? '' : 'away'}`} onClick={e => showCard(m, e.currentTarget)}><Avatar user={m} online={isHere(m)} size={34} /><span><b><Named user={m} name={called(m)} />{m.id === chat.ownerId && <Crown size={13} aria-label="Owner" />}</b>{lineOf(m) && <small>{lineOf(m)}</small>}</span></button>)}</section>
  return <><div className="scroll">{chat.members.length > MANY && <Seek value={q} onChange={setQ} label="Search members" />}{list('Online', here)}{list('Offline', away)}</div>
    <footer><button type="button" className="btn ghost" onClick={() => setInfo(true)}><Settings2 size={15} />Group settings</button></footer></>
}
