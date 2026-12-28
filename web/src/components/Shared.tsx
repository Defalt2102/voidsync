/** Shared boards: the tab beside your own boards, and what it opens. */
import { useEffect, useRef, useState } from 'react'
import { DoorOpen, LayoutDashboard, MessageCircle, UserPlus, UsersRound } from 'lucide-react'
import type { Desk } from '../../../shared/types.ts'
import { lookAt, useSeen } from '../lib/seeing.ts'
import { showChat, switchBoard, useBoard } from '../state/board.ts'
import { deskCall, deskId, desks, keyOf } from '../state/desks.ts'
import { useSession } from '../state/session.ts'
import { called } from '../state/social.ts'
import { useUI } from '../state/ui.ts'
import { Share, Start, type Kit } from './Joint.tsx'
import { Avatar } from './ui.tsx'

const kit: Kit<Desk> = {
  noun: 'shared board', path: 'desks', example: 'Movie nights, trip, fan corner…', icon: LayoutDashboard, detail: d => `${d.members.length}`,
  create: desks.create, join: desks.join, outgoing: desk => ({ desk }),
  how: 'Whoever enters this code under “Shared” joins. Everyone on this board sees, moves and changes the same blocks. Checklists, rooms and games of yours that you put here open up to them too.',
}
const go = (id: number) => { useUI.setState({ shared: false, places: false }); setTimeout(() => switchBoard(keyOf(id))) }

export function Faces({ desk }: { desk: Desk }) {
  const seen = useSeen(`desks:${desk.id}`), here = desk.members.filter(m => seen.includes(m.id))
  return here.length ? <span className="faces" title={`Here now: ${here.map(called).join(', ')}`}>{here.slice(0, 4).map(m => <Avatar key={m.id} user={m} size={22} />)}{here.length > 4 && <small>+{here.length - 4}</small>}</span> : null
}

/** The boards, a new one, joining one, and what can be done with the one that's open. */
export function SharedList() {
  const all = desks.use(s => s.all), board = useBoard(s => s.board), now = all[deskId(board) ?? 0] as Desk | undefined
  const [share, setShare] = useState(false), [leaving, setLeaving] = useState(false), [draft, setDraft] = useState<string | null>(null), me = useSession(s => s.me!.id)
  useEffect(() => { setShare(false); setLeaving(false); setDraft(null) }, [board])
  const list = Object.values(all), last = now?.members.length === 1
  return <>
    {list.length > 0 && <ul className="desks">{list.map(d => (
      <li key={d.id}><button type="button" className="btn ghost" data-board={keyOf(d.id)} aria-current={d === now} onClick={() => (d === now ? useUI.setState({ shared: false, places: false }) : go(d.id))}><LayoutDashboard size={16} /><span>{d.name}</span><Faces desk={d} /><small>{d.members.length === 1 ? 'Only you' : `${d.members.length} people`}</small></button></li>))}</ul>}
    {now?.chat && <section className="joint this"><p className="dim">This board belongs to the group chat “{now.name}”. Whoever is in the group is on it too.</p><button type="button" className="btn" onClick={() => { useUI.setState({ shared: false, places: false }); showChat(now.chat) }}><MessageCircle size={16} />Open the chat</button></section>}
    {now && !now.chat && <section className="joint this">
      <div className="row"><input className="name" value={draft ?? now.name} maxLength={60} aria-label="Name of this shared board" onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
        onBlur={() => { if (draft?.trim() && draft.trim() !== now.name) void deskCall('PATCH', String(now.id), { name: draft.trim() }); setDraft(null) }} />
        <button type="button" className={`btn ${share ? 'on' : 'primary'}`} aria-expanded={share} onClick={() => setShare(!share)}><UserPlus size={16} />Invite</button></div>
      {share && <Share kit={kit} it={now} />}
      <button type="button" className="btn ghost leave" onClick={() => useUI.setState({ guests: keyOf(now.id), shared: false, places: false })}><DoorOpen size={16} />Let a guest look</button>
      {leaving ? <div className="row"><button type="button" className="btn danger" onClick={() => void deskCall('DELETE', `${now.id}/members/${me}`)}>{last ? 'Delete it with its blocks' : 'Leave'}</button><button type="button" className="btn" onClick={() => setLeaving(false)}>Stay</button></div>
        : <button type="button" className="btn ghost leave" onClick={() => setLeaving(true)}>{last ? 'Delete this board' : 'Leave this board'}</button>}
    </section>}
    {!list.length && <p className="dim">A board you arrange together with friends. Everyone sees every change as it happens.</p>}
    {!share && <Start kit={kit} mine={{}} onPick={go} />}
  </>
}

/** Tells the others that this board is what's on the screen. */
export function useLooking() {
  const id = useBoard(s => deskId(s.board))
  useEffect(() => { lookAt(id ? `desks:${id}` : ''); return () => lookAt('') }, [id])
}
export function SharedTab() {
  const open = useUI(s => s.shared), board = useBoard(s => s.board), now = desks.use(s => s.all[deskId(board) ?? 0] as Desk | undefined), drag = useUI(s => !!s.drag)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = () => useUI.setState({ shared: false })
    // Menus and messages lie outside, and belong to it all the same.
    const away = (e: PointerEvent) => { if (!(e.target as Element).closest?.('.shared-tab, .shared-panel, .menu, .toasts')) close() }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { close(); box.current?.querySelector('button')?.focus() } }
    addEventListener('pointerdown', away, true); addEventListener('keydown', esc)
    return () => { removeEventListener('pointerdown', away, true); removeEventListener('keydown', esc) }
  }, [open])
  return (
    <div className="shared-tab bar" ref={box}>
      <button type="button" className="btn ghost" aria-expanded={open} aria-current={!!now} data-shared onClick={() => useUI.setState({ shared: !open })}><UsersRound size={16} /><span>{now ? now.name : 'Shared'}</span>{now && <Faces desk={now} />}</button>
      {open && <section className={`shared-panel ${drag ? 'dropping' : ''}`} aria-label="Shared boards"><div className="scroll"><h2>{drag ? 'Drop it on a board' : 'Shared boards'}</h2><SharedList /></div></section>}
    </div>
  )
}
