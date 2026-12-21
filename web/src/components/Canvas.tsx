import { useEffect, useRef } from 'react'
import { motion } from 'motion/react'
import { addStarter, camera, fly, isStacked, onCamera, setCamera, useBoard, zoomAt } from '../state/board.ts'
import { useUI } from '../state/ui.ts'
import { BlockFrame } from './BlockFrame.tsx'

export function Canvas() {
  const order = useBoard(s => s.order)
  const loaded = useBoard(s => s.loaded)
  const view = useRef<HTMLDivElement>(null), world = useRef<HTMLDivElement>(null), dots = useRef<HTMLDivElement>(null)

  useEffect(() => onCamera(() => {
    world.current!.style.transform = `translate(${camera.x}px,${camera.y}px) scale(${camera.s})`
    const step = 24 * camera.s * (camera.s < 0.5 ? 4 : 2)
    Object.assign(dots.current!.style, { backgroundSize: `${step}px ${step}px`, backgroundPosition: `${camera.x}px ${camera.y}px` })
  }), [])

  useEffect(() => {
    const el = view.current!
    const pointers = new Map<number, { x: number; y: number }>()
    let velocity = { x: 0, y: 0, t: 0 }

    const wheel = (e: WheelEvent) => {
      if (isStacked()) return
      const zooming = e.ctrlKey || e.metaKey
      // Over a block, the wheel belongs to what's inside it.
      if (!zooming && (e.target as Element).closest('.block')) return
      e.preventDefault()
      const unit = e.deltaMode === 1 ? 24 : 1
      if (zooming) zoomAt(e.clientX, e.clientY, Math.exp(-Math.max(-60, Math.min(60, e.deltaY * unit)) * 0.008))
      else setCamera({ x: camera.x - (e.shiftKey ? e.deltaY : e.deltaX) * unit, y: camera.y - (e.shiftKey ? 0 : e.deltaY) * unit })
    }
    const down = (e: PointerEvent) => {
      if (isStacked() || (e.target as Element).closest('.block, .empty') || e.button > 1) return
      useUI.setState({ voidOpen: false })
      ;(document.activeElement as HTMLElement | null)?.blur()
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      el.setPointerCapture(e.pointerId)
      velocity = { x: 0, y: 0, t: 0 }
      setCamera({})
      el.classList.add('panning')
    }
    const move = (e: PointerEvent) => {
      const p = pointers.get(e.pointerId)
      if (!p) return
      const dx = e.clientX - p.x, dy = e.clientY - p.y
      if (pointers.size === 1) {
        const dt = Math.max(1, e.timeStamp - velocity.t)
        velocity = { x: velocity.x * 0.6 + (dx / dt) * 0.4, y: velocity.y * 0.6 + (dy / dt) * 0.4, t: e.timeStamp }
        setCamera({ x: camera.x + dx, y: camera.y + dy })
      } else if (pointers.size === 2) {
        const o = [...pointers].find(([id]) => id !== e.pointerId)![1]
        const before = Math.hypot(p.x - o.x, p.y - o.y), after = Math.hypot(e.clientX - o.x, e.clientY - o.y)
        setCamera({ x: camera.x + dx / 2, y: camera.y + dy / 2 })
        if (before > 0) zoomAt((e.clientX + o.x) / 2, (e.clientY + o.y) / 2, after / before)
      }
      p.x = e.clientX; p.y = e.clientY
    }
    const up = (e: PointerEvent) => {
      if (!pointers.delete(e.pointerId) || pointers.size) return
      el.classList.remove('panning')
      // A flick keeps gliding.
      if (e.timeStamp - velocity.t < 60 && Math.hypot(velocity.x, velocity.y) > 0.35) {
        fly({ s: camera.s, x: camera.x + velocity.x * 190, y: camera.y + velocity.y * 190 })
      }
    }
    const open = (e: MouseEvent) => { if (!(e.target as Element).closest('.block, .empty')) useUI.setState({ voidOpen: true }) }
    el.addEventListener('wheel', wheel, { passive: false })
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    el.addEventListener('dblclick', open)
    return () => {
      el.removeEventListener('wheel', wheel)
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      el.removeEventListener('dblclick', open)
    }
  }, [])

  return (
    <main className="viewport" ref={view} aria-label="Your canvas">
      <div className="dots" ref={dots} />
      <div className="world" ref={world}>
        <div id="ghost" />
        {order.map(id => <BlockFrame key={id} id={id} />)}
      </div>
      {loaded && !order.length && (
        <motion.section className="empty" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }}>
          <h2>This is your void.</h2>
          <p>Fill it block by block, or begin with art, streams, news and chat already in place.</p>
          <div className="row">
            <button className="btn primary big" onClick={addStarter}>Use the starter layout</button>
            <button className="btn big" onClick={() => useUI.setState({ voidOpen: true })}>Pick blocks myself</button>
          </div>
        </motion.section>
      )}
    </main>
  )
}
