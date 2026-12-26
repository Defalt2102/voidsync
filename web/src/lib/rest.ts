/**
 * Decoration holds still while nobody is there to see it: the black hole, painted backgrounds, belts. Even the smallest
 * thing that turns makes the browser draw the whole page anew, up to 144 times a second. `data-rest` on the page says so.
 */
import { knob } from './knobs.ts'
import { create } from 'zustand'

/** Without any input for this long, or for this long once another window is used. Players in blocks keep their input to themselves. */
const ELSEWHERE = 2000
export const useRest = create(() => ({ on: false }))

let last = Date.now()
function look() {
  const on = Date.now() - last > (document.hasFocus() ? knob('rest-after') : ELSEWHERE)
  if (on === useRest.getState().on) return
  document.documentElement.toggleAttribute('data-rest', on)
  useRest.setState({ on })
}
const wake = () => { last = Date.now(); if (useRest.getState().on) look() }
for (const type of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart', 'focus', 'dragover']) addEventListener(type, wake, { capture: true, passive: true })
document.addEventListener('visibilitychange', wake)
setInterval(look, 1000)
