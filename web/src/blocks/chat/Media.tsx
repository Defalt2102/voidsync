/** Every picture of a group on one page, newest first, by month. In place of the messages, which stay where they are below it. */
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, MessageSquare } from 'lucide-react'
import { onDiscord, type Message, type Piece, type User } from '../../../../shared/types.ts'
import { Avatar, IconButton } from '../../components/ui.tsx'
import { errorText } from '../../lib/api.ts'
import { show } from '../../lib/inside.ts'
import { onLive, onReconnect } from '../../lib/live.ts'
import { offer } from '../../lib/menu.ts'
import { useSession } from '../../state/session.ts'
import { find, useSocial } from '../../state/social.ts'
import { openArt } from '../../state/ui.ts'
import { uncovered } from './Attachment.tsx'
import { Named } from '../../components/flair/Named.tsx'
import { Tile, viewOf } from './Stack.tsx'
import './media.css'

type What = 'pictures' | 'videos' | 'gifs'
const tabs: [What, string, string][] = [['pictures', 'Pictures', 'No pictures yet. Drop one into the chat, and it shows up here.'], ['videos', 'Videos', 'No videos yet.'], ['gifs', 'GIFs', 'No GIFs yet.']]
const PAGE = 40
/** The parts of a message that belong on a page. */
function piecesOf(m: Message, what: What): Piece[] {
  const a = m.attachment
  if (what === 'gifs') return a?.kind === 'gif' ? [{ ...a, kind: 'image' }] : []
  const all: Piece[] = !a ? [] : a.kind === 'stack' ? a.items : a.kind === 'image' || a.kind === 'video' || a.kind === 'art' ? [a] : []
  return all.filter(p => (p.kind === 'video' || (p.kind === 'art' && !!p.art?.video)) === (what === 'videos'))
}
interface One { key: string; a: Piece; m: Message; open: boolean }
const month = (t: number) => new Date(t).toLocaleDateString('en', { month: 'long', year: 'numeric' })

export function Media({ chatId, people, onJump, onClose }: { chatId: number; people: Map<number, User>; onJump: (id: number) => void; onClose: () => void }) {
  const me = useSession(s => s.me!), blocked = useSocial(s => s.blocked), [what, setWhat] = useState<What>('pictures'), [, look] = useState(0)
  const [got, setGot] = useState<{ all: Message[]; more: boolean; busy: boolean; error: string }>({ all: [], more: true, busy: true, error: '' })
  const turn = useRef(0), box = useRef<HTMLDivElement>(null), end = useRef<HTMLDivElement>(null)
  async function load(before?: number) {
    const mine = before ? turn.current : ++turn.current
    setGot(g => ({ ...g, busy: true, error: '' }))
    try {
      const items = await find(chatId, '', what, before)
      // Something may have been sent meanwhile.
      if (mine === turn.current) setGot(g => { const had = before ? g.all : g.all.filter(m => m.id > (items[0]?.id ?? 0)), ids = new Set(had.map(m => m.id)); return { all: [...had, ...items.filter(m => !ids.has(m.id))], more: items.length === PAGE, busy: false, error: '' } })
    } catch (e) { if (mine === turn.current) setGot(g => ({ ...g, busy: false, error: errorText(e) })) }
  }
  useEffect(() => {
    setGot({ all: [], more: true, busy: true, error: '' }); box.current?.scrollTo(0, 0); void load()
    const off = [onLive(e => {
      if (e.t === 'message' && e.message.conversationId === chatId && piecesOf(e.message, what).length) setGot(g => (g.all.some(m => m.id === e.message.id) ? g : { ...g, all: [e.message, ...g.all] }))
      if (e.t === 'message-gone' && e.conversationId === chatId) setGot(g => ({ ...g, all: g.all.filter(m => m.id !== e.messageId) }))
    }), onReconnect(() => { setGot(g => ({ ...g, all: [] })); void load() })]
    return () => { turn.current++; off.forEach(f => f()) }
  }, [chatId, what])
  // More comes before the end is in sight, also when a page had too little to fill the window.
  const last = got.all.at(-1)?.id
  useEffect(() => {
    if (!got.more || got.busy || got.error || !last) return
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); void load(last) } }, { root: box.current, rootMargin: '700px' })
    io.observe(end.current!)
    return () => io.disconnect()
  }, [got.more, got.busy, got.error, last])
  useEffect(() => { box.current?.focus({ preventScroll: true }) }, [])

  const months = useMemo(() => {
    const out: { name: string; items: One[] }[] = [], not = new Set(blocked.map(b => b.id))
    for (const m of got.all) {
      if (not.has(m.userId)) continue
      const items = piecesOf(m, what).map((a, i): One => ({ key: `${m.id}-${i}`, a, m, open: !!me.explicit || m.userId === me.id })), name = month(m.createdAt)
      if (!items.length) continue
      if (out.at(-1)?.name === name) out.at(-1)!.items.push(...items); else out.push({ name, items })
    }
    return out
  }, [got.all, what, blocked, me.explicit])
  const covered = (o: One) => !!o.a.explicit && !o.open && !uncovered.has(o.a.src)
  function view(o: One) {
    if (covered(o)) { uncovered.add(o.a.src); return look(n => n + 1) }
    const all = months.flatMap(m => m.items).filter(x => !covered(x)), art = o.a.kind === 'art' && o.a.art
    if (art) { const arts = all.flatMap(x => (x.a.kind === 'art' && x.a.art ? [x.a.art] : [])); return openArt(arts, arts.indexOf(art)) }
    show({ ...viewOf(o.a), among: all.filter(x => !(x.a.kind === 'art' && x.a.art)).map(x => viewOf(x.a)) })
  }
  const from = (m: Message) => { const u = people.get(m.userId); return m.outside ? { displayName: onDiscord(m.outside), hue: 0, avatar: m.outside.avatar } : u ?? { displayName: 'Former member', hue: 0, avatar: null } }
  return (
    <section className="shared-media" aria-label="Media of this group" onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }}>
      <div className="kinds"><IconButton label="Back to the messages" onClick={onClose}><ArrowLeft size={17} /></IconButton>
        <div className="tabs" role="tablist">{tabs.map(([w, name]) => <button key={w} type="button" role="tab" aria-selected={what === w} onClick={() => setWhat(w)}>{name}</button>)}</div></div>
      <div className="scroll" ref={box} tabIndex={-1}>
        {months.map(({ name, items }) => (
          <div className="month" key={name}><h4>{name}</h4><div className="wall">{items.map(o => { const who = from(o.m); return (
            <div className="one" key={o.key} onContextMenu={e => offer(e, [{ label: 'Go to message', icon: MessageSquare, run: () => onJump(o.m.id) }])}>
              <Tile a={o.a} span={3} covered={covered(o)} onOpen={() => view(o)} />
              <button type="button" className="by-whom" title="Go to this message" onClick={() => onJump(o.m.id)}><Avatar user={who} size={20} /><span><Named user={who} /></span><time>{new Date(o.m.createdAt).toLocaleDateString('en', { month: 'short', day: 'numeric' })}</time></button>
            </div>) })}</div></div>))}
        {got.error ? <p className="error" role="alert">{got.error} <button type="button" className="btn" onClick={() => void load(last)}>Try again</button></p> : !months.length && !got.busy && !got.more && <p className="dim none">{tabs.find(t => t[0] === what)![2]}</p>}
        <div ref={end} className="end" />
      </div>
    </section>
  )
}
