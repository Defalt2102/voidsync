/** The room's chat: beside the picture, below it, or in a window of its own. */
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Copy, PictureInPicture2, Reply, Trash2, X } from 'lucide-react'
import type { Room, RoomNote, User } from '../../../../shared/types.ts'
import { inWords } from '../../../../shared/emotes.ts'
import { showCard } from '../../components/ProfileCard.tsx'
import { Avatar, IconButton } from '../../components/ui.tsx'
import { calm } from '../../lib/calm.ts'
import { ART, PIC } from '../../lib/drag.ts'
import { offer } from '../../lib/menu.ts'
import { copyText } from '../../lib/save.ts'
import { onlyEmotes } from '../../state/emotes.ts'
import { deleteNote, seeNotes, useNotes } from '../../state/notes.ts'
import { useSession } from '../../state/session.ts'
import { called, gist, useSocial } from '../../state/social.ts'
import { Clock } from '../chat/When.tsx'
import { Attachment, MediaActions } from '../chat/Attachment.tsx'
import { Composer, type Handle } from '../chat/Composer.tsx'
import { Named } from '../../components/flair/Named.tsx'
import { useOver } from '../../lib/over.ts'
import { linkify } from '../chat/Message.tsx'

const none: RoomNote[] = [], former = { displayName: 'Former member', hue: 0, avatar: null }
const accepts = (e: DragEvent) => ['Files', ART, PIC].some(t => e.dataTransfer.types.includes(t))

/** Shows the message an answer is about, if it's still there. */
function jump(from: Element, id: number) {
  const to = from.closest('.wr-notes')?.querySelector(`[data-note="${id}"]`)
  to?.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' })
  to?.animate({ background: ['color-mix(in srgb, var(--accent) 30%, transparent)', 'transparent'] }, 1400)
}

export function Talk({ room, apart, onApart, onClose }: { room: Room; /** In its own window. */ apart?: boolean; onApart: () => void; onClose: () => void }) {
  const talk = useNotes(s => s[room.id]), me = useSession(s => s.me!.id), notes = talk?.notes ?? none, last = notes.at(-1)?.id
  const list = useRef<HTMLDivElement>(null), stick = useRef(true), composer = useRef<Handle>(null), { over, set: setOver, left } = useOver()
  const [reply, setReply] = useState<RoomNote | null>(null), whoIs = (id: number) => room.members.find(m => m.id === id) ?? talk?.people[id], nameOf = (id: number) => { const u = whoIs(id); return id === me ? 'You' : u ? called(u) : former.displayName }
  const answer = useCallback((n: RoomNote) => { setReply(n); composer.current?.focus() }, [])
  useLayoutEffect(() => { if (stick.current) list.current!.scrollTop = list.current!.scrollHeight }, [last, notes.length])
  useEffect(() => { seeNotes(room.id) }, [last, room.id])
  useEffect(() => {
    const el = list.current!, ro = new ResizeObserver(() => { if (stick.current) el.scrollTop = el.scrollHeight })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return (
    <aside className={`talk ${apart ? 'apart' : ''}`} aria-label="Room chat" onDragOver={e => { if (accepts(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setOver(e) } }}
      onDragLeave={left} onDrop={e => { setOver(false); if (accepts(e)) { e.preventDefault(); composer.current?.drop(e.dataTransfer) } }}>
      {over && <div className="drop-here">Drop to share</div>}
      <header><b>{apart ? room.name : 'Room chat'}</b><span className="grow" />
        {apart ? <IconButton label="Back into the watchroom" onClick={onApart}><PictureInPicture2 size={16} /></IconButton> : <>
          <IconButton label="Open the chat in its own window" onClick={onApart}><PictureInPicture2 size={16} /></IconButton>
          <IconButton label="Hide the chat" onClick={onClose}><X size={16} /></IconButton></>}</header>
      <div className="scroll wr-notes" ref={list} role="log" aria-label="Messages in this room" onScroll={e => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40 }}>
        {talk && !notes.length && <div className="hello"><b>Good company makes it better.</b><p>Say hello. What’s written here disappears after a day.</p></div>}
        {notes.map((n, i) => {
          const prev = notes[i - 1]
          return <Note key={n.id} n={n} room={room.id} from={whoIs(n.userId)} quoted={n.reply ? nameOf(n.reply.userId) : undefined} onReply={answer} mine={n.userId === me} can={n.userId === me || room.ownerId === me}
            lead={!prev || prev.userId !== n.userId || n.createdAt - prev.createdAt > 5 * 60_000} />
        })}
      </div>
      <Composer ref={composer} room chatId={room.id} people={room.members} focus={0} reply={reply} replyName={reply && (reply.userId === me ? 'yourself' : nameOf(reply.userId))} editing={null} onReply={setReply} onEdit={() => {}} onEditLast={() => {}} onSent={() => { stick.current = true }} />
    </aside>
  )
}

const Note = memo(function Note({ n, room, from, quoted, onReply, mine, can, lead }: { n: RoomNote; room: number; from?: User; /** Whom it answers. */ quoted?: string; onReply: (n: RoomNote) => void; mine: boolean; can: boolean; lead: boolean }) {
  const blocked = useSocial(s => s.blocked.some(b => b.id === n.userId)), [shown, setShown] = useState(false), [, look] = useState(0), who = from ?? former
  if (blocked && !shown) return <div className="wr-note lead"><button type="button" className="btn ghost dim" onClick={() => setShown(true)}>Message from someone you blocked. Show it</button></div>
  const text = inWords(n.body)
  return (
    <div className={`wr-note ${lead ? 'lead' : ''}`} style={{ '--h': who.hue } as any} data-note={n.id} onContextMenu={e => offer(e, [{ label: 'Reply', icon: Reply, run: () => onReply(n) }, !!text && { label: 'Copy message', icon: Copy, run: () => copyText(text) }, can && { label: 'Delete message', icon: Trash2, danger: true, run: () => deleteNote(room, n.id) }])}>
      {lead ? <button type="button" className="face-btn" aria-label={`Profile of ${who.displayName}`} disabled={!from} onClick={e => from && showCard(from, e.currentTarget)}><Avatar user={who} size={28} /></button> : <i />}
      <div>
        {lead && <small><b>{from ? called(from) : who.displayName}</b><Clock t={n.createdAt} /></small>}
        {n.reply && <button type="button" className="quote" title="Go to this message" onClick={e => jump(e.currentTarget, n.reply!.id)}><b>{quoted}</b><span>{gist(n.reply)}</span></button>}
        {n.body && <p className={onlyEmotes(n.body) ? 'big' : ''}>{linkify(n.body, [], 0)}</p>}
        {n.attachment && <><Attachment a={n.attachment} mine={mine} onShow={() => look(n => n + 1)} />{(n.attachment.kind === 'art' || n.attachment.kind === 'image' || n.attachment.kind === 'gif') && <div className="reactions"><span className="acts"><MediaActions a={n.attachment} mine={mine} /></span></div>}</>}
      </div>
      <span className="wr-acts"><IconButton label="Reply" onClick={() => onReply(n)}><Reply size={14} /></IconButton>
        {can && <IconButton label="Delete message" onClick={() => void deleteNote(room, n.id)}><Trash2 size={14} /></IconButton>}</span>
    </div>
  )
})

/** The newest messages, over the picture for a moment while the chat isn't open. */
export function Passing({ room }: { room: Room }) {
  const notes = useNotes(s => s[room.id]?.notes) ?? none, people = useNotes(s => s[room.id]?.people), me = useSession(s => s.me!.id), blocked = useSocial(s => s.blocked)
  const [since] = useState(() => notes.at(-1)?.id ?? 0), [, look] = useState(0)
  const now = notes.filter(n => n.id > since && n.userId !== me && Date.now() - n.createdAt < 8000 && !blocked.some(b => b.id === n.userId)).slice(-3)
  useEffect(() => { if (!now.length) return; const t = setTimeout(() => look(n => n + 1), 1000); return () => clearTimeout(t) })
  return <div className="passing" aria-hidden>{now.map(n => { const who = room.members.find(m => m.id === n.userId) ?? people?.[n.userId]; return who && <p key={n.id}><Avatar user={who} size={20} /><b><Named user={who} name={called(who)} /></b><span>{n.body ? linkify(n.body, [], 0) : n.attachment?.kind === 'gif' ? 'sent a GIF' : n.attachment?.kind === 'video' ? 'sent a video' : 'sent a picture'}</span></p> })}</div>
}

/** A small window that stays above others where the browser can do that. Has to come from a click. */
export async function openApart(): Promise<Window | null> {
  const pip = (window as any).documentPictureInPicture
  const w: Window | null = await pip?.requestWindow({ width: 380, height: 580 }).catch(() => null) ?? window.open('', '', 'popup,width=380,height=580')
  if (!w) return null
  const { document: d } = w, from = document.documentElement
  d.title = 'Room chat'
  for (const s of document.querySelectorAll<HTMLElement>('style, link[rel=stylesheet]')) {
    const copy = s.cloneNode(true) as HTMLLinkElement
    if (s instanceof HTMLLinkElement) copy.href = s.href
    d.head.append(copy)
  }
  // Theme, accent and text size follow the page.
  const dress = () => { for (const a of from.attributes) if (a.name !== 'class') d.documentElement.setAttribute(a.name, a.value) }
  dress()
  const seen = new MutationObserver(dress), leave = () => w.close()
  seen.observe(from, { attributes: true })
  addEventListener('pagehide', leave)
  const t = setInterval(() => { if (w.closed) { clearInterval(t); seen.disconnect(); removeEventListener('pagehide', leave) } }, 1000)
  return w
}
export function Apart({ to, onClosed, children }: { to: Window; onClosed: () => void; children: ReactNode }) {
  const end = useRef(onClosed)
  end.current = onClosed
  useEffect(() => {
    const t = setInterval(() => { if (to.closed) end.current() }, 300)
    return () => { clearInterval(t); to.close() }
  }, [to])
  return createPortal(<div className="room room-apart">{children}</div>, to.document.body)
}
