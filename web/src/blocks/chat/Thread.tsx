import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import { ArrowDown, ArrowLeft, ChevronDown, Ellipsis, Pin, PinOff, Search, Star } from 'lucide-react'
import type { Conversation, Message as Msg } from '../../../../shared/types.ts'
import { EmojiPicker } from '../../components/EmojiPicker.tsx'
import { showCard } from '../../components/ProfileCard.tsx'
import { PingOffer } from '../../components/Pings.tsx'
import { Avatar, bannerStyle, IconButton } from '../../components/ui.tsx'
import { api, errorText } from '../../lib/api.ts'
import { ART, NOTE } from '../../lib/drag.ts'
import type { Spot } from '../../lib/popover.ts'
import { useSession } from '../../state/session.ts'
import { loadOlder, openThread, react, gist, pinMessage, setFavorite, titleOf, useSocial } from '../../state/social.ts'
import { toast } from '../../state/ui.ts'
import { Composer, type Handle } from './Composer.tsx'
import { Message, type Actions } from './Message.tsx'
import { PickFriends } from './PickFriends.tsx'
import { Finder } from './Finder.tsx'
import { muteItem } from './mute.ts'
import { openMenu } from '../../lib/menu.ts'

const dayOf = (t: number) => new Date(t).toLocaleDateString('en', { weekday: 'long', month: 'long', day: 'numeric' })

const none: Msg[] = [], noPins: Msg[] = []
const accepts = (e: DragEvent) => ['Files', ART, NOTE, 'text/uri-list'].some(t => e.dataTransfer.types.includes(t))

/** `focus` counts up each time the person picks this chat, which puts the cursor in the message box. */
export function Thread({ chat, focus, onBack, onLeft }: { chat: Conversation; focus: number; onBack?: () => void; onLeft: () => void }) {
  const me = useSession(s => s.me)!
  const thread = useSocial(s => s.threads[chat.id]), typing = useSocial(s => s.typing[chat.id]), friends = useSocial(s => s.friends)
  const pins = useSocial(s => s.pins[chat.id]) ?? noPins
  const composer = useRef<Handle>(null)
  const [editing, setEditing] = useState<Msg | null>(null), [finding, setFinding] = useState(false), [atEnd, setAtEnd] = useState(true)
  /** Where reading stopped: new messages start after this one. */
  const [line, setLine] = useState<number | null>(() => (chat.unread ? chat.lastRead : null))
  const placed = useRef(line === null)
  useEffect(() => { if (chat.unread) setLine(l => (l === null || atEnd ? chat.lastRead : l)) }, [chat.unread > 0])
  const [over, setOver] = useState(false)
  const [info, setInfo] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  const loading = useRef(false)
  const height = useRef(0)
  const messages = thread?.messages ?? none
  const first = messages[0]?.id, last = messages.at(-1)?.id
  const people = useMemo(() => new Map(chat.members.map(m => [m.id, m])), [chat.members])
  const [reply, setReply] = useState<Msg | null>(null), [picking, setPicking] = useState<{ m: Msg; at: Spot } | null>(null)
  const other = chat.type === 'dm' ? chat.members.find(m => m.id !== me.id) : undefined
  const readOnly = !!other && !friends.some(f => f.id === other.id)
  const here = useSocial(s => chat.members.filter(m => m.id !== me.id && s.online.includes(m.id)).length)
  const starred = chat.favorite ? 'Remove from favourites' : 'Add to favourites'
  const others = useMemo(() => chat.members.filter(m => m.id !== me.id), [chat.members, me.id])
  const writers = Object.entries(typing ?? {}).filter(([, t]) => t > Date.now()).map(([id]) => people.get(+id)?.displayName).filter(Boolean)

  useEffect(() => openThread(chat.id), [chat.id])
  // Someone deleted what was being answered.
  useEffect(() => {
    if (reply && thread && !messages.some(m => m.id === reply.id)) setReply(null)
    if (editing && thread && !messages.some(m => m.id === editing.id)) setEditing(null)
  }, [messages])
  useLayoutEffect(() => {
    const el = list.current!
    // Opened with something unread: start there, not at the end.
    if (!placed.current && messages.length) {
      placed.current = true
      const mark = el.querySelector<HTMLElement>('.new-line')
      if (mark && el.scrollHeight - mark.offsetTop + el.offsetTop > el.clientHeight) { stick.current = false; setAtEnd(false); el.scrollTop = mark.offsetTop - el.offsetTop - 60; return }
    }
    // Older messages load above without moving what's being read.
    if (stick.current) el.scrollTop = el.scrollHeight
    else if (loading.current) el.scrollTop += el.scrollHeight - height.current
    loading.current = false
  }, [first, last, writers.length, info, reply])
  // A reaction makes its message taller.
  useLayoutEffect(() => { if (stick.current) list.current!.scrollTop = list.current!.scrollHeight }, [messages])

  // The chat changed its size, or a post from X did.
  useEffect(() => {
    const el = list.current!, keep = () => { if (stick.current) el.scrollTop = el.scrollHeight }
    const ro = new ResizeObserver(keep)
    ro.observe(el); el.addEventListener('grew', keep)
    return () => { ro.disconnect(); el.removeEventListener('grew', keep) }
  }, [])

  /** Shows the message a reply answers, loading back to it when needed. */
  async function jump(id: number) {
    const el = list.current!, find = () => el.querySelector<HTMLElement>(`[data-id="${id}"]`)
    stick.current = false
    if (!find()) { loading.current = true; height.current = el.scrollHeight; await loadOlder(chat.id, id); await new Promise(requestAnimationFrame) }
    const m = find()
    if (!m) return toast('That message is too far back to show.')
    el.scrollTo({ top: m.offsetTop - el.offsetTop - (el.clientHeight - m.offsetHeight) / 2, behavior: 'smooth' })
    m.classList.remove('found'); void m.offsetWidth; m.classList.add('found')
  }
  const jumpNow = useRef(jump)
  jumpNow.current = jump
  const [on] = useState<Actions>(() => ({
    reply: m => { setReply(m); composer.current?.focus() }, jump: id => void jumpNow.current(id),
    edit: m => { setReply(null); setEditing(m) },
    pick: (m, at) => setPicking(p => (p?.m.id === m.id ? null : { m, at })),
  }))

  async function scroll() {
    const el = list.current!
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
    setAtEnd(stick.current)
    if (el.scrollTop > 80 || loading.current || !thread || thread.done || !messages.length) return
    loading.current = true
    height.current = el.scrollHeight
    await loadOlder(chat.id)
  }
  const toEnd = () => { stick.current = true; setAtEnd(true); const el = list.current!; el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }) }
  /** Who has read up to which message, shown under the last one they've seen. */
  const readers = useMemo(() => {
    const by = new Map<number, typeof others>()
    for (const u of others) {
      const upTo = chat.seen[u.id], m = upTo && messages.findLast(m => m.id <= upTo)
      if (m && m.userId !== u.id) by.set(m.id, [...(by.get(m.id) ?? []), u])
    }
    return by
  }, [messages, chat.seen, others])
  const firstNew = line === null ? undefined : messages.find(m => m.id > line && m.userId !== me.id)?.id
  return (
    <div className={`thread ${over ? 'over' : ''}`} onDragOver={e => { if (!readOnly && accepts(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setOver(true) } }}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false) }}
      onDrop={e => { setOver(false); if (!readOnly && accepts(e)) { e.preventDefault(); composer.current?.drop(e.dataTransfer) } }}>
      {over && <div className="drop-here">Drop to share</div>}
      <header className={other?.banner ? 'bannered' : ''} style={bannerStyle(other)}>
        {onBack && <IconButton label="Back to chats" onClick={onBack}><ArrowLeft size={18} /></IconButton>}
        {other ? <button type="button" className="other" title="Show profile" onClick={e => showCard(other, e.currentTarget)}><Avatar user={other} online={friends.find(f => f.id === other.id)?.online ?? false} size={28} /><span><b>{titleOf(chat, me.id)}</b>{other.status && <small>{other.status}</small>}</span></button>
          : <b>{titleOf(chat, me.id)}</b>}
        <button className="icon-btn star" aria-pressed={chat.favorite} aria-label={starred} title={starred} onClick={() => void setFavorite(chat.id, !chat.favorite)}><Star size={17} /></button>
        <IconButton label="Search and shared media" aria-expanded={finding} onClick={() => setFinding(!finding)}><Search size={17} /></IconButton>
        <IconButton label="Chat options" onClick={e => openMenu(e.currentTarget, [muteItem(chat), { label: starred, icon: Star, run: () => setFavorite(chat.id, !chat.favorite) }])}><Ellipsis size={18} /></IconButton>
        {chat.type === 'group' && <button className={`btn ghost ${info ? 'open' : ''}`} aria-expanded={info} onClick={() => setInfo(!info)}>{chat.members.length} members{here > 0 && <span className="here">{here} online</span>}<ChevronDown size={15} /></button>}
      </header>
      {info && <GroupInfo chat={chat} onLeft={onLeft} />}
      {pins.length > 0 && <Pins pins={pins} readOnly={readOnly} onJump={id => void jump(id)} />}
      {finding && <Finder chatId={chat.id} people={people} onClose={() => setFinding(false)} onJump={id => { setFinding(false); void jump(id) }} />}
      <PingOffer />
      <div className="scroll messages" ref={list} onScroll={() => void scroll()} role="log" aria-label="Messages">
        {thread?.done && !messages.length && <div className="state"><p className="dim">Nothing here yet. Say hello.</p></div>}
        {messages.map((m, i) => {
          const prev = messages[i - 1]
          const day = dayOf(m.createdAt) !== (prev && dayOf(prev.createdAt))
          const lead = day || !!m.reply || prev.userId !== m.userId || m.createdAt - prev.createdAt > 5 * 60_000
          return (
            <Fragment key={m.id}>
              {day && <p className="day">{dayOf(m.createdAt)}</p>}
              {m.id === firstNew && <p className="new-line" role="separator">New messages</p>}
              <Message m={m} lead={lead || m.id === firstNew} group={chat.type === 'group'} people={people} readOnly={readOnly} on={on} />
              {readers.has(m.id) && <div className="seen" title={`Seen by ${readers.get(m.id)!.map(u => u.displayName).join(', ')}`}>{readers.get(m.id)!.slice(0, 8).map(u => <Avatar key={u.id} user={u} size={16} />)}</div>}
            </Fragment>
          )
        })}
        {writers.length > 0 && <p className="typing"><i /><i /><i />{writers.length > 2 ? 'Several people are' : `${writers.join(' and ')} ${writers.length > 1 ? 'are' : 'is'}`} typing</p>}
      </div>
      <div className="foot">
      {!atEnd && <button type="button" className="to-end" aria-label="To the newest message" title="To the newest message" onClick={toEnd}><ArrowDown size={18} />{chat.unread > 0 && <b className="badge">{chat.unread}</b>}</button>}
      {readOnly ? <p className="readonly dim">You’re not friends anymore, so this chat is read-only.</p> : (
        <Composer ref={composer} chatId={chat.id} people={others} focus={focus} reply={reply} replyName={reply && (reply.userId === me.id ? 'yourself' : people.get(reply.userId)?.displayName ?? 'Former member')} onReply={setReply} onSent={() => { stick.current = true; setAtEnd(true); setLine(null) }}
          editing={editing} onEdit={setEditing} onEditLast={() => { const m = messages.findLast(m => m.userId === me.id && m.body && m.attachment?.kind !== 'poll'); if (m) on.edit(m) }} />
      )}
      </div>
      {picking && <EmojiPicker at={picking.at} onClose={() => setPicking(null)} onPick={e => {
        setPicking(null)
        const now = messages.find(m => m.id === picking.m.id)
        // Picking one you already gave shouldn't take it back.
        if (!now?.reactions.some(r => r.emoji === e && r.users.includes(me.id))) void react(picking.m, e)
      }} />}
    </div>
  )
}

/** The newest pinned message, and the others below it on request. */
function Pins({ pins, readOnly, onJump }: { pins: Msg[]; readOnly: boolean; onJump: (id: number) => void }) {
  const [all, setAll] = useState(false)
  const go = (id: number) => { setAll(false); onJump(id) }
  return (
    <div className="pins">
      <button type="button" className="last" title="Go to this message" onClick={() => go(pins[0].id)}><Pin size={14} /><span>{gist(pins[0])}</span></button>
      <button type="button" className="btn ghost" aria-expanded={all} onClick={() => setAll(!all)}>{pins.length} pinned</button>
      {all && <ul>{pins.map(m => <li key={m.id}><button type="button" className="hit" onClick={() => go(m.id)}><span>{gist(m)}</span></button>
        {!readOnly && <IconButton label="Unpin message" onClick={() => void pinMessage(m, false)}><PinOff size={15} /></IconButton>}</li>)}</ul>}
    </div>
  )
}

function GroupInfo({ chat, onLeft }: { chat: Conversation; onLeft: () => void }) {
  const me = useSession(s => s.me)!
  const all = useSocial(s => s.friends), online = useSocial(s => s.online)
  const friends = all.filter(f => !chat.members.some(m => m.id === f.id))
  const [picked, pick] = useState<number[]>([])
  const [name, setName] = useState(chat.name ?? '')
  const [sure, setSure] = useState(false)
  const run = async (p: Promise<unknown>, then?: () => void) => { try { await p; then?.() } catch (e) { toast(errorText(e)) } }
  return (
    <div className="scroll group-info">
      {chat.ownerId === me.id && (
        <form className="row" onSubmit={e => { e.preventDefault(); void run(api('PATCH', `/conversations/${chat.id}`, { name })) }}>
          <input value={name} maxLength={50} aria-label="Group name" onChange={e => setName(e.target.value)} /><button className="btn" disabled={!name.trim() || name.trim() === chat.name}>Rename</button></form>
      )}
      {chat.members.map(m => <div className="person" key={m.id}><button type="button" className="face-btn" aria-label={`Profile of ${m.displayName}`} onClick={e => showCard(m, e.currentTarget)}><Avatar user={m} online={m.id === me.id || online.includes(m.id)} size={28} /></button><span className="grow"><b>{m.displayName}{m.id === me.id && ' (you)'}</b>{m.status && <small>{m.status}</small>}</span>{m.id === chat.ownerId && <small className="dim">Owner</small>}</div>)}
      {friends.length > 0 && <><span className="label">Add friends</span><PickFriends friends={friends} picked={picked} onChange={pick} />
        {picked.length > 0 && <button className="btn primary" onClick={() => void run(api('POST', `/conversations/${chat.id}/members`, { members: picked }), () => pick([]))}>Add {picked.length} to group</button>}</>}
      {sure ? <div className="row"><button className="btn danger" onClick={() => void run(api('POST', `/conversations/${chat.id}/leave`), onLeft)}>Leave for good</button><button className="btn" onClick={() => setSure(false)}>Stay</button></div>
        : <button className="btn" onClick={() => setSure(true)}>Leave group</button>}
    </div>
  )
}
