/** The others on a shared board: where they point, and the block they carry. Moved directly in the DOM, as it happens many times a second. */
import { useEffect, useRef } from 'react'
import { place } from '../lib/ghost.ts'
import { onLive } from '../lib/live.ts'
import { useSeen } from '../lib/seeing.ts'
import { onCamera, camera, useBoard } from '../state/board.ts'
import { deskId, desks } from '../state/desks.ts'
import { useSession } from '../state/session.ts'
import { called } from '../state/social.ts'

const IDLE = 8000
export function Cursors() {
  const id = useBoard(s => deskId(s.board)), me = useSession(s => s.me!.id), here = useSeen(`desks:${id}`), desk = desks.use(s => (id ? s.all[id] : undefined))
  const layer = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!id) return
    const timers = new Map<number, number>(), carried = new Map<number, string>()
    const letGo = (user: number) => {
      const block = carried.get(user), node = block && document.querySelector<HTMLElement>(`[data-block="${block}"]`), b = block && useBoard.getState().blocks[block]
      carried.delete(user)
      if (node && !node.matches('.dragging, .resizing')) { node.classList.remove('carried'); if (b) Object.assign(node.style, { transform: place(b.x, b.y), width: `${b.w}px`, height: `${b.h}px` }) }
    }
    const stop = onLive(e => {
      // Where it was put comes with the next event. Until then it stays where it was seen.
      if (e.t !== 'cursor' || e.desk !== id) return
      const dot = layer.current?.querySelector<HTMLElement>(`[data-user="${e.user}"]`)
      if (dot) { dot.style.translate = `${e.x}px ${e.y}px`; dot.classList.add('on') }
      if (carried.has(e.user) && carried.get(e.user) !== e.hold?.id) { const u = e.user, b = carried.get(u); setTimeout(() => { if (carried.get(u) === b) letGo(u) }, 400) }
      if (e.hold) {
        const node = document.querySelector<HTMLElement>(`[data-block="${e.hold.id}"]:not(.dragging, .resizing, .pinned)`)
        if (node && !useBoard.getState().focus) { carried.set(e.user, e.hold.id); node.classList.add('carried'); Object.assign(node.style, { transform: place(e.hold.x, e.hold.y), width: `${e.hold.w}px`, height: `${e.hold.h}px` }) }
      }
      clearTimeout(timers.get(e.user))
      timers.set(e.user, window.setTimeout(() => { dot?.classList.remove('on'); letGo(e.user) }, IDLE))
    })
    const still = onCamera(() => layer.current?.style.setProperty('--still', String(1 / camera.s)))
    return () => { stop(); still(); timers.forEach(clearTimeout); for (const u of [...carried.keys()]) letGo(u) }
  }, [id])
  return <div className="cursors" ref={layer} aria-hidden>{id && desk?.members.filter(m => m.id !== me && here.includes(m.id)).map(m => (
    <div key={m.id} className="cursor" data-user={m.id} style={{ '--hue': m.hue } as any}><svg width="20" height="22" viewBox="0 0 20 22"><path d="M2 2l5.2 17 3.3-7.2L18 9z" /></svg><span>{called(m)}</span></div>))}</div>
}
