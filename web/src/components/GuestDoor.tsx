/** Letting someone without an account look at a board for a day. What they get to see is decided in server/guests.ts. */
import { useEffect, useRef, useState } from 'react'
import { Copy, DoorOpen, Eye, X } from 'lucide-react'
import { errorText } from '../lib/api.ts'
import { useOverlay } from '../lib/overlay.ts'
import { copyText } from '../lib/save.ts'
import { useNow } from '../lib/time.ts'
import { allBoards, useBoard } from '../state/board.ts'
import { deskId, desks } from '../state/desks.ts'
import { addressOf, askGuests, endGuests, letGuestsIn, useGuests } from '../state/guests.ts'
import { useSession } from '../state/session.ts'
import { toast, useUI } from '../state/ui.ts'
import { IconButton } from './ui.tsx'
import './guest.css'

function Door({ board, onDone }: { board: string; onDone: () => void }) {
  const link = useGuests(s => s[board]), me = useSession(s => s.me!.id), desk = desks.use(s => s.all[deskId(board) ?? 0]), name = useBoard(s => [...s.boards, ...s.desks].find(b => b.id === board)?.name) ?? allBoards()[0].name, now = useNow(), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const run = async (job: () => Promise<void>) => { setBusy(true); setError(''); try { await job() } catch (e) { setError(errorText(e)) } finally { setBusy(false) } }
  // How many are looking changes without anyone telling.
  useEffect(() => { void run(() => askGuests(board)); const t = setInterval(() => void askGuests(board).catch(() => {}), 10_000); return () => clearInterval(t) }, [board])
  const on = link && link.until > now ? link : null, may = !desk || desk.ownerId === me, hours = on ? Math.min(24, Math.max(1, Math.ceil((on.until - now) / 3_600_000))) : 0
  const copy = () => copyText(addressOf(on!)).then(() => toast('Link copied.'), e => toast(errorText(e)))
  return <div className="guest-door">
    <header><h2>Let a guest look</h2><IconButton label="Close" onClick={onDone}><X size={20} /></IconButton></header>
    {on ? <>
      <p>Whoever has this link sees “{name}” without an account, for another {hours === 1 ? 'hour' : `${hours} hours`}.</p>
      {may && <div className="row"><input readOnly value={addressOf(on)} aria-label="Guest link" onFocus={e => e.target.select()} /><button type="button" className="btn primary" onClick={() => void copy()}><Copy size={16} />Copy</button></div>}
      <p className="now"><Eye size={16} />{on.watching ? `${on.watching} looking right now` : 'Nobody is looking right now'}</p>
    </> : <p>{may ? `Makes a link that shows “${name}” to someone without an account. It works for one day, and they can only look.` : 'Only the owner of this board can let guests in.'}</p>}
    <ul><li><b>Guests see</b> notes, pictures, checklists, countdowns, tier lists, drawings, palettes and videos in a watchroom for “Only you”.</li><li><b>Everything else stays closed:</b> chats, finances, who’s on the board, and pictures marked explicit.</li></ul>
    {error && <p className="error" role="alert">{error}</p>}
    {may && (on ? <button type="button" className="btn danger" disabled={busy} onClick={() => void run(() => endGuests(board))}>End the link now</button>
      : <button type="button" className="btn primary" disabled={busy || link === undefined} onClick={() => void run(() => letGuestsIn(board))}><DoorOpen size={16} />Make a link for one day</button>)}
  </div>
}
export function GuestDoor() {
  const board = useUI(s => s.guests), dialog = useRef<HTMLDialogElement>(null), close = () => useUI.setState({ guests: null })
  useOverlay(dialog, !!board, close)
  return <dialog ref={dialog} className="templates guest-dialog" aria-label="Guest link" onCancel={e => { e.preventDefault(); close() }} onClick={e => { if (e.target === e.currentTarget) close() }}>{board && <Door board={board} onDone={close} />}</dialog>
}
