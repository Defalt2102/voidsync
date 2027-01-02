import { Fragment, memo, useState, type MouseEvent, type ReactNode } from 'react'
import { Ellipsis, Pencil, Pin, PinOff, Reply, SmilePlus, Trash2 } from 'lucide-react'
import { onDiscord, type Message as Msg, type Outsider, type User } from '../../../../shared/types.ts'
import { EVERYONE, mentionPattern } from '../../../../shared/mentions.ts'
import { inWords } from '../../../../shared/emotes.ts'
import { withEmotes } from '../../components/Emote.tsx'
import { onlyEmotes } from '../../state/emotes.ts'
import { Avatar } from '../../components/ui.tsx'
import { showCard } from '../../components/ProfileCard.tsx'
import { copyItem, offer, openMenu, type Section } from '../../lib/menu.ts'
import { radioItem } from '../../state/radio.ts'
import type { Spot } from '../../lib/popover.ts'
import { useSession } from '../../state/session.ts'
import { deleteMessage, gist, pinMessage, react, useOnline, useSocial } from '../../state/social.ts'
import { several } from '../../lib/crowd.ts'
import { hinting } from '../../components/Hint.tsx'
import { Clock } from './When.tsx'
import { Reacted } from './Reacted.tsx'
import { swipeAside } from '../../lib/swipe.ts'
import { splitPosts } from '../../lib/posts.ts'
import { Attachment, isMedia, MediaActions } from './Attachment.tsx'
import { Poll } from './Poll.tsx'
import { Named } from '../../components/flair/Named.tsx'
import { PostCard } from './PostCard.tsx'

/** Links, and the names of people who were pinged. */
export function linkify(s: string, pinged: User[], me: number, everyone = false): ReactNode[] {
  const pattern = mentionPattern([...(everyone ? [EVERYONE] : []), ...pinged.map(u => u.username)])
  const names = (part: string, k: number) => (pattern ? part.split(pattern).map((p, i) => {
    if (i % 2 && everyone && p.toLowerCase() === EVERYONE) return <b key={`${k}-${i}`} className={`mention all ${pinged.some(u => u.id === me) ? 'you' : ''}`}>@everyone</b>
    const u = i % 2 && pinged.find(u => u.username.toLowerCase() === p.toLowerCase())
    return u ? <b key={`${k}-${i}`} className={`mention ${u.id === me ? 'you' : ''}`} title={`@${u.username}`} onClick={e => showCard(u, e.currentTarget)}>@{u.displayName}</b> : <Fragment key={`${k}-${i}`}>{withEmotes(p)}</Fragment>
  }) : [<Fragment key={k}>{withEmotes(part)}</Fragment>])
  return s.split(/(https?:\/\/[^\s<>"]+)/).flatMap((p, i) => (i % 2 ? <a key={i} href={p} target="_blank" rel="noreferrer nofollow">{p}</a> : names(p, i)))
}
const former = { displayName: 'Former member', hue: 0, avatar: null }
export interface Actions { edit: (m: Msg) => void; reply: (m: Msg) => void; pick: (m: Msg, at: Spot) => void; jump: (id: number) => void }

/** One message. `lead` is the first of several in a row. The handlers in `on` never change. */
export const Message = memo(function Message({ m, owner, lead, group, flat, people, readOnly, on }: {
  m: Msg; /** This person owns the group, and may delete what others wrote. */ owner: boolean; lead: boolean; group: boolean; /** One below the other with everyone's picture on the left, as in Application mode. */ flat?: boolean; people: Map<number, User>; readOnly: boolean; on: Actions
}) {
  const me = useSession(s => s.me!.id), mine = m.userId === me
  const [sure, setSure] = useState(false), online = useOnline(m.userId) || mine
  const { posts, rest } = splitPosts(m.body)
  // People who only wrote on Discord have no profile here.
  const known = people.get(m.userId), who = known ?? (m.outside ? { displayName: m.outside.name, hue: 275, avatar: m.outside.avatar } : former)
  const nameOf = (id: number, outside?: Outsider) => (outside ? onDiscord(outside) : id === me ? 'You' : people.get(id)?.displayName ?? former.displayName)
  // Keeps the cursor in the message box.
  const stay = (e: MouseEvent) => e.preventDefault()
  const more = (song = false): Section[] => [[song && radioItem(m.body), !readOnly && mine && !m.outside && (!!m.body || !!m.attachment) && m.attachment?.kind !== 'poll' && { label: 'Edit message', icon: Pencil, run: () => on.edit(m) },
    !readOnly && { label: m.pinned ? 'Unpin message' : 'Pin message', icon: m.pinned ? PinOff : Pin, run: () => pinMessage(m, !m.pinned) },
    !!m.body && copyItem('Copy message', inWords(m.body)), (mine || owner) && { label: 'Delete message', icon: Trash2, danger: true, run: () => setSure(true) }]]
  const blocked = useSocial(s => s.blocked.some(b => b.id === m.userId)), [shown, setShown] = useState(false)
  if (blocked && !shown) return <div className="msg lead" data-id={m.id}><button type="button" className="btn ghost dim" onClick={() => setShown(true)}>Message from someone you blocked. Show it</button></div>
  // Under pictures and posts there's room for all buttons, next to them they'd be far away.
  const post = posts.length > 0 || isMedia(m.attachment), [, look] = useState(0)
  const add = <button type="button" className="add" aria-label="Add a reaction" title="Add a reaction" onMouseDown={stay} onClick={e => { const r = e.currentTarget.getBoundingClientRect(); on.pick(m, { x: r.x, y: r.bottom + 6, by: e.currentTarget }) }}><SmilePlus size={16} /></button>
  const also = <>{!readOnly && <button type="button" aria-label="Reply" title="Reply" onMouseDown={stay} onClick={() => on.reply(m)}><Reply size={16} /></button>}
    <button type="button" aria-label="More" title="More" onMouseDown={stay} onClick={e => openMenu(e.currentTarget, ...more(true))}><Ellipsis size={16} /></button></>
  const time = <Clock t={m.createdAt} />
  return (
    <div className={`msg ${flat ? 'flat' : mine ? 'mine' : ''} ${lead ? 'lead' : ''} ${m.mentions.includes(me) ? 'to-me' : ''} ${readOnly ? '' : 'swipes'}`} data-id={m.id} tabIndex={-1}
      onPointerDown={readOnly ? undefined : e => swipeAside(e, () => on.reply(m))}
      onContextMenu={e => {
        const at = { x: e.clientX, y: e.clientY }
        offer(e, [!readOnly && { label: 'Reply', icon: Reply, run: () => on.reply(m) }, !readOnly && { label: 'Add a reaction', icon: SmilePlus, run: () => on.pick(m, at) }, radioItem(m.body), ...more()[0]])
      }}>
      {!readOnly && <Reply className="pull" size={18} aria-hidden />}
      {(flat || (!mine && group)) && (lead ? <button type="button" className="face-btn" aria-label={`Profile of ${who.displayName}`} disabled={!('id' in who)} onClick={e => 'id' in who && showCard(who, e.currentTarget)}><Avatar user={who} online={people.has(m.userId) ? online : undefined} size={flat ? 40 : 26} /></button> : <i className="pad-avatar" />)}
      <div className="bubble">{lead ? <small className="by" style={{ '--h': who.hue } as any}>{(flat || m.outside || (!mine && group)) && <b><Named user={who} name={m.outside && onDiscord(m.outside)} /></b>}{time}</small> : <span className="later">{time}</span>}
        {m.reply && <button type="button" className="quote" title="Go to this message" onClick={() => on.jump(m.reply!.id)}><b>{nameOf(m.reply.userId, m.reply.outside)}</b><span>{gist(m.reply)}</span></button>}
        {rest && <p className={onlyEmotes(rest) ? 'big' : ''}>{linkify(rest, m.mentions.flatMap(id => people.get(id) ?? []), me, m.everyone)}{m.edited && <small className="edited">edited</small>}</p>}
        {posts.map(p => <PostCard key={p.id} post={p} />)}
        {m.attachment?.kind === 'poll' && <Poll m={m} a={m.attachment} people={people} readOnly={readOnly} />}
        {m.attachment && <Attachment a={m.attachment} mine={mine} onShow={() => look(n => n + 1)} />}
        {(m.reactions.length > 0 || post) && <div className="reactions">{m.reactions.map(r => {
          const names = several(r.users.map(u => nameOf(u)))
          return <button key={r.emoji} type="button" disabled={readOnly} aria-pressed={r.users.includes(me)} {...hinting(() => <Reacted chat={m.conversationId} id={m.id} emoji={r.emoji} people={people} />)} aria-label={`${inWords(r.emoji)} from ${names}`} onMouseDown={stay} onClick={() => void react(m, r.emoji)}>{withEmotes(r.emoji)}<b key={r.users.length}>{r.users.length}</b></button>
        })}{post && <span className="acts">{!readOnly && add}{m.attachment && <MediaActions a={m.attachment} mine={mine} />}{(!readOnly || mine) && also}</span>}</div>}
        {sure && <div className="sure" role="alert"><span>{m.outside ? 'Delete it here for everyone? It stays on Discord.' : 'Delete it for everyone?'}</span><button type="button" className="btn danger" autoFocus onClick={() => { setSure(false); void deleteMessage(m) }}>Delete</button><button type="button" className="btn" onClick={() => setSure(false)}>Keep</button></div>}
        {!sure && !post && (!readOnly || mine) && <div className="tools">
          {!readOnly && add}{also}
        </div>}
      </div>
    </div>
  )
})
