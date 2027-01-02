/**
 * Decoration holds still while nobody is there to see it: the black hole, painted backgrounds, belts. Even the smallest
 * thing that turns makes the browser draw the whole page anew, up to 144 times a second. `data-rest` on the page says so.
 * Backgrounds (`data-rest-back`) and the black hole (`data-rest-hole`) have a say of their own, as Rift lies over Discord and is more sparing:
 * there the hole only turns under the mouse and just after opening, and decoration rests sooner. `data-quiet` comes from Rift while it streams.
 */
import { knob } from './knobs.ts'
import { create } from 'zustand'

/** Without any input for this long, or for this long once another window is used. Players in blocks keep their input to themselves. */
const ELSEWHERE = 2000, SOONER = 5000, OPENED = 3000
/** The page is in VoidSync Rift. */
const rift = typeof window.voidsyncProgram === 'object' && window.voidsyncProgram.name === 'rift'
export const useRest = create(() => ({ on: false }))
/** The same for backgrounds and for the black hole. */
export const useStill = create(() => ({ back: false, hole: false }))

let last = Date.now(), opened = last
/** Why the hole turns in Rift: the mouse is on it, or something is on its way to it. */
const near = new Set<string>()
function look() {
  const root = document.documentElement, now = Date.now(), quiet = root.hasAttribute('data-quiet'), after = Number(knob('rest-after')), rested = (ms: number) => quiet || now - last > (document.hasFocus() ? ms : ELSEWHERE)
  const on = rested(rift ? Math.min(after, SOONER) : after), back = rested(after), hole = on || (rift && !near.size && now - opened >= OPENED), was = useStill.getState()
  if (back !== was.back || hole !== was.hole) {
    root.toggleAttribute('data-rest-back', back); root.toggleAttribute('data-rest-hole', hole)
    useStill.setState({ back, hole })
  }
  if (on === useRest.getState().on) return
  root.toggleAttribute('data-rest', on)
  useRest.setState({ on })
}
export function holeNear(why: string, on: boolean) { if (on) near.add(why); else near.delete(why); if (rift) look() }
const wake = () => { last = Date.now(); if (useRest.getState().on || useStill.getState().back) look() }
for (const type of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart', 'focus', 'dragover']) addEventListener(type, wake, { capture: true, passive: true })
document.addEventListener('visibilitychange', () => { if (!document.hidden) { opened = Date.now(); setTimeout(look, OPENED + 20) } wake(); look() })
setInterval(look, 1000)
