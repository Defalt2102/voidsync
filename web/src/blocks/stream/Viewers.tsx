/** Who's watching with you: faces, and a list of everyone. Those who don't watch only see how many do. */
import { useEffect, useRef, useState } from 'react'
import { Eye } from 'lucide-react'
import type { Live } from '../../../../shared/types.ts'
import { showCard } from '../../components/ProfileCard.tsx'
import { Avatar } from '../../components/ui.tsx'
import { several } from '../../lib/crowd.ts'
import { useSession } from '../../state/session.ts'
import { called } from '../../state/social.ts'

const FACES = 4
export function Viewers({ live }: { live: Live }) {
  const me = useSession(s => s.me!.id), [open, setOpen] = useState(false), box = useRef<HTMLSpanElement>(null), who = [...live.who ?? []].sort((a, b) => Number(b.id === me) - Number(a.id === me)), name = (u: typeof who[0]) => (u.id === me ? 'You' : called(u)), more = live.viewers - who.length
  useEffect(() => {
    if (!open) return
    const away = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false) }
    addEventListener('pointerdown', away, true); addEventListener('keydown', away)
    return () => { removeEventListener('pointerdown', away, true); removeEventListener('keydown', away) }
  }, [open])
  const says = who.length ? `Watching: ${several(who.map(name))}` : live.viewers ? `${live.viewers} watching` : 'Nobody is watching yet'
  if (!who.length) return <span className="live-eyes" title={says}><Eye size={14} />{live.viewers}</span>
  return (
    <span className={`live-eyes known ${open ? 'open' : ''}`} ref={box}>
      <button type="button" aria-expanded={open} aria-label={says} title={says} onClick={() => setOpen(!open)}>{who.slice(0, FACES).map(u => <Avatar key={u.id} user={u} size={20} />)}<Eye size={14} />{live.viewers}</button>
      {open && <div className="live-list" role="dialog" aria-label="Who’s watching"><b>{live.viewers} watching</b><ul>{who.map(u => <li key={u.id}><button type="button" onClick={e => showCard(u, e.currentTarget)}><Avatar user={u} size={24} /><span>{name(u)}</span></button></li>)}</ul>{more > 0 && <small>and {more} more</small>}</div>}
    </span>
  )
}
