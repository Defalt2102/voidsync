import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import { ArrowDown, ArrowLeft, ChevronDown, CircleUserRound, Ellipsis, Images, Link2, Pin, PinOff, Search, Star, Target, UsersRound } from 'lucide-react'
import { timeOf } from '../../state/focus.ts'
import { onDiscord, type Conversation, type Message as Msg } from '../../../../shared/types.ts'
import { EmojiPicker } from '../../components/EmojiPicker.tsx'
import { showCard } from '../../components/ProfileCard.tsx'
import { PingOffer } from '../../components/Pings.tsx'
import { Avatar, bannerStyle, IconButton } from '../../components/ui.tsx'
import { upTo99 } from '../../lib/crowd.ts'
import { ART, NOTE, PIC } from '../../lib/drag.ts'
import type { Spot } from '../../lib/popover.ts'
import { useApp, useInApp } from '../../state/app.ts'
import { useSession } from '../../state/session.ts'
import { loadOlder, openThread, react, gist, pinMessage, readingUp, setFavorite, titleOf, useSocial } from '../../state/social.ts'
import { toast } from '../../state/ui.ts'
import { Composer, type Handle } from './Composer.tsx'
import { Message, type Actions } from './Message.tsx'
import { Day, dayOf } from './When.tsx'
import { GroupInfo } from './GroupInfo.tsx'
import { editItem } from './EditGroup.tsx'
import { GroupFace } from './GroupFace.tsx'
import { Finder } from './Finder.tsx'
import { Media } from './Media.tsx'
import { muteItem } from './mute.ts'
import { Named } from '../../components/flair/Named.tsx'
import { useOver } from '../../lib/over.ts'
import { openMenu } from '../../lib/menu.ts'

const none: Msg[] = [], noPins: Msg[] = []
const accepts = (e: DragEvent) => ['Files', ART, PIC, NOTE, 'text/uri-list'].some(t => e.dataTransfer.types.includes(t))

/** `focus` counts up each time the person picks this chat, which puts the cursor in the message box. */
export function Thread({ chat, focus, onBack, onLeft }: { chat: Conversation; focus: number; onBack?: () => void; onLeft: () => void }) {
  const me = useSession(s => s.me)!
  // In Application mode, who's there stands beside the chat.
  const flat = useInApp(), side = useApp(s => s.side), beside = () => useApp.setState({ side: !side })
  const thread = useSocial(s => s.threads[chat.id]), typing = useSocial(s => s.typing[chat.id]), friends = useSocial(s => s.friends)
  const pins = useSocial(s => s.pins[chat.id]) ?? noPins
  const composer = useRef<Handle>(null)
  const [editing, setEditing] = useState<Msg | null>(null), [finding, setFinding] = useState(false), [media, setMedia] = useState(false), [atEnd, setAtEnd] = useState(true)
  /** Where reading stopped: new messages start after this one. */
  const [line, setLine] = useState<number | null>(() => (chat.unread ? chat.lastRead : null))
  const placed = useRef(line === null)
  useEffect(() => { if (chat.unread) setLine(l => (l === null || atEnd ? chat.lastRead : l)) }, [chat.unread > 0])
  const { over, set: setOver, left } = useOver()
  // Picking the chat again leads back to its messages.
  useEffect(() => setMedia(false), [chat.id, focus])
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
  const here = useSocial(s => chat.members.filter(m => m.id !== me.id && s.online.includes(m.id)).length) + (flat && chat.members.length > 1 ? 1 : 0)
  const starred = chat.favorite ? 'Remove from favourites' : 'Add to favourites'
  // For pings: whoever wrote last comes first, as they're most likely meant.
  const others = useMemo(() => { const at = new Map(messages.map((m, i) => [m.userId, i])); return chat.members.filter(m => m.id !== me.id).sort((a, b) => (at.get(b.id) ?? -1) - (at.get(a.id) ?? -1) || a.displayName.localeCompare(b.displayName)) }, [chat.members, me.id, last])
  const owner = chat.type !== 'dm' && chat.ownerId === me.id
  const writers = Object.entries(typing ?? {}).filter(([, t]) => t > Date.now()).map(([id]) => people.get(+id)?.displayName).filter(Boolean)

  useEffect(() => openThread(chat.id), [chat.id])
  // While reading further up, nothing up there is let go.
  useEffect(() => { if (atEnd) return; readingUp.add(chat.id); return () => { readingUp.delete(chat.id) } }, [chat.id, atEnd])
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
    if (!stick.current) readingUp.add(chat.id)
    if (el.scrollTop > 80 || loading.current || !thread || thread.done || !messages.length) return
    loading.current = true
    height.current = el.scrollHeight
    await loadOlder(chat.id)
  }
  const toEnd = () => { stick.current = true; setAtEnd(true); const el = list.current!; /* From far up it goes at once. */ el.scrollTo({ top: el.scrollHeight, behavior: el.scrollHeight - el.scrollTop > 4000 ? 'instant' : 'smooth' }) }
  const firstNew = line === null ? undefined : messages.find(m => m.id > line && m.userId !== me.id)?.id
  const members = <button className={`btn ghost members ${(flat ? side : info) ? 'open' : ''}`} aria-expanded={flat ? side : info} onClick={() => (flat ? beside() : setInfo(!info))}>{chat.members.length === 1 ? 'Only you' : <><UsersRound size={14} />{chat.members.length}<span className="word"> members</span></>}{here > 0 && <span className="here" title={`${here} online`}>{here}<span className="word"> online</span></span>}<ChevronDown size={15} /></button>
  return (
    <div className={`thread ${flat ? 'flat' : ''} ${chat.discord ? 'linked' : ''} ${over ? 'over' : ''}`} onDragOver={e => { if (!readOnly && accepts(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setOver(e) } }}
      onDragLeave={left}
      onDrop={e => { setOver(false); if (!readOnly && accepts(e)) { e.preventDefault(); composer.current?.drop(e.dataTransfer) } }}>
      {over && <div className="drop-here">Drop to share</div>}
      <header className={other?.banner ? 'bannered' : ''} style={bannerStyle(other)}>
        {onBack && <IconButton label="Back to chats" onClick={onBack}><ArrowLeft size={18} /></IconButton>}
        {other ? <button type="button" className="other" title="Show profile" onClick={e => showCard(other, e.currentTarget)}><Avatar user={other} online={friends.find(f => f.id === other.id)?.online ?? false} size={28} /><span><b><Named user={other} name={titleOf(chat, me.id)} /></b>{(other.focus?.text || other.status) && <small>{other.focus?.text || other.status}</small>}</span>{other.focus && <em className="at-focus"><Target size={14} /><span>Focusing until {timeOf(other.focus.until)}</span></em>}</button>
          : <><GroupFace chat={chat} size={28} /><b title={titleOf(chat, me.id)}>{titleOf(chat, me.id)}</b></>}
        {chat.type === 'group' && <button type="button" className={`btn ghost to-media ${media ? 'on' : ''}`} aria-pressed={media} aria-label="Media" title={media ? 'Back to the messages' : 'All pictures of this group'} onClick={() => { setFinding(false); setMedia(!media) }}><Images size={15} /><span className="word">Media</span></button>}
        <button className="icon-btn star" aria-pressed={chat.favorite} aria-label={starred} title={starred} onClick={() => void setFavorite(chat.id, !chat.favorite)}><Star size={17} /></button>
        <IconButton label="Search and shared media" aria-expanded={finding} onClick={() => { setMedia(false); setFinding(!finding) }}><Search size={17} /></IconButton>
        <IconButton label="Chat options" onClick={e => openMenu(e.currentTarget, [muteItem(chat), { label: starred, icon: Star, run: () => setFavorite(chat.id, !chat.favorite) }, editItem(chat)])}><Ellipsis size={18} /></IconButton>
        {chat.type === 'group' && members}
        {flat && other && <IconButton className={side ? 'on' : ''} label={side ? 'Hide their profile' : 'Show their profile'} aria-pressed={side} onClick={beside}><CircleUserRound size={18} /></IconButton>}
      </header>
      {chat.discord && <p className={`linked ${chat.discord.trouble ? 'bad' : ''}`} title={`${chat.discord.server}, #${chat.discord.channel}`}><Link2 size={14} /><span>{chat.discord.trouble ?? <>Also on Discord, in <b>#{chat.discord.channel}</b> on {chat.discord.server}. Everyone there sees this chat.</>}</span></p>}
      {info && !flat && <GroupInfo chat={chat} onLeft={onLeft} />}
      {pins.length > 0 && <Pins pins={pins} readOnly={readOnly} onJump={id => void jump(id)} />}
      {finding && <Finder chatId={chat.id} people={people} onClose={() => setFinding(false)} onJump={id => { setFinding(false); void jump(id) }} />}
      <PingOffer />
      <div className="thread-room">
      {media && <Media chatId={chat.id} people={people} onClose={() => setMedia(false)} onJump={id => { setMedia(false); void jump(id) }} />}
      <div className="scroll messages" inert={media} ref={list} onScroll={() => void scroll()} role="log" aria-label="Messages">
        {thread?.done && !messages.length && <div className="state"><p className="dim">Nothing here yet. Say hello.</p></div>}
        {messages.map((m, i) => {
          const prev = messages[i - 1]
          const day = dayOf(m.createdAt) !== (prev && dayOf(prev.createdAt))
          const lead = day || !!m.reply || prev.userId !== m.userId || prev.outside?.name !== m.outside?.name || m.createdAt - prev.createdAt > 5 * 60_000
          return (
            <Fragment key={m.id}>
              {day && <Day t={m.createdAt} />}
              {m.id === firstNew && <p className="new-line" role="separator">New messages</p>}
              <Message m={m} owner={owner} lead={lead || m.id === firstNew} group={chat.type !== 'dm'} flat={flat} people={people} readOnly={readOnly} on={on} />
            </Fragment>
          )
        })}
        {writers.length > 0 && <p className="typing"><i /><i /><i />{writers.length > 2 ? `${writers.length} people are` : `${writers.join(' and ')} ${writers.length > 1 ? 'are' : 'is'}`} typing</p>}
      </div>
      <div className="foot" inert={media}>
      {!atEnd && <button type="button" className="to-end" aria-label="To the newest message" title="To the newest message" onClick={toEnd}><ArrowDown size={18} />{chat.unread > 0 && <b className="badge">{upTo99(chat.unread)}</b>}</button>}
      {readOnly ? <p className="readonly dim">You’re not friends anymore, so this chat is read-only.</p> : (
        <Composer ref={composer} chatId={chat.id} people={others} everyone={owner} focus={focus} reply={reply} replyName={reply && (reply.outside ? onDiscord(reply.outside) : reply.userId === me.id ? 'yourself' : people.get(reply.userId)?.displayName ?? 'Former member')} onReply={setReply} onSent={() => { stick.current = true; setAtEnd(true); setLine(null) }}
          editing={editing} onEdit={setEditing} onEditLast={() => { const m = messages.findLast(m => m.userId === me.id && !m.outside && m.body && m.attachment?.kind !== 'poll'); if (m) on.edit(m) }} />
      )}
      </div>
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
