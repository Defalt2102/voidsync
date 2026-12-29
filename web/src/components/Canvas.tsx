import { useEffect, useRef, type DragEvent, type MouseEvent } from 'react'
import { AlignVerticalJustifyCenter, Compass as CompassIcon, LayoutGrid, LayoutTemplate, Maximize, Moon, Plus, Sparkles, Sun, UserRound, type LucideIcon } from 'lucide-react'
import { motion } from 'motion/react'
import { meta } from '../blocks/meta.ts'
import { registry } from '../blocks/registry.ts'
import { offer } from '../lib/menu.ts'
import { startDots } from '../lib/dots.ts'
import { Backdrop } from './Backdrop.tsx'
import { ART, NOTE, PIC } from '../lib/drag.ts'
import { ghost } from '../lib/ghost.ts'
import { guiding, setGuiding } from '../lib/guides.ts'
import { maybePictures, sourcesIn } from '../lib/pictures.ts'
import { wheelZoom } from '../lib/wheelZoom.ts'
import { toggleTheme, useSession } from '../state/session.ts'
import { addBlock, camera, fit, fly, isStacked, offered, onCamera, setCamera, snap, tidy, toWorld, useBoard, zoomAt } from '../state/board.ts'
import { CAPTURE, unpack } from '../state/captures.ts'
import { setCompass, useCompass } from '../state/compass.ts'
import { dropFrames, useAwaited } from '../state/frames.ts'
import { drawGroup } from '../state/groups.ts'
import { openProfile, useUI } from '../state/ui.ts'
import { Arrows } from './Arrows.tsx'
import { Cursors } from './Cursors.tsx'
import { onPhone, usePhone } from './Phone.tsx'
import { BlockFrame } from './BlockFrame.tsx'
import { Mat } from './Mat.tsx'

/** Right-clicking the empty canvas. A new block lands where the click was. */
function menu(e: MouseEvent) {
  if ((e.target as Element).closest('.block') || useBoard.getState().focus) return
  const at = toWorld(e.clientX, e.clientY), dark = useSession.getState().theme === 'dark', { clientX: x, clientY: y } = e
  offer(e,
    [{ label: 'Add a block here', icon: Plus, more: offered().filter(t => t !== 'group' || !isStacked()).map(t => ({ label: meta[t].name, icon: registry[t].icon as LucideIcon, run: () => addBlock(t, {}, at) })) }],
    [{ label: 'Tidy up', icon: LayoutGrid, run: tidy }, { label: 'Show everything', icon: Maximize, run: fit }, { label: guiding() ? 'Turn off snap lines' : 'Turn on snap lines', icon: AlignVerticalJustifyCenter, run: () => setGuiding(!guiding()) }, { label: useCompass.getState().on ? 'Hide the compass' : 'Show the compass', icon: CompassIcon, run: () => setCompass(!useCompass.getState().on) }, { label: 'Templates', icon: LayoutTemplate, run: () => useUI.setState({ templates: true }) }],
    [{ label: dark ? 'Use light theme' : 'Use dark theme', icon: dark ? Sun : Moon, run: () => toggleTheme(new DOMRect(x, y)) },
      { label: 'Your profile', icon: UserRound, run: () => openProfile() }, { label: 'What’s new', icon: Sparkles, run: () => useUI.setState({ notes: true }) }])
}

/** A picture over the empty canvas, or over a frame that has one already. It becomes a frame there. */
function welcome(e: DragEvent) {
  const { types } = e.dataTransfer, on = document.elementFromPoint(e.clientX, e.clientY)?.closest('.block')
  // Posts and articles carry pictures too, but are meant as links.
  return !isStacked() && !useBoard.getState().focus && !e.isDefaultPrevented() && (!on || on.matches('.block-frame')) && maybePictures(types) && (!types.includes(NOTE) || [ART, PIC, 'Files'].some(t => types.includes(t)))
}
const SIDE = 240
/** A note from Note Delivery over the empty canvas. */
const delivered = (e: DragEvent) => e.dataTransfer.types.includes(CAPTURE) && !isStacked() && !useBoard.getState().focus && !e.isDefaultPrevented() && !document.elementFromPoint(e.clientX, e.clientY)?.closest('.block')
const dropping = {
  onDragOver: (e: DragEvent) => {
    if (delivered(e)) {
      e.preventDefault(); e.dataTransfer.dropEffect = 'move'
      const at = toWorld(e.clientX, e.clientY), { w, h } = meta.note
      return ghost({ x: snap(at.x - w / 2), y: snap(at.y - h / 2), w, h })
    }
    if (!welcome(e)) return ghost(null)
    e.preventDefault(); e.dataTransfer.dropEffect = 'copy'
    const at = toWorld(e.clientX, e.clientY)
    ghost({ x: snap(at.x - SIDE / 2), y: snap(at.y - SIDE / 2), w: SIDE, h: SIDE })
  },
  onDragLeave: (e: DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) ghost(null) },
  onDrop: (e: DragEvent) => { ghost(null); if (delivered(e)) { e.preventDefault(); return unpack(undefined, toWorld(e.clientX, e.clientY)) } if (!welcome(e)) return; e.preventDefault(); void dropFrames(sourcesIn(e.dataTransfer), toWorld(e.clientX, e.clientY)) },
  onDragEnd: () => ghost(null),
}
function Awaited() {
  return useAwaited(s => s.list).map(a => <div key={a.key} className="frame-coming" style={{ left: a.x, top: a.y, width: a.w, height: a.h }}><progress aria-label="Loading the picture" /></div>)
}

/** What reacts to the pointer itself. Everywhere else, dragging moves the canvas. */
const solid = '.block, .mat-head, .mat > .grip, .tie, .arrow, .empty'

export function Canvas() {
  const order = useBoard(s => s.order)
  const loaded = useBoard(s => s.loaded), phone = usePhone(), empty = useBoard(s => !s.order.some(id => (phone ? onPhone(s.blocks[id]) : s.blocks[id])))
  const view = useRef<HTMLDivElement>(null), world = useRef<HTMLDivElement>(null), dots = useRef<HTMLCanvasElement>(null)

  useEffect(() => onCamera(() => {
    world.current!.style.transform = `translate(${camera.x}px,${camera.y}px) scale(${camera.s})`
  }), [])
  useEffect(() => startDots(dots.current!), [])

  useEffect(() => {
    const el = view.current!
    const pointers = new Map<number, { x: number; y: number }>()
    let velocity = { x: 0, y: 0, t: 0 }

    const down = (e: PointerEvent) => {
      if (isStacked() || (e.target as Element).closest(solid) || e.button > 1 || useBoard.getState().focus) return
      useUI.setState({ voidOpen: false })
      ;(document.activeElement as HTMLElement | null)?.blur()
      if (e.shiftKey && !e.button) return drawGroup(e)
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
    const open = (e: globalThis.MouseEvent) => { if (!(e.target as Element).closest(solid) && !isStacked() && !useBoard.getState().focus) useUI.setState({ voidOpen: true, spot: toWorld(e.clientX, e.clientY) }) }
    const stopWheel = wheelZoom(el)
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    el.addEventListener('dblclick', open)
    return () => {
      stopWheel()
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      el.removeEventListener('dblclick', open)
    }
  }, [])

  return (
    <main className="viewport" ref={view} aria-label="Your canvas" onContextMenu={menu} {...dropping}>
      <Backdrop />
      <canvas className="dots" ref={dots} aria-hidden />
      <div className="world" ref={world}>
        <div id="ghost" /><div id="guides" aria-hidden />
        {order.filter(id => !phone || onPhone(useBoard.getState().blocks[id])).map(id => useBoard.getState().blocks[id]?.type === 'group' ? <Mat key={id} id={id} /> : <BlockFrame key={id} id={id} />)}
        {!phone && <Arrows />}
        <Awaited />
        <Cursors />
      </div>
      {loaded && empty && (
        <motion.section className="empty" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }}>
          <p>{phone ? 'Nothing here yet. Open the void below to add a block.' : 'A blank canvas. Double-click anywhere, or open the void, to add a block.'}</p>
          <button className="btn" onClick={() => useUI.setState({ templates: true })}>Or start with a template</button>
        </motion.section>
      )}
    </main>
  )
}
