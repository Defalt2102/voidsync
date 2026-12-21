import { Fragment, memo, type MouseEvent, type ReactNode } from 'react'
import { Reply, SmilePlus } from 'lucide-react'
import type { Message as Msg, User } from '../../../../shared/types.ts'
import { mentionPattern } from '../../../../shared/mentions.ts'
import { inWords } from '../../../../shared/emotes.ts'
import { withEmotes } from '../../components/Emote.tsx'
import { onlyEmotes } from '../../state/emotes.ts'
import { Avatar } from '../../components/ui.tsx'
import { copyItem, offer } from '../../lib/menu.ts'
import type { Spot } from '../../lib/popover.ts'
import { useSession } from '../../state/session.ts'
import { gist, react } from '../../state/social.ts'
import { Attachment } from './Attachment.tsx'

/** Links, and the names of people who were pinged. */
function linkify(s: string, pinged: User[], me: number): ReactNode[] {
  const pattern = mentionPattern(pinged.map(u => u.username))
  const names = (part: string, k: number) => (pattern ? part.split(pattern).map((p, i) => {
    const u = i % 2 && pinged.find(u => u.username.toLowerCase() === p.toLowerCase())
    return u ? <b key={`${k}-${i}`} className={`mention ${u.id === me ? 'you' : ''}`} title={`@${u.username}`}>@{u.displayName}</b> : <Fragment key={`${k}-${i}`}>{withEmotes(p)}</Fragment>
  }) : [<Fragment key={k}>{withEmotes(part)}</Fragment>])
  return s.split(/(https?:\/\/[^\s<>"]+)/).flatMap((p, i) => (i % 2 ? <a key={i} href={p} target="_blank" rel="noreferrer nofollow">{p}</a> : names(p, i)))
}
const former = { displayName: 'Former member', hue: 0, avatar: null }
export interface Actions { reply: (m: Msg) => void; pick: (m: Msg, at: Spot) => void; jump: (id: number) => void }

/** One message. `lead` is the first of several in a row. The handlers in `on` never change. */
export const Message = memo(function Message({ m, lead, group, people, readOnly, on }: {
  m: Msg; lead: boolean; group: boolean; people: Map<number, User>; readOnly: boolean; on: Actions
}) {
  const me = useSession(s => s.me!.id), mine = m.userId === me
  const who = people.get(m.userId) ?? former
  const nameOf = (id: number) => (id === me ? 'You' : people.get(id)?.displayName ?? former.displayName)
  // Keeps the cursor in the message box.
  const stay = (e: MouseEvent) => e.preventDefault()
  return (
    <div className={`msg ${mine ? 'mine' : ''} ${lead ? 'lead' : ''} ${m.mentions.includes(me) ? 'to-me' : ''}`} data-id={m.id} tabIndex={-1}
      onContextMenu={e => {
        const at = { x: e.clientX, y: e.clientY }
        offer(e, [!readOnly && { label: 'Reply', icon: Reply, run: () => on.reply(m) }, !readOnly && { label: 'Add a reaction', icon: SmilePlus, run: () => on.pick(m, at) }, !!m.body && copyItem('Copy message', inWords(m.body))])
      }}>
      {!mine && group && (lead ? <Avatar user={who} size={26} /> : <i className="pad-avatar" />)}
      <div className="bubble">{!mine && lead && group && <small>{who.displayName}</small>}
        {m.reply && <button type="button" className="quote" title="Go to this message" onClick={() => on.jump(m.reply!.id)}><b>{nameOf(m.reply.userId)}</b><span>{gist(m.reply)}</span></button>}
        {m.body && <p className={onlyEmotes(m.body) ? 'big' : ''} title={new Date(m.createdAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}>{linkify(m.body, m.mentions.flatMap(id => people.get(id) ?? []), me)}</p>}
        {m.attachment && <Attachment a={m.attachment} />}
        {m.reactions.length > 0 && <div className="reactions">{m.reactions.map(r => {
          const names = r.users.map(nameOf).join(', ')
          return <button key={r.emoji} type="button" disabled={readOnly} aria-pressed={r.users.includes(me)} title={names} aria-label={`${inWords(r.emoji)} from ${names}`} onMouseDown={stay} onClick={() => void react(m, r.emoji)}>{withEmotes(r.emoji)}<b key={r.users.length}>{r.users.length}</b></button>
        })}</div>}
        {!readOnly && <div className="tools">
          <button type="button" aria-label="Add a reaction" title="Add a reaction" onMouseDown={stay} onClick={e => { const r = e.currentTarget.getBoundingClientRect(); on.pick(m, { x: r.x, y: r.bottom + 6, by: e.currentTarget }) }}><SmilePlus size={16} /></button>
          <button type="button" aria-label="Reply" title="Reply" onMouseDown={stay} onClick={() => on.reply(m)}><Reply size={16} /></button>
        </div>}
      </div>
    </div>
  )
})
