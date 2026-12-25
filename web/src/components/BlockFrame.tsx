import { memo, Suspense, useCallback, useLayoutEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { AnimatePresence } from 'motion/react'
import { AppWindow, Boxes, Cable, CopyPlus, Focus, Lock, LockOpen, Spline, LayoutDashboard, Plus, Settings2, Trash2, Pin, PinOff, Ungroup } from 'lucide-react'
import { meta } from '../blocks/meta.ts'
import { registry, type ViewType } from '../blocks/registry.ts'
import { ripple } from '../lib/dots.ts'
import type { Block } from '../../../shared/types.ts'
import { matAt, membersOf, middle } from '../lib/mats.ts'
import { offer, type Item } from '../lib/menu.ts'
import { canPin, inCinema, isChat, grabPin, nudgePin, togglePin, useLift, usePinned } from '../lib/pins.ts'
import { ghost, place } from '../lib/ghost.ts'
import { align, drawLines, guiding, type Aligned } from '../lib/guides.ts'
import { bringBack, canPopOut, popOut, useWidgets } from '../lib/widget.ts'
import { calm, fall, land, voidCenter } from '../lib/motions.ts'
import { carrying } from '../lib/cursors.ts'
import { allBoards, camera, duplicateBlock, edgePan, flyTo, GRID, isStacked, moveToBoard, raise, removeBlock, snap, toWorld, updateConfig, useBoard, viewRect, type Rect } from '../state/board.ts'
import { invite, nameOf, putOn, settle, takeOff, wrap } from '../state/groups.ts'
import { connect, targetsOf } from '../state/arrows.ts'
import { pulled } from '../state/frames.ts'
import { useSession } from '../state/session.ts'
import { toast, useUI } from '../state/ui.ts'
import { isSkin } from '../../../shared/look.ts'
import { usePhone } from './Phone.tsx'
import { BlockSettings } from './BlockSettings.tsx'
import { Ties } from './Arrows.tsx'
import { Boundary } from './Boundary.tsx'
import { Glass, glassOf } from './Glass.tsx'
import { IconButton } from './ui.tsx'

export const accents: Record<string, number> = { violet: 300, orchid: 335, rose: 12, ember: 60, teal: 185, azure: 250 }
/** A block's own colour: one of these, or a hue of its own, as taken from a picture. */
export const hueOf = (accent: string) => accents[accent] ?? (Number(accent) || 0)

function groupItem(b: Block): Item | null {
  const { blocks, focus } = useBoard.getState()
  if (isStacked() || focus) return null
  if (blocks[b.group ?? '']) return { label: 'Take out of the group', icon: Ungroup, run: () => takeOff(b.id) }
  const mats = Object.values(blocks).filter(m => m.type === 'group').slice(0, 12)
  return { label: 'Put in a group', icon: Boxes, more: [{ label: 'New group', icon: Plus, run: () => wrap(b.id) }, ...mats.map(m => ({ label: nameOf(m), run: () => putOn(b.id, m.id) }))] }
}

/** The way to arrows without a mouse. */
export function arrowItem(b: Block, { clientX: x, clientY: y }: { clientX: number; clientY: number }): Item | null {
  const others = isStacked() || useBoard.getState().focus ? [] : targetsOf(b)
  return others.length ? { label: 'Draw an arrow to', icon: Spline, more: others.map(o => ({ label: o.title || meta[o.type].name, icon: registry[o.type as ViewType]?.icon as Item['icon'] ?? Boxes, run: () => connect(b.id, o.id, { x, y }) })) } : null
}
export const wiresItem = (b: Block): Item => ({ label: 'What arrows can do', icon: Cable, run: () => useUI.setState({ wires: b.id }) })
export function boardItem(b: Block): Item | null {
  const { board } = useBoard.getState(), boards = allBoards()
  return boards.length < 2 ? null : { label: 'Move to another board', icon: LayoutDashboard, more: boards.filter(x => x.id !== board).map(x => ({ label: x.name, icon: LayoutDashboard, run: () => moveToBoard(b.id, x.id) })) }
}
/** What a dragged block, or a group with what's on it, can line up with: what's on the screen. Nothing while Alt is held. */
export function neighbours(id: string) {
  const { blocks } = useBoard.getState(), v = viewRect(), own = new Set([id, ...membersOf(blocks, id).map(b => b.id)])
  const list = Object.values(blocks).filter(b => !own.has(b.id) && !b.config.pin && b.x < v.x + v.w && b.x + b.w > v.x && b.y < v.y + v.h && b.y + b.h > v.y)
  return (r: Rect, alt: boolean, edges?: { x: number; y: number }): Aligned => (alt || !guiding() ? { lines: [] } : align(r, list, 7 / camera.s, GRID, edges))
}
export const lockItem = (b: Block): Item => ({ label: b.config.lock ? 'Unlock' : 'Lock in place', icon: b.config.lock ? LockOpen : Lock, run: () => updateConfig(b.id, { lock: b.config.lock ? undefined : true }) })
/** Says that a block can't go, and offers to change that. */
export const heldBack = (b: Block) => toast(`${b.title || meta[b.type].name} is locked, so it stays where it is.`, { label: 'Unlock', run: () => updateConfig(b.id, { lock: undefined }) })
/** What a frame shows keeps its shape. */
const shapeOf = (b: Block): number => (b.type === 'frame' && b.config.id && b.config.ratio) || 0
/** The name of another board under the pointer, bottom left. */
const tabAt = (p: { x: number; y: number }) => { const t = document.elementsFromPoint(p.x, p.y).find(e => (e as HTMLElement).dataset?.board) as HTMLElement | undefined; return t?.dataset.board === useBoard.getState().board ? undefined : t }
let landing: HTMLElement | undefined
function light(t?: HTMLElement) { if (t === landing) return; landing?.classList.remove('landing'); t?.classList.add('landing'); landing = t }

export const BlockFrame = memo(function BlockFrame({ id }: { id: string }) {
  const block = useBoard(s => s.blocks[id])
  const settings = useBoard(s => s.settings === id)
  const usual = useSession(s => s.look.skin), own = isSkin(block?.config.skin)
  /** Where it's shown while it or its group is in focus. */
  const spot = useBoard(s => s.focus?.rects[id]), dim = useBoard(s => !!s.focus && !s.focus.rects[id])
  const pinned = usePinned(block), phone = usePhone()
  const locked = !!block?.config.lock, out = useWidgets(s => s.out.includes(id))
  const el = useRef<HTMLElement>(null)
  const stop = useRef<(() => void) | null>(null)

  // New blocks climb out of the void.
  useLayoutEffect(() => {
    const { spawned, blocks } = useBoard.getState()
    if (!spawned.delete(id)) return
    const b = blocks[id], node = el.current!
    if (b.config.pin || isStacked() || calm()) return void node.animate({ opacity: [0, 1] }, 250)
    const v = voidCenter(), at = toWorld(v.x, v.y)
    const delay = Math.random() * 180
    node.animate([
      { transform: `${place(at.x - b.w / 2, at.y - b.h / 2)} rotate(-24deg) scale(0)`, opacity: 0 },
      { opacity: 1, offset: 0.25 },
      { transform: `${place(b.x, b.y)} rotate(0deg) scale(1)`, opacity: 1 },
    ], { duration: 720, delay, fill: 'backwards', easing: 'cubic-bezier(.2,1.15,.35,1)' })
    setTimeout(() => ripple(v.x, v.y, 0.6), delay)
  }, [id])
  useLayoutEffect(() => () => stop.current?.(), [])
  useLift(el, id, !!pinned)

  const setConfig = useCallback((c: Record<string, unknown>) => updateConfig(id, c), [id])

  function grab(e: PointerEvent, edges: { x: number; y: number } | null) {
    if (e.button || (locked && !pinned) || (spot && !pinned) || isStacked() || (e.target as Element).closest('button, input, a, .block-settings')) return
    const film = (e.target as Element).closest('video'), box = film?.getBoundingClientRect()
    // A video is moved by its picture. Its controls at the bottom stay usable.
    if (film && box && (block.type !== 'frame' || e.clientY > box.bottom - Math.min(80, box.height * .4))) return
    e.preventDefault()
    const node = el.current!
    node.querySelector<HTMLElement>('.block-head')!.focus({ preventScroll: true })
    if (pinned) return void (stop.current = grabPin(e, id, node, edges))
    raise(id)
    const b = useBoard.getState().blocks[id]
    const from = toWorld(e.clientX, e.clientY)
    const m = meta[b.type], shape = shapeOf(b)
    const pointer = { x: e.clientX, y: e.clientY }
    // Tilting and shrinking happen around the spot that was grabbed.
    const hold = { x: from.x - b.x, y: from.y - b.y }
    node.style.setProperty('--hold', `${hold.x}px ${hold.y}px`)
    let now: Rect = { x: b.x, y: b.y, w: b.w, h: b.h }
    const near = neighbours(id)
    let alt = e.altKey, stick: Aligned = { lines: [] }
    let started = false, over = false, raf = 0, tilt = 0, lastX = b.x

    const sized = (r: { w: number; h: number }) => (shape ? pulled(r.w, r.h, { x: 1, y: 0 }, shape, true) : { w: Math.max(m.minW, snap(r.w)), h: Math.max(m.minH, snap(r.h)) })
    /** Where it lies once it's let go: in line with others, or else on the grid. */
    const landed = () => (edges ? { ...sized(now), ...(stick.w !== undefined && { w: now.w }), ...(stick.h !== undefined && { h: now.h }) } : { x: stick.x ?? snap(now.x), y: stick.y ?? snap(now.y) })
    const tick = () => {
      raf = requestAnimationFrame(tick)
      if (!over && !edges) edgePan(pointer)
      const at = toWorld(pointer.x, pointer.y), dx = at.x - from.x, dy = at.y - from.y
      if (edges) {
        now = { ...now, w: Math.max(m.minW, b.w + dx * edges.x), h: Math.max(m.minH, b.h + dy * edges.y), ...(shape && pulled(b.w + dx * edges.x, b.h + dy * edges.y, edges, shape)) }
        stick = shape ? stick : near(now, alt, edges)
        now = { ...now, w: Math.max(m.minW, stick.w ?? now.w), h: Math.max(m.minH, stick.h ?? now.h) }
        drawLines(stick.lines, camera.s)
        Object.assign(node.style, { width: `${now.w}px`, height: `${now.h}px` })
        carrying(id, now)
        return ghost({ ...now, ...landed() })
      }
      now = { ...now, x: b.x + dx, y: b.y + dy }
      const v = voidCenter(), fall = Math.hypot(pointer.x - v.x, pointer.y - v.y) < v.reach
      light(fall ? undefined : tabAt(pointer))
      // Held over the tab, the shared boards open up to be dropped on.
      if (!fall && !useUI.getState().shared && document.elementsFromPoint(pointer.x, pointer.y).some(e => (e as HTMLElement).dataset?.shared !== undefined)) useUI.setState({ shared: true })
      stick = fall ? { lines: [] } : near(now, alt)
      now = { ...now, x: stick.x ?? now.x, y: stick.y ?? now.y }
      drawLines(stick.lines, camera.s)
      carrying(id, now, fall)
      if (fall !== over) { over = fall; useUI.setState({ drag: { over } }); node.classList.toggle('doomed', over) }
      tilt += (Math.max(-7, Math.min(7, (now.x - lastX) * 0.35)) - tilt) * 0.18
      lastX = now.x
      node.style.transform = place(now.x, now.y)
      node.style.setProperty('--tilt', `${tilt.toFixed(2)}deg`)
      ghost(over ? null : { ...now, ...landed() })
      invite(over ? undefined : matAt(useBoard.getState().blocks, middle(now), at)?.id)
    }
    const move = (ev: globalThis.PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return
      pointer.x = ev.clientX; pointer.y = ev.clientY; alt = ev.altKey
      if (started || Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 4) return
      started = true
      node.classList.add(edges ? 'resizing' : 'dragging')
      document.body.classList.add('moving')
      if (!edges) useUI.setState({ drag: { over: false }, voidOpen: false })
      tick()
    }
    const end = (ev?: Event) => {
      if (ev && (ev as globalThis.PointerEvent).pointerId !== undefined && (ev as globalThis.PointerEvent).pointerId !== e.pointerId) return
      stop.current = null
      cancelAnimationFrame(raf)
      removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end)
      node.classList.remove('dragging', 'resizing', 'doomed')
      document.body.classList.remove('moving')
      ghost(null); invite(); drawLines([], 1)
      const tab = landing?.dataset.board
      light()
      if (!started) return
      if (film) {
        // Letting go isn't a click on it, which would play it.
        const quiet = (c: MouseEvent) => { c.preventDefault(); c.stopImmediatePropagation() }
        addEventListener('click', quiet, { capture: true, once: true })
        setTimeout(() => removeEventListener('click', quiet, true), 80)
      }
      carrying(id, null)
      useUI.setState({ drag: null, shared: false })
      // Continue from where the shrunken block is seen.
      if (over) return swallow({ ...now, x: now.x + (hold.x - b.w / 2) * 0.65, y: now.y + (hold.y - b.h / 2) * 0.65 }, 0.35)
      if (tab && !edges) { node.style.transform = place(b.x, b.y); return moveToBoard(id, tab) }
      // Pulled out of the Windows program, onto the desktop.
      if (!edges && 'voidsyncDesk' in window && (pointer.x < -24 || pointer.y < -40 || pointer.x > innerWidth + 24 || pointer.y > innerHeight + 24)) {
        node.style.transform = place(b.x, b.y)
        return popOut(b, { x: screenX + pointer.x - Math.min(hold.x * camera.s, b.w - 30), y: screenY + pointer.y - 20 })
      }
      const done = landed()
      // Written directly too: React skips the DOM when the block lands where it started.
      const f = { ...b, ...done }
      Object.assign(node.style, { transform: place(f.x, f.y), width: `${f.w}px`, height: `${f.h}px` })
      settle(id, done, edges ? undefined : toWorld(pointer.x, pointer.y))
      land(f)
    }
    stop.current = () => end()
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end)
  }

  function swallow(from: Rect, scale = 1) {
    if (block.config.lock) return void heldBack(block)
    const node = el.current
    if (!node || pinned || isStacked()) return removeBlock(id)
    fall(node, from, scale, () => removeBlock(id))
  }

  if (!block) return null
  const { icon: Icon, View, Head } = registry[block.type as ViewType]
  const title = block.title || meta[block.type].name, shown = pinned ?? spot ?? block, away = dim && !pinned
  // On a phone a block is the whole page, and a pinned one lies over other things.
  const skin = pinned || phone ? 'plain' : own ? block.config.skin : usual
  const pin = canPin(block) && !isStacked() && { label: pinned ? 'Put back on the canvas' : 'Pin to the screen', icon: pinned ? PinOff : Pin, run: () => togglePin(block) }

  function keys(e: KeyboardEvent) {
    if (e.target !== e.currentTarget) return
    const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.key]
    const m = meta[block.type]
    if (d && pinned) { nudgePin(id, d[0] * GRID, d[1] * GRID, e.shiftKey); return e.preventDefault() }
    if (d && spot) return
    if (d && locked) { heldBack(block); return e.preventDefault() }
    if (d && e.shiftKey && shapeOf(block)) settle(id, pulled(block.w + (d[0] + d[1]) * GRID, 0, { x: 1, y: 0 }, shapeOf(block)))
    else if (d && e.shiftKey) settle(id, { w: Math.max(m.minW, block.w + d[0] * GRID), h: Math.max(m.minH, block.h + d[1] * GRID) })
    else if (d) settle(id, { x: block.x + d[0] * GRID, y: block.y + d[1] * GRID })
    else if (e.key === 'Delete' || e.key === 'Backspace') swallow(shown)
    else if (e.key === 'Enter') useBoard.setState({ settings: id })
    else return
    e.preventDefault()
  }

  return (
    <article ref={el} className={`block block-${block.type} ${block.type === 'deskchat' ? 'block-chat' : ''} ${away ? 'dimmed' : ''} ${locked && !pinned ? 'locked' : ''} ${pinned ? `pinned ${pinned.x + pinned.w > innerWidth - 392 ? 'on-right' : ''}` : ''}`} popover={pinned ? 'manual' : undefined} inert={away} data-block={id} data-skin={skin === 'plain' ? undefined : skin} data-own={own ? '' : undefined} aria-label={title}
      style={{ transform: place(shown.x, shown.y), width: shown.w, height: shown.h, zIndex: spot ? block.z + 2 : block.z, order: Math.round(block.y / 200) * 1000 + Math.round(block.x / 24), ...(pinned && { '--clear': glassOf(block) / 100 }), ...(block.accent && { '--hue': hueOf(block.accent) }) } as any}
      onPointerDownCapture={() => raise(id)}
      onContextMenu={e => offer(e, [
        !(pinned && inCinema()) && { label: 'Block settings', icon: Settings2, run: () => useBoard.setState({ settings: id }) }, pin, !spot && !pinned && { label: 'Zoom to this block', icon: Focus, run: () => flyTo(block) },
        !isStacked() && !pinned && !out && canPopOut() && { label: 'Open in its own window', icon: AppWindow, run: () => popOut(block) },
        block.type !== 'deskchat' && { label: 'Duplicate block', icon: CopyPlus, run: () => duplicateBlock(id) }, !pinned && !isStacked() && lockItem(block), !pinned && arrowItem(block, e), !pinned && !isStacked() && wiresItem(block), !pinned && !locked && groupItem(block), !pinned && !spot && !locked && boardItem(block), !locked && { label: 'Remove block', icon: Trash2, danger: true, run: () => swallow(shown) }])}>
      <div className="shell">
        <header className="block-head" tabIndex={0} onPointerDown={e => grab(e, null)} onKeyDown={keys}
          onDoubleClick={e => { if (!(e.target as Element).closest('button, input') && !pinned) flyTo(block) }}
          aria-label={`${title}. Arrow keys move, Shift and arrow keys resize, Delete removes.`}>
          {pinned && isChat(block) && <Glass block={block} />}
          <Icon size={16} /><h2>{title}</h2>
          {Head && !out && <Suspense fallback={null}><Head block={block} config={block.config} setConfig={setConfig} /></Suspense>}
          {locked && !pinned && <IconButton className="lock" label="Locked. Click to unlock" onClick={() => updateConfig(id, { lock: undefined })}><Lock size={15} /></IconButton>}
          {pin && <IconButton className="pin" label={pin.label} aria-pressed={!!pinned} onClick={pin.run}><pin.icon size={16} /></IconButton>}
          <IconButton label={settings ? 'Close settings' : 'Block settings'} aria-expanded={settings} onClick={() => useBoard.setState({ settings: settings ? null : id })}><Settings2 size={16} /></IconButton>
        </header>
        <div className="block-body" onPointerDown={block.type === 'frame' ? e => grab(e, null) : undefined}>
          <Boundary>
            {out ? <div className="is-out"><AppWindow size={26} /><p>In its own window</p><button className="btn" onClick={() => bringBack(id)}>Bring it back</button></div> : <Suspense fallback={null}><View block={block} config={block.config} setConfig={setConfig} /></Suspense>}
            <AnimatePresence>{settings && <BlockSettings key="s" block={block} setConfig={setConfig} onRemove={() => swallow(shown)} />}</AnimatePresence>
          </Boundary>
        </div>
      </div>
      {pinned && ([['w', -1, 0], ['n', 0, -1], ['nw', -1, -1], ['ne', 1, -1], ['sw', -1, 1]] as const).map(([k, x, y]) => <i key={k} className={`grip ${k}`} onPointerDown={e => grab(e, { x, y })} />)}
      <i className="grip e" onPointerDown={e => grab(e, { x: 1, y: 0 })} />
      <i className="grip s" onPointerDown={e => grab(e, { x: 0, y: 1 })} />
      <i className="grip se" onPointerDown={e => grab(e, { x: 1, y: 1 })} />
      {!pinned && <Ties id={id} />}
    </article>
  )
})
