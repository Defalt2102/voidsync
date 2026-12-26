/** What's in the place chosen on the left: your blocks and private messages, or the chat and blocks of a group. */
import { useState, type DragEvent, type ReactNode } from 'react'
import { ChevronDown, ChevronRight, DoorOpen, Hash, LayoutDashboard, LayoutTemplate, Pencil, Plus, SquareStack, Trash2, UserPlus, UsersRound } from 'lucide-react'
import type { Block, Conversation, User } from '../../../../shared/types.ts'
import { meta } from '../../blocks/meta.ts'
import { registry } from '../../blocks/registry.ts'
import { fits } from '../../lib/crowd.ts'
import { offer, openMenu } from '../../lib/menu.ts'
import { open, useApp } from '../../state/app.ts'
import { addBoard, removeBoard, renameBoard, switchBoard, useBoard } from '../../state/board.ts'
import { deskId, desks } from '../../state/desks.ts'
import { useRooms } from '../../state/rooms.ts'
import { useSession } from '../../state/session.ts'
import { called, gist, titleOf, useSocial } from '../../state/social.ts'
import { useUI } from '../../state/ui.ts'
import { Avatar, IconButton } from '../ui.tsx'
import { SharedList } from '../Shared.tsx'
import { hueOf } from '../BlockFrame.tsx'
import { blockItems } from './Pane.tsx'
import { addHere, listed, seat } from './places.ts'
import { chatItems, Unread } from './Rail.tsx'

const CARRIED = 'application/x-voidsync-seat'
function Part({ id, name, add, children, onDrop }: { id: string; name: string; add?: { label: string; run: () => void }; children: ReactNode; onDrop?: (id: string) => void }) {
  const shut = useApp(s => s.shut.includes(id)), [over, setOver] = useState(false), here = (e: DragEvent) => !!onDrop && e.dataTransfer.types.includes(CARRIED)
  return (
    <section className={over ? 'over' : ''} onDragOver={e => { if (here(e)) { e.preventDefault(); setOver(true) } }} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false) }} onDrop={e => { setOver(false); if (here(e) && !e.defaultPrevented) { e.preventDefault(); onDrop!(e.dataTransfer.getData(CARRIED)) } }}>
      <h3><button type="button" aria-expanded={!shut} onClick={() => useApp.setState(s => ({ shut: shut ? s.shut.filter(x => x !== id) : [...s.shut, id] }))}>{shut ? <ChevronRight size={13} /> : <ChevronDown size={13} />}<span>{name}</span></button>{add && <IconButton label={add.label} onClick={add.run}><Plus size={16} /></IconButton>}</h3>
      {!shut && children}
    </section>
  )
}

/** Who's in a watchroom or radio, right below it. */
function Inside({ block }: { block: Block }) {
  const room = useRooms(s => s.rooms[block.config.room]), people = room?.members.filter(m => room.here.includes(m.id)) ?? []
  return people.length > 0 && <ul className="inside">{people.slice(0, 8).map(u => <li key={u.id}><Avatar user={u} size={20} />{called(u)}</li>)}{people.length > 8 && <li className="dim">and {people.length - 8} more</li>}</ul>
}
function BlockRow({ block }: { block: Block }) {
  const on = useApp(s => s.at.kind === 'block' && s.at.id === block.id), [over, setOver] = useState(false), { icon: Icon } = registry[block.type]
  return (
    <li className={over ? 'over' : ''} onDragOver={e => { if (e.dataTransfer.types.includes(CARRIED)) { e.preventDefault(); setOver(true) } }} onDragLeave={() => setOver(false)}
      onDrop={e => { setOver(false); const id = e.dataTransfer.getData(CARRIED); if (id) { e.preventDefault(); seat(id, block.id, block.group) } }}>
      <button type="button" className="row-btn" aria-current={on} draggable onDragStart={e => { e.dataTransfer.setData(CARRIED, block.id); e.dataTransfer.effectAllowed = 'move' }} style={block.accent ? { '--hue': hueOf(block.accent) } as object : undefined}
        onClick={() => open({ kind: 'block', id: block.id })} onContextMenu={e => offer(e, blockItems(block))}><Icon size={18} /><span>{block.title || meta[block.type].name}</span></button>
      {(block.type === 'room' || block.type === 'radio') && <Inside block={block} />}
    </li>
  )
}
/** Groups of blocks on the canvas are parts of the list here. */
function Blocks({ name, add, none }: { name: string; add: { label: string; run: () => void }; none: ReactNode }) {
  const blocks = useBoard(s => s.blocks), all = listed(blocks), mats = Object.values(blocks).filter(b => b.type === 'group' && all.some(x => x.group === b.id)).sort((a, b) => a.y - b.y || a.x - b.x), loose = all.filter(b => !mats.some(m => m.id === b.group))
  return <>
    <Part id="blocks" name={name} add={add} onDrop={id => seat(id, null, undefined)}><ul>{loose.map(b => <BlockRow key={b.id} block={b} />)}</ul>{!all.length && none}</Part>
    {mats.map(m => <Part key={m.id} id={m.id} name={m.title || 'Group'}><ul>{all.filter(b => b.group === m.id).map(b => <BlockRow key={b.id} block={b} />)}</ul></Part>)}
  </>
}

function DmRow({ c, me }: { c: Conversation; me: number }) {
  const on = useApp(s => s.at.kind === 'chat' && s.at.id === c.id), other = c.members.find(m => m.id !== me), here = useSocial(s => !!other && s.online.includes(other.id)), room = useSocial(s => (other ? s.watching[other.id] : undefined))
  const line = c.unread && c.last ? gist(c.last) : room ? `${room.radio ? 'Listening to' : 'In'} ${room.name}` : other?.status
  return <li><button type="button" className={`row-btn dm ${c.unread ? 'new' : ''} ${here ? '' : 'away'}`} aria-current={on} onClick={() => open({ kind: 'chat', id: c.id })} onContextMenu={e => offer(e, chatItems(c))}>
    <Avatar user={other ?? ({ displayName: '?', hue: 0, avatar: null } as User)} online={here} size={34} /><span><b>{titleOf(c, me)}</b>{line && <small>{line}</small>}</span><Unread c={c} /></button></li>
}

export function Sidebar({ group }: { group: Conversation | null }) {
  return <aside className="app-side" aria-label={group ? group.name ?? 'Group' : 'Blocks and messages'}>{group ? <InGroup key={group.id} group={group} /> : <Home />}</aside>
}
function InGroup({ group }: { group: Conversation }) {
  const at = useApp(s => s.at), has = desks.use(s => Object.values(s.all).some(d => d.chat === group.id)), add = () => void addHere(group.id)
  const more = (e: Element) => openMenu(e, [{ label: 'Members and settings', icon: UsersRound, run: () => { open({ kind: 'chat', id: group.id }); useApp.setState({ side: true }); useUI.setState({ groupInfo: group.id }) } }, { label: 'Add a block', icon: Plus, run: add }], chatItems(group))
  return <>
    <button type="button" className="app-place" aria-haspopup="menu" onClick={e => more(e.currentTarget)}><b>{group.name}</b><ChevronDown size={17} /></button>
    <div className="scroll">
      <ul><li><button type="button" className={`row-btn ${group.unread ? 'new' : ''}`} aria-current={at.kind === 'chat'} onClick={() => open({ kind: 'chat', id: group.id })}><Hash size={18} /><span>Chat</span><Unread c={group} /></button></li></ul>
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
