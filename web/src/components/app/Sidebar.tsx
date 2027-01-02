/** What's in the place chosen on the left: your blocks and private messages, or the chat and blocks of a group. */
import { useState } from 'react'
import { lineOf } from '../../state/focus.ts'
import { ChevronDown, DoorOpen, Hash, LayoutDashboard, LayoutTemplate, Pencil, Plus, SquareStack, Trash2, UserPlus, UsersRound } from 'lucide-react'
import type { Conversation, User } from '../../../../shared/types.ts'
import { fits } from '../../lib/crowd.ts'
import { offer, openMenu } from '../../lib/menu.ts'
import { open, useApp } from '../../state/app.ts'
import { addBoard, removeBoard, renameBoard, switchBoard, useBoard } from '../../state/board.ts'
import { deskId, desks } from '../../state/desks.ts'
import { useSession } from '../../state/session.ts'
import { gist, titleOf, useSocial } from '../../state/social.ts'
import { useUI } from '../../state/ui.ts'
import { Avatar } from '../ui.tsx'
import { SharedList } from '../Shared.tsx'
import { Blocks } from './Blocks.tsx'
import { Part } from './Part.tsx'
import { addHere } from './places.ts'
import { Named } from '../flair/Named.tsx'
import { chatItems, Unread } from './Rail.tsx'

function DmRow({ c, me }: { c: Conversation; me: number }) {
  const on = useApp(s => s.at.kind === 'chat' && s.at.id === c.id), other = c.members.find(m => m.id !== me), here = useSocial(s => !!other && s.online.includes(other.id)), room = useSocial(s => (other ? s.watching[other.id] : undefined))
  const line = c.unread && c.last ? gist(c.last) : room ? `${room.radio ? 'Listening to' : 'In'} ${room.name}` : other && lineOf(other)
  return <li><button type="button" data-spring className={`row-btn dm ${c.unread ? 'new' : ''} ${here ? '' : 'away'}`} aria-current={on} onClick={() => open({ kind: 'chat', id: c.id })} onContextMenu={e => offer(e, chatItems(c))}>
    <Avatar user={other ?? ({ displayName: '?', hue: 0, avatar: null } as User)} online={here} size={34} /><span><b>{other ? <Named user={other} name={titleOf(c, me)} /> : titleOf(c, me)}</b>{line && <small>{line}</small>}</span><Unread c={c} /></button></li>
}

export function Sidebar({ group }: { group: Conversation | null }) {
  return <aside className="app-side" aria-label={group ? group.name ?? 'Group' : 'Blocks and messages'}><Tags />{group ? <InGroup key={group.id} group={group} /> : <Home />}</aside>
}
/** Only there when there's something to know. */
function Tags() {
  const demo = useSession(s => s.features.demo), closed = useSession(s => s.features.maintenance && s.me!.admin), online = useUI(s => s.online)
  return (demo || closed || !online) && <p className="app-tags">{!online && <em className="warn" role="status">Reconnecting…</em>}{closed && <em className="warn" role="status">Closed for maintenance</em>}{demo && <em title="Everything in the feeds is generated">Demo data</em>}</p>
}
function InGroup({ group }: { group: Conversation }) {
  const at = useApp(s => s.at), has = desks.use(s => Object.values(s.all).some(d => d.chat === group.id)), add = () => void addHere(group.id)
  const more = (e: Element) => openMenu(e, [{ label: 'Members and settings', icon: UsersRound, run: () => { open({ kind: 'chat', id: group.id }); useApp.setState({ side: true }); useUI.setState({ groupInfo: group.id }) } }, { label: 'Add a block', icon: Plus, run: add }], chatItems(group))
  return <>
    <button type="button" className="app-place" aria-haspopup="menu" onClick={e => more(e.currentTarget)}><b>{group.name}</b><ChevronDown size={17} /></button>
    <div className="scroll">
      <ul><li><button type="button" data-spring className={`row-btn ${group.unread ? 'new' : ''}`} aria-current={at.kind === 'chat'} onClick={() => open({ kind: 'chat', id: group.id })}><Hash size={18} /><span>Chat</span><Unread c={group} /></button></li></ul>
      {has ? <Blocks name="Together" add={{ label: 'Add a block for everyone here', run: add }} none={<Empty run={add} />} /> : <Part id="blocks" name="Together" add={{ label: 'Add a block for everyone here', run: add }}><Empty run={add} /></Part>}
    </div>
  </>
}
const Empty = ({ run }: { run: () => void }) => <button type="button" className="row-btn starter" onClick={run}><Plus size={18} /><span>Add a watchroom, radio, list or any other block for this group</span></button>

function Home() {
  const chats = useSocial(s => s.conversations), requests = useSocial(s => s.incoming.length), me = useSession(s => s.me!.id), at = useApp(s => s.at)
  const { boards, desks: shared, board } = useBoard(), groups = desks.use(s => s.all), ours = shared.filter(d => !groups[deskId(d.id)!]?.chat), now = [...boards, ...shared].find(b => b.id === board) ?? boards[0]
  const [naming, setNaming] = useState(false), [sharing, setSharing] = useState(false), [q, setQ] = useState('')
  const dms = chats.filter(c => c.type === 'dm').sort((a, b) => Number(b.favorite) - Number(a.favorite) || (b.last?.createdAt ?? Infinity) - (a.last?.createdAt ?? Infinity)), shown = q ? dms.filter(c => fits(q, titleOf(c, me))) : dms
  const own = boards.some(b => b.id === board)
  const pick = (e: Element) => openMenu(e, [...boards, ...ours].map(b => ({ label: b.id === board ? `${b.name} (open)` : b.name, icon: boards.includes(b) ? LayoutDashboard : UsersRound, run: () => switchBoard(b.id) })),
    [{ label: 'New board', icon: Plus, run: () => { if (addBoard()) setNaming(true) } }, own && { label: 'Rename this board', icon: Pencil, run: () => setNaming(true) }, { label: 'Shared boards', icon: UsersRound, run: () => setSharing(true) }, { label: 'Templates', icon: LayoutTemplate, run: () => useUI.setState({ templates: true }) },
      { label: 'Let a guest look', icon: DoorOpen, run: () => useUI.setState({ guests: board }) }, own && board !== boards[0].id && { label: 'Delete this board', icon: Trash2, more: [{ label: 'Delete it with its blocks', icon: Trash2, danger: true, run: () => removeBoard(board) }] }])
  return <>
    <div className="app-find"><button type="button" onClick={() => useUI.setState({ search: true })}>Find or start a conversation</button></div>
    <div className="scroll">
      <ul>
        <li><button type="button" className="row-btn" aria-current={at.kind === 'friends'} onClick={() => open({ kind: 'friends' })}><UsersRound size={18} /><span>Friends</span>{requests > 0 && <b className="badge">{requests}</b>}</button></li>
        <li>{naming ? <input className="naming" autoFocus defaultValue={now.name} maxLength={30} aria-label="Name of the board" onFocus={e => e.target.select()} onBlur={e => { if (e.target.value.trim()) renameBoard(board, e.target.value.trim()); setNaming(false) }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setNaming(false) }} />
          : <button type="button" className="row-btn" aria-haspopup="menu" title="Switch, share or rename boards" onClick={e => pick(e.currentTarget)}><SquareStack size={18} /><span>{now.name}</span><ChevronDown size={15} /></button>}</li>
      </ul>
      {sharing && <div className="app-sharing"><header><b>Shared boards</b><button type="button" className="btn ghost" onClick={() => setSharing(false)}>Done</button></header><SharedList /></div>}
      <Blocks name="Blocks" add={{ label: 'Add a block', run: () => void addHere(null) }} none={<button type="button" className="row-btn starter" onClick={() => void addHere(null)}><Plus size={18} /><span>Add your first block</span></button>} />
      <Part id="dms" name="Private messages" add={{ label: 'Write to a friend', run: () => open({ kind: 'friends' }) }}>
        {dms.length > 15 && <input className="naming" value={q} placeholder="Search" aria-label="Search private messages" onChange={e => setQ(e.target.value)} />}
        <ul>{shown.map(c => <DmRow key={c.id} c={c} me={me} />)}</ul>
        {!dms.length && <button type="button" className="row-btn starter" onClick={() => open({ kind: 'friends' })}><UserPlus size={18} /><span>Add a friend to write to</span></button>}
      </Part>
    </div>
  </>
}
