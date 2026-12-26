/** Application mode shows one block at a time. Holding something you're dragging over another one in the sidebar opens it, so it can be dropped there. Rows it works on have `data-spring`. */
import { knob } from './knobs.ts'

let on: HTMLElement | null = null, timer: ReturnType<typeof setTimeout> | undefined, seen = 0, hand = false
/** Whether something is in the air, so the block it came from isn't let go of. */
export const carrying = () => Date.now() - seen < 1000
export function letBe() { clearTimeout(timer); on?.removeAttribute('data-opening'); on = null }
/** What's under the pointer. `byHand` is for what's carried without the browser's own dragging, see carry.ts. */
export function pointAt(under: Element | null, byHand = false) {
  seen = Date.now(); hand = byHand
  const to = under?.closest<HTMLElement>('[data-spring]:not([aria-current=true], [aria-expanded=true])') ?? null
  if (to === on) return
  letBe()
  if (!to) return
  on = to
  to.style.setProperty('--hold', `${knob('drag-open')}ms`); to.dataset.opening = ''
  timer = setTimeout(() => { letBe(); seen = Date.now(); if (to.isConnected) to.click() }, knob('drag-open'))
}
/** For the browser's own dragging. Firefox on Linux says nothing while the pointer holds still, so silence doesn't mean that it's over. */
export function springing() {
  let entered = 0
  const heard: [string, (e: Event) => void][] = [
    ['dragover', e => pointAt(e.target instanceof Element ? e.target : null)], ['drop', letBe], ['dragend', letBe],
    // Going from one thing to another enters the next one first. Only leaving the window doesn't.
    ['dragenter', () => { entered = Date.now() }], ['dragleave', () => { if (Date.now() - entered > 60) letBe() }],
    // There are none during a drag. `dragend` stays away when what it started from is gone.
    ['mousemove', () => { if (on && !hand) letBe() }],
  ]
  for (const [t, f] of heard) document.addEventListener(t, f, true)
  return () => { letBe(); for (const [t, f] of heard) document.removeEventListener(t, f, true) }
}
