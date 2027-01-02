/**
 * Slow or small decoration moves about 30 times a second instead of with every picture of the screen: each step makes the browser put the
 * whole page together anew, up to 144 times a second, and here nobody sees the difference. Names even had their styles worked out each time, whether a step was due or not. The CSS animations stay as they're written, only their clock is ours.
 */
import { useRest, useStill } from './rest.ts'

/** A little under 1/30 s: together with the wait for the next picture it's always the same number of them. */
const STEP = 25
/** What tells it to hold still, as an attribute of the page (lib/rest.ts). Empty: nothing does. */
export type Rests = '' | 'data-rest' | 'data-rest-back' | 'data-rest-hole'
interface Taken { all: { a: Animation; t: number; each: number }[]; rests: Rests }
const still = (r: Rests) => !!r && document.documentElement.hasAttribute(r)
const taken = new Map<Element, Taken>()
let timer = 0, last = 0, count = 0

function tick(now: number) {
  timer = 0
  // After a pause it goes on where it was.
  const by = Math.min(100, now - last)
  let moved = false
  last = now; count++
  for (const { all, rests } of taken.values()) if (!still(rests)) { moved = true; for (const one of all) { one.t += by; if (count % one.each === 0) one.a.currentTime = one.t } }
  if (moved) go()
}
const go = () => { if (!timer && taken.size) timer = window.setTimeout(() => requestAnimationFrame(tick), STEP) }
/** Takes over everything endless inside. Once more when there's something new in it. What moves by less than a pixel each time, and names, which are painted anew with each step, say `--each: 3` in its CSS, to move only every third time. */
export function slow(e: Element, rests: Rests) {
  const all = e.getAnimations({ subtree: true }).filter(a => a.effect?.getTiming().iterations === Infinity).map(a => {
    const t = Number(a.currentTime ?? 0), target = (a.effect as KeyframeEffect).target as HTMLElement
    a.pause()
    // It stays a layer of its own, as with an animation that runs. Otherwise each step would paint it anew. Names are always painted, and the black hole's CSS says it itself.
    if (!e.matches('.nm, .void-btn')) target.style.willChange = 'transform, opacity'
    return { a, t, each: Number(getComputedStyle(target).getPropertyValue('--each')) || 1 }
  })
  if (all.length) { taken.set(e, { all, rests }); go() } else taken.delete(e)
}
export const letGo = (e: Element) => { taken.delete(e) }
// Some have been without their animation while everything rested.
useRest.subscribe(({ on }) => { if (!on) for (const [e, { rests }] of [...taken]) if (rests === 'data-rest') slow(e, rests); go() })
useStill.subscribe(go)
