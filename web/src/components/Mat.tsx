/** A group on the canvas: a mat that blocks lie on. */
import { memo, useEffect, useLayoutEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { Archive, Boxes, Focus, LayoutGrid, Lock, Minimize2, Palette, Pencil, Trash2, Ungroup } from 'lucide-react'
import { carrying } from '../lib/cursors.ts'
import { ghost, place } from '../lib/ghost.ts'
import { drawLines, type Aligned } from '../lib/guides.ts'
import { membersOf } from '../lib/mats.ts'
import { offer } from '../lib/menu.ts'
import { camera, edgePan, flyTo, GRID, putAway, snap, toWorld, updateBlock, updateConfig, useBoard } from '../state/board.ts'
import { deskId } from '../state/desks.ts'
import { focusOn, groupSize, leaveFocus, moveGroup, nameOf, removeGroup, resizeGroup, tidyGroup } from '../state/groups.ts'
import { Ties } from './Arrows.tsx'
import { accents, arrowItem, boardItem, heldBack, hueOf, lockItem, neighbours } from './BlockFrame.tsx'
import './mat.css'

export const Mat = memo(function Mat({ id }: { id: string }) {
  const mat = useBoard(s => s.blocks[id]), at = useBoard(s => s.focus?.rects[id]), scale = useBoard(s => (s.focus?.id === id ? s.focus.scale : 1))
  const dim = useBoard(s => !!s.focus && s.focus.id !== id), naming = useBoard(s => s.naming === id)
  const count = useBoard(s => membersOf(s.blocks, id).length)
  const el = useRef<HTMLElement>(null), stop = useRef<(() => void) | null>(null)
  useLayoutEffect(() => { if (useBoard.getState().spawned.delete(id)) el.current!.animate({ opacity: [0, 1], scale: [0.94, 1] }, { duration: 420, easing: 'cubic-bezier(.2,1.15,.35,1)' }) }, [id])
  useEffect(() => () => stop.current?.(), [])
  if (!mat) return null
  const name = nameOf(mat), r = at ?? mat, locked = !!mat.config.lock

  function grab(e: PointerEvent, edges: { x: number; y: number } | null) {
    if (e.button || at || locked || (e.target as Element).closest('button, input')) return
    e.preventDefault()
    const node = el.current!, { blocks } = useBoard.getState(), m = blocks[id]
    node.querySelector<HTMLElement>('.mat-head')!.focus({ preventScroll: true })
    // The mat and everything on it move as one.
    const riders = edges ? [] : membersOf(blocks, id).flatMap(b => { const n = document.querySelector<HTMLElement>(`[data-block="${b.id}"]`); return n ? [{ b, n }] : [] })
    const from = toWorld(e.clientX, e.clientY), pointer = { x: e.clientX, y: e.clientY }
    const near = neighbours(id)
    let alt = e.altKey, stick: Aligned = { lines: [] }, d = { x: 0, y: 0 }, started = false, raf = 0
    const show = () => {
      if (edges) return Object.assign(node.style, { width: `${m.w + d.x * edges.x}px`, height: `${m.h + d.y * edges.y}px` })
      node.style.transform = place(m.x + d.x, m.y + d.y)
      for (const { b, n } of riders) n.style.transform = place(b.x + d.x, b.y + d.y)
    }
    /** How far it's moved or stretched once it's let go: in line with others, or else on the grid. */
    const landed = () => {
      if (!edges) return { x: stick.x !== undefined ? d.x : snap(d.x), y: stick.y !== undefined ? d.y : snap(d.y) }
      const size = groupSize(id, m.w + d.x * edges.x, m.h + d.y * edges.y)
      return { x: (stick.w !== undefined ? Math.max(size.w - GRID / 2, stick.w) : size.w) - m.w, y: (stick.h !== undefined ? Math.max(size.h - GRID / 2, stick.h) : size.h) - m.h }
    }
    const tick = () => {
      raf = requestAnimationFrame(tick)
      if (!edges) edgePan(pointer)
      const to = toWorld(pointer.x, pointer.y)
      d = { x: to.x - from.x, y: to.y - from.y }
      const now = edges ? { x: m.x, y: m.y, w: m.w + d.x * edges.x, h: m.h + d.y * edges.y } : { x: m.x + d.x, y: m.y + d.y, w: m.w, h: m.h }
      stick = near(now, alt, edges ?? undefined)
      d = edges ? { x: stick.w !== undefined ? stick.w - m.w : d.x, y: stick.h !== undefined ? stick.h - m.h : d.y } : { x: stick.x !== undefined ? stick.x - m.x : d.x, y: stick.y !== undefined ? stick.y - m.y : d.y }
      drawLines(stick.lines, camera.s)
      show()
      carrying(id, edges ? { x: m.x, y: m.y, w: m.w + d.x * edges.x, h: m.h + d.y * edges.y } : { x: m.x + d.x, y: m.y + d.y, w: m.w, h: m.h })
      const l = landed()
      ghost(edges ? { x: m.x, y: m.y, w: m.w + l.x, h: m.h + l.y } : { x: m.x + l.x, y: m.y + l.y, w: m.w, h: m.h })
    }
    const move = (ev: globalThis.PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return
      pointer.x = ev.clientX; pointer.y = ev.clientY; alt = ev.altKey
      if (started || Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 4) return
      started = true
      for (const n of [node, ...riders.map(x => x.n)]) n.classList.add('riding')
      document.body.classList.add('moving')
      tick()
    }
    const end = (ev?: Event) => {
      if (ev && (ev as globalThis.PointerEvent).pointerId !== e.pointerId) return
      stop.current = null
      cancelAnimationFrame(raf)
      removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end)
      document.body.classList.remove('moving')
      ghost(null); drawLines([], 1)
      if (!started) return
      carrying(id, null)
      for (const n of [node, ...riders.map(x => x.n)]) n.classList.remove('riding')
      // Written directly too: React skips the DOM when things land where they started.
      d = landed()
      show()
      if (edges) resizeGroup(id, m.w + d.x, m.h + d.y, true); else moveGroup(id, d.x, d.y)
    }
    stop.current = () => end()
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end)
  }
  function keys(e: KeyboardEvent) {
    if (e.target !== e.currentTarget) return
    const d = ({ ArrowLeft: [-GRID, 0], ArrowRight: [GRID, 0], ArrowUp: [0, -GRID], ArrowDown: [0, GRID] } as Record<string, number[]>)[e.key]
    if (e.key === 'Enter') at ? leaveFocus() : focusOn(id)
    else if (at) return
    else if (locked && (d || e.key === 'Delete' || e.key === 'Backspace')) heldBack(mat)
    else if (d && e.shiftKey) resizeGroup(id, mat.w + d[0], mat.h + d[1])
    else if (d) moveGroup(id, d[0], d[1])
    else if (e.key === 'F2') rename()
    else if (e.key === 'Delete' || e.key === 'Backspace') removeGroup(id, false)
    else return
    e.preventDefault()
  }
  const rename = () => useBoard.setState({ naming: id })
  const named = (title: string) => { if (useBoard.getState().naming !== id) return; useBoard.setState({ naming: null }); if (title.trim() !== (mat.title ?? '')) updateBlock(id, { title: title.trim() || undefined }) }

  return (
    <section ref={el} className={`mat ${at ? 'focused' : ''} ${dim ? 'dimmed' : ''} ${locked ? 'locked' : ''}`} data-mat={id} inert={dim} aria-label={`Group ${name}, ${count} ${count === 1 ? 'block' : 'blocks'}`}
      style={{ transform: place(r.x, r.y), width: r.w, height: r.h, '--unit': 1 / scale, ...(mat.accent && { '--hue': hueOf(mat.accent) }) } as any}
      onContextMenu={e => offer(e, at ? [{ label: 'Leave focus', icon: Minimize2, run: leaveFocus }] : [
        { label: 'Focus on this group', icon: Focus, run: () => focusOn(id) }, { label: 'Zoom to this group', icon: Boxes, run: () => flyTo(mat) }, { label: 'Tidy this group', icon: LayoutGrid, run: () => tidyGroup(id) }, lockItem(mat), arrowItem(mat, e), !locked && boardItem(mat), !locked && count > 0 && !deskId(mat.board) && { label: 'Put away for later', icon: Archive, run: () => putAway(id) },
        { label: 'Rename', icon: Pencil, run: rename }, { label: 'Colour', icon: Palette, more: [{ label: 'Your accent colour', run: () => updateBlock(id, { accent: undefined }) }, ...Object.keys(accents).map(a => ({ label: a[0].toUpperCase() + a.slice(1), run: () => updateBlock(id, { accent: a }) }))] }],
        at || locked ? [] : [{ label: 'Ungroup', icon: Ungroup, run: () => removeGroup(id, false) }, count > 0 && { label: 'Remove with its blocks', icon: Trash2, danger: true, run: () => removeGroup(id, true) }])}>
      <header className="mat-head" tabIndex={0} onPointerDown={e => grab(e, null)} onKeyDown={keys} onDoubleClick={e => { if (!(e.target as Element).closest('button, input')) rename() }}
        aria-label={`Group ${name}. Arrow keys move it with its blocks, Shift and arrow keys resize, Enter focuses, F2 renames, Delete ungroups.`}>
        {naming ? <input autoFocus defaultValue={mat.title ?? ''} maxLength={60} placeholder="Name this group" aria-label="Group name" onFocus={e => e.target.select()} onBlur={e => named(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') named(e.currentTarget.value); else if (e.key === 'Escape') { e.stopPropagation(); named(mat.title ?? '') } }} /> : <h2>{name}</h2>}
        {locked && <button type="button" className="icon-btn lock" aria-label="Locked. Click to unlock" title="Locked. Click to unlock" onClick={() => updateConfig(id, { lock: undefined })}><Lock size={15} /></button>}
        <button className="btn ghost" onClick={() => (at ? leaveFocus() : focusOn(id))}>{at ? <><Minimize2 size={15} />Leave focus</> : <><Focus size={15} />Focus</>}</button>
      </header>
      {!count && <p>Drag blocks here to keep them together.</p>}
      <i className="grip e" onPointerDown={e => grab(e, { x: 1, y: 0 })} /><i className="grip s" onPointerDown={e => grab(e, { x: 0, y: 1 })} /><i className="grip se" onPointerDown={e => grab(e, { x: 1, y: 1 })} />
      <Ties id={id} />
    </section>
  )
})
