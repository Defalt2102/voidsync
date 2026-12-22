import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import { ArrowLeft, ChevronDown, Star } from 'lucide-react'
import type { Conversation, Message as Msg } from '../../../../shared/types.ts'
import { EmojiPicker } from '../../components/EmojiPicker.tsx'
import { PingOffer } from '../../components/Pings.tsx'
import { Avatar, bannerStyle, IconButton } from '../../components/ui.tsx'
import { api, errorText } from '../../lib/api.ts'
import { ART, NOTE } from '../../lib/drag.ts'
import type { Spot } from '../../lib/popover.ts'
import { useSession } from '../../state/session.ts'
import { loadOlder, openThread, react, setFavorite, titleOf, useSocial } from '../../state/social.ts'
import { toast } from '../../state/ui.ts'
import { Composer, type Handle } from './Composer.tsx'
import { Message, type Actions } from './Message.tsx'
import { PickFriends } from './PickFriends.tsx'

const dayOf = (t: number) => new Date(t).toLocaleDateString('en', { weekday: 'long', month: 'long', day: 'numeric' })

const none: Msg[] = []
const accepts = (e: DragEvent) => ['Files', ART, NOTE, 'text/uri-list'].some(t => e.dataTransfer.types.includes(t))

/** `focus` counts up each time the person picks this chat, which puts the cursor in the message box. */
export function Thread({ chat, focus, onBack, onLeft }: { chat: Conversation; focus: number; onBack?: () => void; onLeft: () => void }) {
  const me = useSession(s => s.me)!
  const thread = useSocial(s => s.threads[chat.id]), typing = useSocial(s => s.typing[chat.id]), friends = useSocial(s => s.friends)
  const composer = useRef<Handle>(null)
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
  useEffect(() => { if (reply && thread && !messages.some(m => m.id === reply.id)) setReply(null) }, [messages])
  useLayoutEffect(() => {
    const el = list.current!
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
    pick: (m, at) => setPicking(p => (p?.m.id === m.id ? null : { m, at })),
  }))

  async function scroll() {
    const el = list.current!
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
    if (el.scrollTop > 80 || loading.current || !thread || thread.done || !messages.length) return
    loading.current = true
    height.current = el.scrollHeight
    await loadOlder(chat.id)
  }
  return (
    <div className={`thread ${over ? 'over' : ''}`} onDragOver={e => { if (!readOnly && accepts(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setOver(true) } }}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false) }}
      onDrop={e => { setOver(false); if (!readOnly && accepts(e)) { e.preventDefault(); composer.current?.drop(e.dataTransfer) } }}>
      {over && <div className="drop-here">Drop to share</div>}
      <header className={other?.banner ? 'bannered' : ''} style={bannerStyle(other)}>
        {onBack && <IconButton label="Back to chats" onClick={onBack}><ArrowLeft size={18} /></IconButton>}
        {other && <Avatar user={other} online={friends.find(f => f.id === other.id)?.online ?? false} size={28} />}
        <b>{titleOf(chat, me.id)}</b>
        <button className="icon-btn star" aria-pressed={chat.favorite} aria-label={starred} title={starred} onClick={() => void setFavorite(chat.id, !chat.favorite)}><Star size={17} /></button>
        {chat.type === 'group' && <button className={`btn ghost ${info ? 'open' : ''}`} aria-expanded={info} onClick={() => setInfo(!info)}>{chat.members.length} members{here > 0 && <span className="here">{here} online</span>}<ChevronDown size={15} /></button>}
      </header>
      {info && <GroupInfo chat={chat} onLeft={onLeft} />}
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
              <Message m={m} lead={lead} group={chat.type === 'group'} people={people} readOnly={readOnly} on={on} />
            </Fragment>
          )
        })}
        {writers.length > 0 && <p className="typing"><i /><i /><i />{writers.length > 2 ? 'Several people are' : `${writers.join(' and ')} ${writers.length > 1 ? 'are' : 'is'}`} typing</p>}
      </div>
      {readOnly ? <p className="readonly dim">You’re not friends anymore, so this chat is read-only.</p> : (
        <Composer ref={composer} chatId={chat.id} people={others} focus={focus} reply={reply} replyName={reply && (reply.userId === me.id ? 'yourself' : people.get(reply.userId)?.displayName ?? 'Former member')} onReply={setReply} onSent={() => { stick.current = true }} />
      )}
      {picking && <EmojiPicker at={picking.at} onClose={() => setPicking(null)} onPick={e => {
        setPicking(null)
        const now = messages.find(m => m.id === picking.m.id)
        // Picking one you already gave shouldn't take it back.
        if (!now?.reactions.some(r => r.emoji === e && r.users.includes(me.id))) void react(picking.m, e)
      }} />}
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
      {chat.members.map(m => <div className="person" key={m.id}><Avatar user={m} online={m.id === me.id || online.includes(m.id)} size={28} /><span className="grow"><b>{m.displayName}{m.id === me.id && ' (you)'}</b></span>{m.id === chat.ownerId && <small className="dim">Owner</small>}</div>)}
      {friends.length > 0 && <><span className="label">Add friends</span><PickFriends friends={friends} picked={picked} onChange={pick} />
        {picked.length > 0 && <button className="btn primary" onClick={() => void run(api('POST', `/conversations/${chat.id}/members`, { members: picked }), () => pick([]))}>Add {picked.length} to group</button>}</>}
      {sure ? <div className="row"><button className="btn danger" onClick={() => void run(api('POST', `/conversations/${chat.id}/leave`), onLeft)}>Leave for good</button><button className="btn" onClick={() => setSure(false)}>Stay</button></div>
        : <button className="btn" onClick={() => setSure(true)}>Leave group</button>}
    </div>
  )
}
