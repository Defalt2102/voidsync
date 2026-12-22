/** Sends where you point on a shared board, and which block or group you carry, while someone else is looking at it too. */
import type { Held } from '../../../shared/types.ts'
import { useBoard, isStacked, toWorld, type Rect } from '../state/board.ts'
import { deskId } from '../state/desks.ts'
import { useSession } from '../state/session.ts'
import { sendLive } from './live.ts'
import { seenNow } from './seeing.ts'

const EVERY = 50
let held: Held | null = null, at = { x: 0, y: 0 }, last = 0, timer = 0
function send() {
  timer = 0
  const desk = deskId(useBoard.getState().board)
  if (!desk || isStacked() || !seenNow(`desks:${desk}`).some(id => id !== useSession.getState().me?.id)) return
  last = Date.now()
  const p = toWorld(at.x, at.y)
  sendLive({ t: 'cursor', desk, x: Math.round(p.x), y: Math.round(p.y), hold: held })
}
const soon = () => { timer ||= window.setTimeout(send, Math.max(0, EVERY - (Date.now() - last))) }
addEventListener('pointermove', e => { if (e.pointerType === 'mouse' || e.pointerType === 'pen') { at = { x: e.clientX, y: e.clientY }; if (deskId(useBoard.getState().board)) soon() } }, { passive: true })
/** Called while a block is dragged or resized, and with null once it's let go. */
export function carrying(id: string, r: Rect | null, over = false) {
  if (!deskId(useBoard.getState().board)) return
  held = r && { id, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h), ...(over && { over }) }
  soon()
}
