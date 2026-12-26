/** Small cards that appear while pointing at something, in VoidSync's own look. Spread `hinting(() => what it says)` onto an element. */
import { knob } from '../lib/knobs.ts'
import { useLayoutEffect, useRef, type PointerEvent, type FocusEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { create } from 'zustand'
import { layer } from '../lib/popover.ts'
import './hint.css'

const useHint = create<{ now: { n: number; by: Element; say: () => ReactNode } | null }>(() => ({ now: null }))
let timer = 0, over = 0, count = 0
const hide = () => { clearTimeout(timer); if (useHint.getState().now) { over = Date.now(); useHint.setState({ now: null }) } }
/** After one was open, the next comes at once. */
const later = (by: Element, say: () => ReactNode, ms = Date.now() - over < 400 ? 40 : knob('hint-delay')) => { clearTimeout(timer); timer = window.setTimeout(() => { if (by.isConnected) useHint.setState({ now: { n: ++count, by, say } }) }, ms) }
/** A finger holds it instead of pointing at it. */
export const hinting = (say: () => ReactNode) => ({
  onPointerEnter: (e: PointerEvent) => { if (e.pointerType === 'mouse') later(e.currentTarget, say) }, onPointerLeave: hide, onPointerCancel: hide,
  onPointerDown: (e: PointerEvent) => { if (e.pointerType !== 'mouse') later(e.currentTarget, say, 380) }, onPointerUp: (e: PointerEvent) => { if (e.pointerType !== 'mouse') clearTimeout(timer) },
  onFocus: (e: FocusEvent) => { if (e.currentTarget.matches(':focus-visible')) later(e.currentTarget, say) }, onBlur: hide,
})
export function Hints() {
  const now = useHint(s => s.now)
  return now && createPortal(<Card key={now.n} by={now.by}>{now.say()}</Card>, layer(now.by))
}
function Card({ by, children }: { by: Element; children: ReactNode }) {
  const el = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const m = el.current!, w = m.ownerDocument.defaultView!
    m.showPopover()
    const place = () => {
      const r = by.getBoundingClientRect(), { offsetWidth, offsetHeight } = m, left = Math.max(8, Math.min(r.x + r.width / 2 - offsetWidth / 2, w.innerWidth - offsetWidth - 8)), above = r.y > offsetHeight + 16
      Object.assign(m.style, { left: `${left}px`, top: `${above ? r.y - offsetHeight - 9 : r.bottom + 9}px`, transformOrigin: `${r.x + r.width / 2 - left}px ${above ? '100%' : '0'}` })
    }
    place()
    const ro = new ResizeObserver(place)
    ro.observe(m)
    w.addEventListener('scroll', hide, true); w.addEventListener('blur', hide); w.addEventListener('pointerdown', hide, true); w.addEventListener('keydown', hide, true)
    return () => { ro.disconnect(); w.removeEventListener('scroll', hide, true); w.removeEventListener('blur', hide); w.removeEventListener('pointerdown', hide, true); w.removeEventListener('keydown', hide, true) }
  }, [by])
  return <div ref={el} className="hint-card" popover="manual" role="tooltip">{children}</div>
}
