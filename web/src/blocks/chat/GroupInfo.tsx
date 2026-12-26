/** Behind the member count: who's in a chat, and for groups, adding people, the code, and what only the owner can do. */
import { useState } from 'react'
import { Copy, Crown, Ellipsis, LayoutDashboard, Link2, LogOut, Pencil, RefreshCw, Unlink2, UserPlus, UserMinus } from 'lucide-react'
import type { Conversation, User } from '../../../../shared/types.ts'
import { showCard } from '../../components/ProfileCard.tsx'
import { Avatar, IconButton, Toggle } from '../../components/ui.tsx'
import { api, errorText } from '../../lib/api.ts'
import { fitsUser, inOrder, MANY } from '../../lib/crowd.ts'
import { openMenu } from '../../lib/menu.ts'
import { copyText } from '../../lib/save.ts'
import { boardFor } from '../../components/app/places.ts'
import { useInApp } from '../../state/app.ts'
import { switchBoard } from '../../state/board.ts'
import { useSession } from '../../state/session.ts'
import { useSocial } from '../../state/social.ts'
import { toast } from '../../state/ui.ts'
import { LinkDiscord } from './LinkDiscord.tsx'
import { PickFriends } from './PickFriends.tsx'
import { Seek } from './Seek.tsx'

type Part = 'add' | 'rename' | 'discord' | 'unlink' | 'leave' | { remove: User } | { crown: User }
export function GroupInfo({ chat, onLeft }: { chat: Conversation; onLeft: () => void }) {
  const me = useSession(s => s.me)!, app = useInApp()
  const all = useSocial(s => s.friends), online = useSocial(s => s.online)
  const [part, setPart] = useState<Part | null>(null), [q, setQ] = useState('')
  const [picked, pick] = useState<number[]>([]), [name, setName] = useState(chat.name ?? '')
  const group = chat.type === 'group', mine = group && chat.ownerId === me.id, mayAdd = group && (mine || !chat.closed), path = `/conversations/${chat.id}`
  const friends = all.filter(f => !chat.members.some(m => m.id === f.id))
  const isHere = (m: User) => m.id === me.id || online.includes(m.id)
  const found = inOrder(chat.members.filter(m => fitsUser(q, m)), isHere), here = found.filter(isHere), away = found.filter(m => !isHere(m))
  const run = async (p: Promise<unknown>, then?: () => void) => { try { await p; then?.() } catch (e) { toast(errorText(e)) } }
  const done = () => setPart(null), open = (p: Part) => setPart(part === p ? null : p)
  const person = (m: User) => (
    <div className="person" key={m.id}>
      <button type="button" className="open" title="Show profile" aria-label={`Profile of ${m.displayName}`} onClick={e => showCard(m, e.currentTarget.firstElementChild!)}><Avatar user={m} online={isHere(m)} size={28} />
        <span className="grow"><b>{m.displayName}{m.id === me.id && ' (you)'}</b>{m.status && <small>{m.status}</small>}</span></button>
      {m.id === chat.ownerId ? <small className="dim">Owner</small> : mine && <IconButton label={`More for ${m.displayName}`} onClick={e => openMenu(e.currentTarget, [{ label: 'Make them the owner', icon: Crown, run: () => setPart({ crown: m }) }, { label: 'Remove from group', icon: UserMinus, danger: true, run: () => setPart({ remove: m }) }])}><Ellipsis size={16} /></IconButton>}
    </div>
  )
  const ask = (text: string, yes: string, go: () => void) => <div className="field asked" role="alert"><span>{text}</span><div className="row"><button type="button" className="btn danger" autoFocus onClick={go}>{yes}</button><button type="button" className="btn" onClick={done}>Cancel</button></div></div>
  return (
    <div className="scroll group-info">
      {group && <div className="row wrap">
        {mayAdd && <button type="button" className={`btn ${part === 'add' ? 'on' : ''}`} aria-expanded={part === 'add'} onClick={() => open('add')}><UserPlus size={15} />Add people</button>}
        {mine && <button type="button" className="btn" aria-expanded={part === 'rename'} onClick={() => open('rename')}><Pencil size={14} />Rename</button>}
        {me.admin && !chat.discord && <button type="button" className="btn" aria-expanded={part === 'discord'} onClick={() => open('discord')}><Link2 size={14} />Link to Discord</button>}
        {chat.discord && (me.admin || mine) && <button type="button" className="btn" onClick={() => open('unlink')}><Unlink2 size={14} />Unlink Discord</button>}
        {!app && <button type="button" className="btn" title="A board with blocks for everyone in this group" onClick={() => void run(boardFor(chat.id).then(b => setTimeout(() => switchBoard(b))))}><LayoutDashboard size={14} />Group board</button>}
        <button type="button" className="btn" onClick={() => open('leave')}><LogOut size={14} />Leave</button>
      </div>}
      {part === 'leave' && ask(mine && chat.members.length > 1 ? 'Leave this group? It goes to whoever has been here longest. To choose, make someone else the owner first.' : 'Leave this group? You need a new invitation to come back.', 'Leave', () => void run(api('POST', `${path}/leave`), onLeft))}
      {part && typeof part === 'object' && ('remove' in part ? ask(`Remove ${part.remove.displayName} from the group?${chat.code ? ' The code changes too, so they can’t come back with it.' : ''}`, 'Remove', () => void run(api('DELETE', `${path}/members/${part.remove.id}`), done))
        : ask(`Make ${part.crown.displayName} the owner? You stay in the group as a member.`, 'Make owner', () => void run(api('PATCH', path, { owner: part.crown.id }), done)))}
      {part === 'unlink' && ask(`Stop sharing this chat with #${chat.discord?.channel}? Messages that are here or on Discord stay.`, 'Unlink', () => void run(api('DELETE', `${path}/discord`), done))}
      {part === 'discord' && <LinkDiscord chat={chat} onDone={done} />}
      {part === 'rename' && <form className="row" onSubmit={e => { e.preventDefault(); void run(api('PATCH', path, { name }), done) }}>
        <input autoFocus value={name} maxLength={50} aria-label="Group name" onChange={e => setName(e.target.value)} /><button className="btn primary" disabled={!name.trim() || name.trim() === chat.name}>Save</button></form>}
      {part === 'add' && mayAdd && <div className="adding">
        {chat.code ? <div className="field"><span className="label">Anyone with this code can join</span><div className="row">
          <button type="button" className="the-code" title="Copy the code" onClick={() => copyText(chat.code!).then(() => toast('Code copied.'), e => toast(errorText(e)))}><b key={chat.code}>{chat.code}</b><Copy size={15} /></button>
          {mine && <><IconButton label="Make a new code. The old one stops working" onClick={() => void run(api('POST', `${path}/code`))}><RefreshCw size={15} /></IconButton><button type="button" className="btn ghost" onClick={() => void run(api('DELETE', `${path}/code`))}>Turn off</button></>}</div></div>
          : mine && <button type="button" className="btn" onClick={() => void run(api('POST', `${path}/code`))}>Make a code others can join with</button>}
        {mine && <Toggle label="Only I can add people" hint="Others don’t see the code either." on={!!chat.closed} onChange={closed => void run(api('PATCH', path, { closed }))} />}
        {friends.length > 0 ? <><span className="label">Your friends</span><PickFriends friends={friends} picked={picked} onChange={pick} />
          {picked.length > 0 && <button type="button" className="btn primary" onClick={() => void run(api('POST', `${path}/members`, { members: picked }), () => { pick([]); done() })}>Add {picked.length} to the group</button>}</> : <p className="dim">All your friends are in here already.</p>}
      </div>}
      {part !== 'add' && <>
        {chat.members.length > MANY && <Seek value={q} onChange={setQ} label="Search members" />}
        {here.length > 0 && <span className="label">Online, {here.length}</span>}{here.map(person)}
        {away.length > 0 && <span className="label">Offline, {away.length}</span>}{away.map(person)}
        {!found.length && <p className="dim">Nobody here is called that.</p>}
      </>}
    </div>
  )
}
