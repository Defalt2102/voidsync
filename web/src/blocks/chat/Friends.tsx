import { useState, type FormEvent } from 'react'
import { Check, MessageCircle, UserMinus, UserPlus, X } from 'lucide-react'
import type { User } from '../../../../shared/types.ts'
import { showCard } from '../../components/ProfileCard.tsx'
import { joinFriend } from '../../state/rooms.ts'
import { Avatar, bannerStyle, IconButton, modes } from '../../components/ui.tsx'
import { api, errorText } from '../../lib/api.ts'
import { openDm, useSocial } from '../../state/social.ts'
import { toast } from '../../state/ui.ts'

const attempt = (p: Promise<unknown>) => p.catch(e => toast(errorText(e)))

export function Friends({ onOpen }: { onOpen: (id: number) => void }) {
  const { friends, incoming, outgoing, suggested, watching } = useSocial()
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
  const row = (u: User, online: boolean | undefined, line: string, actions: React.ReactNode) => (
    <div className={`person ${u.banner ? 'bannered' : ''}`} style={bannerStyle(u)} key={u.id}><button type="button" className="open" title="Show profile" onClick={e => showCard(u, e.currentTarget.firstElementChild!)}><Avatar user={u} online={online} /><span className="grow"><b>{u.displayName}</b><small>{line}</small></span></button>{actions}</div>
  )
  const remove = (u: User) => attempt(api('DELETE', `/friends/${u.id}`))
  const message = (u: User) => openDm(u.id).then(onOpen, e => toast(errorText(e)))

  return (
    <div className="scroll">
      <form className="add-friend" onSubmit={add}>
        <div className="row"><input value={name} onChange={e => { setName(e.target.value); setNote(null) }} placeholder="Add by username" aria-label="Friend’s username" autoComplete="off" autoCapitalize="none" spellCheck={false} />
          <button className="btn primary" disabled={!name.trim()}>Add</button></div>
        {note && <p className={note.bad ? 'error' : 'dim'} role="status">{note.text}</p>}
      </form>
      {incoming.map(u => row(u, undefined, 'wants to be friends', <>
        <IconButton className="yes" label={`Accept ${u.displayName}`} onClick={() => attempt(api('POST', `/friends/${u.id}/accept`))}><Check size={17} /></IconButton>
        <IconButton label={`Decline ${u.displayName}`} onClick={() => remove(u)}><X size={17} /></IconButton></>))}
      {friends.some(f => watching[f.id]) && <h4 className="label people-title">{friends.every(f => !watching[f.id]?.radio) ? 'Watching now' : friends.every(f => !watching[f.id] || watching[f.id].radio) ? 'Listening now' : 'Watching and listening now'}</h4>}
      {friends.filter(f => watching[f.id]).map(u => <div className="person" key={`w${u.id}`}><Avatar user={u} online={u.online} /><span className="grow"><b>{watching[u.id].name}</b><small>{u.displayName} {watching[u.id].radio ? 'is listening to this radio' : 'is in this watchroom'}</small></span><button className="btn primary" onClick={() => attempt(joinFriend(u.id))}>Join</button></div>)}
      {friends.some(f => watching[f.id]) && <h4 className="label people-title">Friends</h4>}
      {[...friends].sort((a, b) => Number(b.online) - Number(a.online) || a.displayName.localeCompare(b.displayName)).map(u => row(u, u.online, leaving === u.id ? 'Remove this friend?' : u.status || (u.online ? modes[u.mode] : `@${u.username}`), leaving === u.id
        ? <><button className="btn danger" onClick={() => { setLeaving(null); void remove(u) }}>Remove</button><button className="btn" onClick={() => setLeaving(null)}>Keep</button></>
        : <><IconButton label={`Message ${u.displayName}`} onClick={() => void message(u)}><MessageCircle size={17} /></IconButton>
          <IconButton label={`Remove ${u.displayName}`} onClick={() => setLeaving(u.id)}><UserMinus size={16} /></IconButton></>))}
      {outgoing.map(u => row(u, undefined, 'Request sent', <IconButton label={`Cancel request to ${u.displayName}`} onClick={() => remove(u)}><X size={17} /></IconButton>))}
      {suggested.length > 0 && <h4 className="label people-title">Friends you might know</h4>}
      {suggested.map(u => row(u, undefined, u.mutual ? `${u.mutual} friend${u.mutual > 1 ? 's' : ''} in common` : `@${u.username}`,
        <IconButton label={`Add ${u.displayName}`} onClick={() => attempt(api('POST', '/friends', { username: u.username }))}><UserPlus size={17} /></IconButton>))}
      {!friends.length && !incoming.length && !outgoing.length && !suggested.length && <div className="state"><p className="dim">Ask a friend for their username and add them above.</p></div>}
    </div>
  )
}
