/** Opens and closes VoidSync over Discord, with the drawing people chose. See effects.js for those. */
import { EFFECTS, painter } from './effects.js'

const canvas = document.querySelector('canvas'), paint = painter(canvas), frame = () => new Promise(requestAnimationFrame)
/** Drawings this graphics card can't keep up with go without their finest parts, and then with fewer pixels. */
const plain = {}, coarse = {}
/** Graphics cards prepare a drawing the first time they do it. That's done while nobody waits for it. */
async function warm(kind) { await paint.ready(kind); if (playing) return; paint.use(kind); paint.warm(); paint.rest(); globalThis.program.rift('warm') }
let playing = false

/** Plays it and says how long each picture took. */
async function play(o) {
  const { ms, backwards } = o, took = [], slow = n => globalThis.hold === undefined && took.slice(-n).sort((a, b) => a - b)[n >> 1] > 26
  globalThis.at = 0
  let start = await frame(), last = start
  for (;;) {
    const now = await frame()
    // Tests stop it on the way to take pictures.
    if (globalThis.hold < (now - start) / ms) { start = now - globalThis.hold * ms; if (globalThis.at === globalThis.hold) { await new Promise(r => setTimeout(r, 200)); continue } }
    const x = globalThis.hold <= (now - start) / ms ? globalThis.hold : Math.min(1, (now - start) / ms)
    took.push(now - last); last = now
    if (took.length === 14 && slow(10)) plain[paint.kind] = true
    if (took.length === 28 && plain[paint.kind] && !coarse[paint.kind] && slow(10)) { coarse[paint.kind] = true; paint.set({ ...o, picture: null }, devicePixelRatio * .6) }
    globalThis.at = x; paint.draw(backwards ? 1 - x : x, plain[paint.kind] ? 0 : 1)
    if (x === 1) return took
  }
}
if (globalThis.program) {
  if (paint) globalThis.program.onEffect(kind => void warm(EFFECTS[kind] ? kind : 'rift').catch(e => console.error(e)))
  globalThis.program.onRift(async o => {
    if (!paint) return globalThis.program.rift('failed')
    playing = true
    try {
      paint.use(o.effect); paint.set(o, devicePixelRatio * (coarse[paint.kind] ? .6 : 1)); paint.draw(o.backwards ? 1 : 0)
      // Until it's really on the screen, nothing behind it may change.
      await frame(); await frame(); globalThis.program.rift('ready')
      const took = await play(o); (globalThis.times ??= []).push(took); (globalThis.kinds ??= []).push(paint.kind)
      await frame(); globalThis.program.rift('done', took)
    } catch (e) { console.error(e); globalThis.program.rift('failed') } finally { playing = false }
  })
  globalThis.program.onRiftOver(() => paint?.rest())
}
