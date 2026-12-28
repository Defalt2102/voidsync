/** Turns the mouse wheel into a smooth zoom around the cursor. */
import { knob } from './knobs.ts'
import { calm } from './calm.ts'
import { setCamera, camera, isStacked, zoomAt } from '../state/board.ts'

/** Whether something under the cursor, up to its block, has more to scroll. */
function scrolls(target: Element) {
  const block = target.closest('.block')
  for (let el: Element | null = block && target; el && el !== block; el = el.parentElement) {
    if (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return true
  }
  return false
}

export function wheelZoom(el: HTMLElement) {
  const at = { x: 0, y: 0 }
  let left = 0, raf = 0, last = 0

  const step = () => {
    raf = 0
    const part = calm() || Math.abs(left) < 0.002 ? left : left * knob('zoom-glide')
    left -= part
    const before = camera.s
    zoomAt(at.x, at.y, Math.exp(part))
    // Nothing is left to do at the closest or widest zoom.
    if (camera.s === before) left = 0
    if (left) raf = requestAnimationFrame(step)
  }
  const wheel = (e: WheelEvent) => {
    if (isStacked()) return
    const pinch = e.ctrlKey || e.metaKey
    // Moving onto a block mid-zoom doesn't turn the zoom into a scroll.
    const zooming = e.timeStamp - last < 250
    if (!pinch && (!zooming || (e.target as Element).closest('.pinned')) && scrolls(e.target as Element)) return
    e.preventDefault()
    // It isn't on the canvas.
    if ((e.target as Element).closest('.pinned')) return
    const unit = e.deltaMode === 1 ? 33 : 1
    if (e.shiftKey && !pinch) return setCamera({ x: camera.x - (e.deltaX || e.deltaY) * unit })
    last = e.timeStamp
    const delta = Math.max(-60, Math.min(60, e.deltaY * unit))
    // Trackpad pinches arrive as many tiny steps, wheel notches as few big ones.
    left += -delta * (pinch && Math.abs(delta) < 40 ? 0.01 : 0.004) * knob('zoom-speed')
    at.x = e.clientX; at.y = e.clientY
    raf ||= requestAnimationFrame(step)
  }
  const stop = () => { left = 0 }
  el.addEventListener('wheel', wheel, { passive: false })
  el.addEventListener('pointerdown', stop)
  return () => {
    cancelAnimationFrame(raf)
    el.removeEventListener('wheel', wheel)
    el.removeEventListener('pointerdown', stop)
  }
}
