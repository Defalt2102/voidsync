/** Finds words in a chat, and shows every picture, video and link shared there. */
import { useEffect, useRef, useState } from 'react'
import { Film, Search, X } from 'lucide-react'
import { onDiscord, type Attachment, type Message, type User } from '../../../../shared/types.ts'
import { IconButton } from '../../components/ui.tsx'
import { errorText } from '../../lib/api.ts'
import { useThumb } from '../../lib/thumb.ts'
import { relative, useNow } from '../../lib/time.ts'
import { useSession } from '../../state/session.ts'
import { find, gist } from '../../state/social.ts'
import { inWords } from '../../../../shared/emotes.ts'
import './finder.css'

export type What = 'all' | 'media' | 'links'
const tabs: [What, string][] = [['all', 'Messages'], ['media', 'Media'], ['links', 'Links']]

export function Finder({ chatId, people, onJump, onClose }: { chatId: number; people: Map<number, User>; onJump: (id: number) => void; onClose: () => void }) {
  const [what, setWhat] = useState<What>('all'), [q, setQ] = useState(''), now = useNow(), me = useSession(s => s.me!.id)
  const [found, setFound] = useState<{ items: Message[]; more: boolean; busy: boolean; error: string }>({ items: [], more: false, busy: false, error: '' })
  const turn = useRef(0)
  async function load(before?: number) {
    const mine = before ? turn.current : ++turn.current
    setFound(f => ({ ...f, busy: true, error: '' }))
    try {
      const items = await find(chatId, q.trim(), what, before)
      if (mine === turn.current) setFound(f => ({ items: before ? [...f.items, ...items] : items, more: items.length === 40, busy: false, error: '' }))
    } catch (e) { if (mine === turn.current) setFound(f => ({ ...f, busy: false, error: errorText(e) })) }
  }
  const idle = what === 'all' && !q.trim()
  useEffect(() => {
    if (idle) { turn.current++; return setFound({ items: [], more: false, busy: false, error: '' }) }
    const t = setTimeout(() => void load(), q ? 220 : 0)
    return () => clearTimeout(t)
  }, [q, what, chatId])
  return (
    <div className="finder" onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }}>
      <div className="row"><Search size={16} /><input autoFocus value={q} maxLength={100} placeholder="Search this chat" aria-label="Search this chat" onChange={e => setQ(e.target.value)} />
        <IconButton label="Close search" onClick={onClose}><X size={17} /></IconButton></div>
      <div className="tabs" role="tablist">{tabs.map(([w, name]) => <button key={w} role="tab" aria-selected={what === w} onClick={() => { setFound(f => ({ ...f, items: [] })); setWhat(w) }}>{name}</button>)}</div>
      <div className="scroll" onScroll={e => { const el = e.currentTarget; if (found.more && !found.busy && el.scrollHeight - el.scrollTop - el.clientHeight < 200) void load(found.items.at(-1)!.id) }}>
        {found.error ? <p className="error">{found.error}</p> : idle ? <p className="dim note">Type a word, or look through media and links.</p>
          : !found.items.length && !found.busy ? <p className="dim note">{q.trim() ? 'Nothing found.' : what === 'media' ? 'No pictures or videos yet.' : 'No links yet.'}</p> : null}
        <div className={what === 'media' ? 'media-grid' : ''}>
          {found.items.map(m => (what === 'media' && m.attachment ? (m.attachment.kind === 'stack' ? m.attachment.items : [m.attachment as Shown]).map((a, i) => <Tile key={`${m.id}-${i}`} a={a} mine={m.userId === me} onOpen={() => onJump(m.id)} />)
            : <button type="button" key={m.id} className="hit" onClick={() => onJump(m.id)}><b>{m.outside ? onDiscord(m.outside) : m.userId === me ? 'You' : people.get(m.userId)?.displayName ?? 'Former member'}</b><time>{relative(m.createdAt, now)}</time>
              <span>{what === 'links' ? m.body.match(/https?:\/\/\S+/)?.[0] : inWords(m.body) || (m.attachment && 'title' in m.attachment && m.attachment.title) || gist(m)}</span></button>))}
        </div>
      </div>
    </div>
  )
}
type Shown = Extract<Attachment, { kind: 'image' | 'video' | 'gif' | 'art' }>
function Tile({ a, mine, onOpen }: { a: Shown; mine: boolean; onOpen: () => void }) {
  const small = (a.kind !== 'video' && a.kind !== 'art' && a.thumb) || a.src, { ref, src, failed, onError } = useThumb(small, 140, true), open = useSession(s => !!s.me?.explicit)
  const veil = 'explicit' in a && a.explicit && !open && !mine
  return (
    <button type="button" className={`tile ${veil ? 'blurred' : ''}`} aria-label={`Go to ${veil ? 'an explicit picture' : a.title || 'this picture'}`} title={veil ? 'Explicit' : a.title || undefined} onClick={onOpen}>
      {failed ? <small>Gone</small> : a.kind === 'video' ? <><video src={a.src} muted preload="metadata" /><Film size={15} /></> : <img ref={ref} src={src} alt="" loading="lazy" draggable={false} referrerPolicy="no-referrer" onError={onError} />}
    </button>
  )
}
