import { useEffect, useState, type FormEvent } from 'react'
import { lineOf } from '../../state/focus.ts'
import { Check, ChevronDown, ChevronRight, MessageCircle, UserMinus, UserPlus, X } from 'lucide-react'
import type { Friend, User } from '../../../../shared/types.ts'
import { showCard } from '../../components/ProfileCard.tsx'
import { joinFriend } from '../../state/rooms.ts'
import { Avatar, bannerStyle, IconButton, modes } from '../../components/ui.tsx'
import { api, errorText } from '../../lib/api.ts'
import { fitsUser, inOrder, MANY } from '../../lib/crowd.ts'
import { linkDiscord } from '../../lib/discord.ts'
import { offer } from '../../lib/menu.ts'
import { called, openDm, useSocial } from '../../state/social.ts'
import { needStreams, useStreams } from '../../state/streams.ts'
import { go } from '../../lib/go.ts'
import { openProfile, toast } from '../../state/ui.ts'
import { circleItem, CircleChips } from '../../components/Circles.tsx'
import { useApp } from '../../state/app.ts'
import { useCircles } from '../../state/circles.ts'
import { Named } from '../../components/flair/Named.tsx'
import { Seek } from './Seek.tsx'

const attempt = (p: Promise<unknown>) => p.catch(e => toast(errorText(e)))

export function Friends({ onOpen }: { onOpen: (id: number) => void }) {
  const { friends, incoming, outgoing, suggested, watching, askDiscord } = useSocial()
  const [name, setName] = useState('')
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null)
  const [leaving, setLeaving] = useState<number | null>(null)

  async function add(e: FormEvent) {
    e.preventDefault()
    try {
      const { accepted } = await api<{ accepted: boolean }>('POST', '/friends', { username: name })
      setNote({ text: accepted ? `You and ${name} are friends now.` : `Request sent to ${name}.` })
      setName('')
    } catch (err) { setNote({ text: errorText(err), bad: true }) }
  }
  const row = (u: User, online: boolean | undefined, line: string, actions: React.ReactNode, menu?: Parameters<typeof offer>[1]) => (
    <div className={`person ${u.banner ? 'bannered' : ''}`} style={bannerStyle(u)} key={u.id} onContextMenu={menu && (e => offer(e, menu))}><button type="button" className="open" title="Show profile" onClick={e => showCard(u, e.currentTarget.firstElementChild!)}><Avatar user={u} online={online} /><span className="grow"><b><Named user={u} /></b><small>{line}</small></span></button>{actions}</div>
  )
  const remove = (u: User) => attempt(api('DELETE', `/friends/${u.id}`))
  const message = (u: User) => openDm(u.id).then(onOpen, e => toast(errorText(e)))
  const [q, setQ] = useState(''), [linking, setLinking] = useState(false)
  const [ring, setRing] = useState<number | null>(null), circle = useCircles(s => s.list.find(c => c.id === ring))
  const found = inOrder(friends.filter(f => fitsUser(q, f) && (!circle || circle.people.includes(f.id))), f => f.online), here = found.filter(f => f.online), away = found.filter(f => !f.online)
  // Looking for someone in particular shows them either way.
  const kept = useApp(s => s.offline), shown = !!q || !!circle || (kept ?? !here.length)
  const lives = useStreams(s => s.lives), onAir = q ? [] : lives.filter(l => friends.some(f => f.id === l.user.id))
  useEffect(needStreams, [])
  const busy = q ? [] : friends.filter(f => watching[f.id])
  // Removing someone is in the menu and on their profile, so nobody does it by accident.
  const friend = (u: Friend) => row(u, u.online, leaving === u.id ? 'Remove this friend?' : lineOf(u) || (u.online ? modes[u.mode] : `@${u.username}`), leaving === u.id
    ? <><button className="btn danger" onClick={() => { setLeaving(null); void remove(u) }}>Remove</button><button className="btn" onClick={() => setLeaving(null)}>Keep</button></>
    : <IconButton label={`Message ${u.displayName}`} onClick={() => void message(u)}><MessageCircle size={17} /></IconButton>,
    [{ label: 'Message', icon: MessageCircle, run: () => void message(u) }, circleItem(u), { label: 'Remove friend', icon: UserMinus, danger: true, run: () => setLeaving(u.id) }])
  const title = (text: string, n?: number) => <h4 className="label people-title">{text}{n !== undefined && <span>{n}</span>}</h4>

  return (
    <div className="scroll">
      <form className="add-friend" onSubmit={add}>
        <div className="row"><input value={name} onChange={e => { setName(e.target.value); setNote(null) }} placeholder="Add by username" aria-label="Friend’s username" autoComplete="off" autoCapitalize="none" spellCheck={false} />
          <button className="btn primary" disabled={!name.trim()}>Add</button></div>
        {note && <p className={note.bad ? 'error' : 'dim'} role="status">{note.text}</p>}
      </form>
      {incoming.length > 0 && title('Friend requests', incoming.length)}
      {incoming.map(u => row(u, undefined, 'wants to be friends', <>
        <IconButton className="yes" label={`Accept ${u.displayName}`} onClick={() => attempt(api('POST', `/friends/${u.id}/accept`))}><Check size={17} /></IconButton>
        <IconButton label={`Decline ${u.displayName}`} onClick={() => remove(u)}><X size={17} /></IconButton></>))}
      {friends.length > MANY && <Seek value={q} onChange={setQ} label="Search friends" />}
      {friends.length > 0 && <CircleChips value={circle ? ring : null} onChange={setRing} />}
      {onAir.length > 0 && title('Live now')}
      {onAir.map(l => <div className="person" key={l.peer}><Avatar user={l.user} online /><span className="grow"><b><Named user={l.user} name={called(l.user)} /> <i className="live-tag">LIVE</i></b><small>{l.title || 'Streaming their screen'}</small></span><button type="button" className="btn primary" onClick={() => go(`streams:${l.user.id}`)}>Watch</button></div>)}
      {busy.length > 0 && title(busy.every(f => !watching[f.id].radio) ? 'Watching now' : busy.every(f => watching[f.id].radio) ? 'Listening now' : 'Watching and listening now')}
      {busy.map(u => <div className="person" key={`w${u.id}`}><Avatar user={u} online={u.online} /><span className="grow"><b>{watching[u.id].name}</b><small>{u.displayName} {watching[u.id].radio ? 'is listening to this radio' : 'is in this watchroom'}</small></span><button className="btn primary" onClick={() => attempt(joinFriend(u.id))}>Join</button></div>)}
      {here.length > 0 && title('Online', here.length)}{here.map(friend)}
      {away.length > 0 && (q || circle ? title('Offline', away.length)
        : <h4 className="label people-title"><button type="button" aria-expanded={shown} onClick={() => useApp.setState({ offline: !shown })}>{shown ? <ChevronDown size={14} /> : <ChevronRight size={14} />}Offline<span>{away.length}</span></button></h4>)}
      {shown && away.map(friend)}
      {circle && !q && !found.length && <p className="dim none">Nobody is in this circle yet. Right-click a friend to add them.</p>}
      {q && !found.length && <p className="dim none">No friend is called that.</p>}
      {!q && <>
        {outgoing.length > 0 && title('Requests you sent', outgoing.length)}
        {outgoing.map(u => row(u, undefined, `@${u.username}`, <IconButton label={`Cancel request to ${u.displayName}`} onClick={() => remove(u)}><X size={17} /></IconButton>))}
        {suggested.length > 0 && title('People you may know', suggested.length)}
        {suggested.length > 0 && <p className="dim from-discord">From Discord friends lists. <button type="button" className="as-link" onClick={() => openProfile('useful')}>How this works</button></p>}
        {suggested.map(u => row(u, undefined, u.mutual ? `Discord friend, ${u.mutual} in common` : 'Friend on Discord',
          <IconButton label={`Add ${u.displayName}`} onClick={() => attempt(api('POST', '/friends', { username: u.username }))}><UserPlus size={17} /></IconButton>))}
        {askDiscord && <div className="ask-discord"><p>See which of your Discord friends are here. VoidSync reads your friends list for that, and only keeps who’s here too. Discord asks you first. <button type="button" className="as-link" onClick={() => openProfile('connections')}>What happens with your data</button></p><button type="button" className="btn" disabled={linking} onClick={() => { setLinking(true); linkDiscord(false).catch(e => { setLinking(false); toast(errorText(e)) }) }}>Find Discord friends</button></div>}
        {!friends.length && !incoming.length && !outgoing.length && !suggested.length && <div className="state"><p className="dim">Ask a friend for their username and add them above.</p></div>}
      </>}
    </div>
  )
}
