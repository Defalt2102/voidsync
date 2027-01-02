import type { PointerEvent } from 'react'

/** How far a message is pulled before letting go answers it, and how far it goes at most. */
const ENOUGH = 56, MOST = 80

/** A finger pulling a message to the right answers it. The message is moved directly, not through React. */
export function swipeAside(e: PointerEvent<HTMLElement>, answer: () => void) {
  if (e.pointerType !== 'touch' || !e.isPrimary || (e.target as Element).closest('input, textarea')) return
  const el = e.currentTarget, id = e.pointerId, x = e.clientX, y = e.clientY
  let pull = 0, on = false
  const move = (m: globalThis.PointerEvent) => {
    if (m.pointerId !== id) return
    const dx = m.clientX - x, dy = m.clientY - y
    if (!on) {
      if (Math.hypot(dx, dy) < 10) return
      // Up, down or to the left is something else.
      if (dx < Math.abs(dy) * 1.5) return stop()
      on = true; el.classList.add('swiping')
    }
    const was = pull >= ENOUGH
    pull = Math.max(0, Math.min(MOST, dx - 10))
    el.style.translate = `${pull}px`
    el.style.setProperty('--pulled', String(Math.min(1, pull / ENOUGH)))
    el.classList.toggle('answers', pull >= ENOUGH)
    if (!was && pull >= ENOUGH) navigator.vibrate?.(8)
  }
  const stop = () => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); removeEventListener('contextmenu', stop)
    if (!on) return
    el.classList.remove('swiping', 'answers'); el.style.translate = ''
  }
  const up = (u: globalThis.PointerEvent) => {
    if (u.pointerId !== id) return
    const go = u.type === 'pointerup' && pull >= ENOUGH
    // Letting go of a pulled picture or link must not open it.
    if (on) { const eat = (c: Event) => { c.stopPropagation(); c.preventDefault() }; addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => removeEventListener('click', eat, true), 50) }
    stop()
    if (go) answer()
  }
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up); addEventListener('contextmenu', stop)
}
