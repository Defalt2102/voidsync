/** The others on a shared board: where they point, and the block or group they carry. Moved directly in the DOM, as it happens many times a second. */
import { knob } from '../lib/knobs.ts'
import { useEffect, useRef } from 'react'
import { place } from '../lib/ghost.ts'
import { membersOf } from '../lib/mats.ts'
import { nodeOf } from '../lib/motions.ts'
import { onLive } from '../lib/live.ts'
import { useSeen } from '../lib/seeing.ts'
import { onCamera, camera, useBoard } from '../state/board.ts'
import { deskId, desks } from '../state/desks.ts'
import { useSession } from '../state/session.ts'
import { called } from '../state/social.ts'

export function Cursors() {
  const id = useBoard(s => deskId(s.board)), me = useSession(s => s.me!.id), here = useSeen(`desks:${id}`), desk = desks.use(s => (id ? s.all[id] : undefined))
  const layer = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!id) return
    const timers = new Map<number, number>(), carried = new Map<number, { id: string; over: boolean; x: number }>(), calmer = new Map<number, number>()
    /** What moves along: the block, or the group with all on it. */
    const nodes = (block: string) => {
      const { blocks } = useBoard.getState(), b = blocks[block]
      return b ? [b, ...(b.type === 'group' ? membersOf(blocks, block) : [])].flatMap(b => { const node = nodeOf(b.id); return node?.matches(':not(.dragging, .resizing, .riding, .pinned)') ? [{ b, node }] : [] }) : []
    }
    const letGo = (user: number) => {
      const c = carried.get(user)
      carried.delete(user)
      if (c) for (const { b, node } of nodes(c.id)) { node.classList.remove('held', 'doomed'); if (!useBoard.getState().focus) Object.assign(node.style, { transform: place(b.x, b.y), width: `${b.w}px`, height: `${b.h}px` }) }
    }
    const stop = onLive(e => {
      // Where it was put comes with the next event. Until then it stays where it was seen.
      if (e.t !== 'cursor' || e.desk !== id) return
      const dot = layer.current?.querySelector<HTMLElement>(`[data-user="${e.user}"]`), u = e.user, was = carried.get(u), hold = e.hold
      if (dot) { dot.style.translate = `${e.x}px ${e.y}px`; dot.classList.add('on') }
      // Falling into the void takes a moment on their side.
      if (was && was.id !== hold?.id) { if (hold) letGo(u); else setTimeout(() => { if (carried.get(u) === was) letGo(u) }, was.over ? 1800 : 400) }
      const things = hold && !useBoard.getState().focus ? nodes(hold.id) : []
      if (hold && things.length) {
        const { b, node } = things[0], moving = hold.w === b.w && hold.h === b.h
        carried.set(u, { id: hold.id, over: !!hold.over, x: hold.x })
        for (const t of things) { t.node.classList.add('held'); t.node.style.transform = place(t.b.x + hold.x - b.x, t.b.y + hold.y - b.y) }
        Object.assign(node.style, { width: `${hold.w}px`, height: `${hold.h}px` })
        node.classList.toggle('doomed', !!hold.over)
        if (moving && b.type !== 'group') {
          // It hangs from where they hold it, and swings.
          node.style.setProperty('--hold', `${e.x - hold.x}px ${e.y - hold.y}px`)
          node.style.setProperty('--tilt', `${was?.id === hold.id ? Math.max(-7, Math.min(7, (hold.x - was.x) * 0.12)).toFixed(2) : 0}deg`)
          clearTimeout(calmer.get(u)); calmer.set(u, window.setTimeout(() => node.style.setProperty('--tilt', '0deg'), 130))
        }
      }
      clearTimeout(timers.get(u))
      timers.set(u, window.setTimeout(() => { dot?.classList.remove('on'); letGo(u) }, knob('pointer-idle')))
    })
    const still = onCamera(() => layer.current?.style.setProperty('--still', String(1 / camera.s)))
    return () => { stop(); still(); timers.forEach(clearTimeout); for (const u of [...carried.keys()]) letGo(u) }
  }, [id])
  return <div className="cursors" ref={layer} aria-hidden>{id && desk?.members.filter(m => m.id !== me && here.includes(m.id)).map(m => (
    <div key={m.id} className="cursor" data-user={m.id} style={{ '--hue': m.hue } as any}><svg width="20" height="22" viewBox="0 0 20 22"><path d="M2 2l5.2 17 3.3-7.2L18 9z" /></svg><span>{called(m)}</span></div>))}</div>
}
