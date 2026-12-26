import { knob } from '../lib/knobs.ts'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Star } from 'lucide-react'
import type { Art } from '../../../shared/types.ts'
import { folderItem, openMenuAt } from '../lib/menu.ts'
import { toggleSave, useLibrary } from '../state/library.ts'

/** How long it's held until the folders open, in ms. The ring in overlays.css takes as long. */
export function SaveButton({ art, labelled }: { art: Art; labelled?: boolean }) {
  const on = useLibrary(s => s.saved.has(art.key)), what = on ? 'Remove from collection' : 'Save to collection'
  const [burst, setBurst] = useState(0), [held, setHeld] = useState(false), stop = useRef<(() => void) | null>(null)
  useEffect(() => () => stop.current?.(), [])
  function hold(e: PointerEvent) {
    if (e.button || !e.isPrimary) return
    const { pointerId, clientX: x, clientY: y } = e, w = e.currentTarget.ownerDocument.defaultView!
    let open = false
    const timer = setTimeout(() => {
      open = true
      setHeld(false)
      openMenuAt(x + 8, y + 4, folderItem([art]).more!)
    }, knob('star-hold'))
    // Letting go after that isn't a click, wherever it lands.
    const quiet = (c: Event) => { c.preventDefault(); c.stopImmediatePropagation() }
    const move = (m: globalThis.PointerEvent) => { if (m.pointerId === pointerId && !open && Math.hypot(m.clientX - x, m.clientY - y) > 12) end() }
    const up = (u: globalThis.PointerEvent) => { if (u.pointerId !== pointerId) return; if (open) { w.addEventListener('click', quiet, true); setTimeout(() => w.removeEventListener('click', quiet, true)) } end() }
    // On touch screens, holding also asks for the menu of what's below.
    const menu = (m: Event) => { if (e.pointerType !== 'mouse') quiet(m) }
    const end = () => {
      clearTimeout(timer); setHeld(false); stop.current = null
      w.removeEventListener('pointermove', move); w.removeEventListener('pointerup', up, true); w.removeEventListener('pointercancel', up, true); w.removeEventListener('contextmenu', menu, true)
    }
    stop.current?.()
    stop.current = end
    setHeld(true)
    w.addEventListener('pointermove', move); w.addEventListener('pointerup', up, true); w.addEventListener('pointercancel', up, true); w.addEventListener('contextmenu', menu, true)
  }
  return (
    <button type="button" className={`save ${labelled ? 'btn' : ''} ${on ? 'on' : ''}`} aria-pressed={on} aria-label={what} title={`${what}. Hold to pick a folder`}
      onPointerDown={hold} onMouseDown={e => /* Or the picture would be dragged. */ e.preventDefault()}
      onClick={e => { e.stopPropagation(); if (!on) setBurst(b => b + 1); void toggleSave(art) }}>
      <span className="star">
        <Star size={17} fill={on ? 'currentColor' : 'none'} key={String(on)} />
        {held && <svg className="hold" viewBox="0 0 32 32" aria-hidden><circle cx="16" cy="16" r="14" pathLength={1} /></svg>}
        {burst > 0 && <span className="burst" key={burst}>{Array.from({ length: 8 }, (_, i) => <i key={i} style={{ '--a': `${i * 45}deg` } as any} />)}</span>}
      </span>
      {labelled && (on ? 'Saved' : 'Save')}
    </button>
  )
}
