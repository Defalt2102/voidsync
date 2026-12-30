/** One screen's part of Genesis. All screens follow the same clock, so nothing has to be passed between them while it plays. */
import { genesis, TIMES, ways } from './genesis.js'

const { say, on } = globalThis.everywhere, shade = document.querySelector('div'), hint = document.querySelector('p'), canvas = document.querySelector('canvas'), { dark: DARK, end: END } = TIMES
/** Closing it is the same backwards, and faster. */
const BACK = 1.9
let g = null, o = null, from = 0, prepared = false, next = null, told = false, over = false, came = performance.now()
const pictures = parts => Promise.all(parts.map(async p => ({ at: p.at, source: await createImageBitmap(new Blob([p.picture]), { imageOrientation: 'flipY', premultiplyAlpha: 'premultiply' }) })))
const size = () => [o.all.width * devicePixelRatio, o.all.height * devicePixelRatio]
/** Without a graphics card that can do it, it's only dark for a moment. */
function plain() {
  shade.style.transition = 'opacity .45s'; shade.style.opacity = 1; say('ready', 'plain')
  setTimeout(() => say('dark'), 480); on('next', () => setTimeout(() => { shade.style.opacity = 0; setTimeout(say, 480, 'done') }, 250))
}
/** Until the drawings are ready, it already gets dark, from the window outwards. */
function dim() {
  const u = Math.min(o.window.height, o.window.width / 1.35) / 2, at = r => [r.x / u, -(r.y + r.height) / u, (r.x + r.width) / u, -r.y / u], { way, longest } = ways(o.screens.map(at), 0, [(o.window.x + o.window.width / 2) / u, -(o.window.y + o.window.height / 2) / u])
  const mine = o.screens.findIndex(s => s.x === o.view.x && s.y === o.view.y), late = way[Math.max(0, mine)][2] / longest * 700
  return shade.animate([{ opacity: 0 }, { opacity: .55 }], { duration: 1100, delay: late, easing: 'ease-in-out', fill: 'both' })
}
on('everywhere', async got => {
  o = got; const s = o.screens, x = Math.min(...s.map(r => r.x)), y = Math.min(...s.map(r => r.y)); o.all = { width: Math.max(...s.map(r => r.x + r.width)) - x, height: Math.max(...s.map(r => r.y + r.height)) - y }
  if (o.plain) return plain()
  const first = o.back ? null : dim()
  try {
    g = genesis(canvas, { level: 4 }); if (!g) { first?.cancel(); return plain() }
    canvas.addEventListener('webglcontextlost', () => { /* When it was let go on purpose, nothing is wrong. */ if (g && !over) say('failed', 'The graphics card let go of it.') })
    say('at', 'made'); await g.ready(); say('at', 'compiled'); g.place({ ...o, k: devicePixelRatio })
    g.picture(o.back ? 'now' : 'old', await pictures(o.parts), ...size()); o.parts = null; say('at', 'pictures')
    if (!g.tune() && !o.forced) { first?.cancel(); g.gone(); g = null; return plain() }
    say('ready', `level ${g.level}, ${Math.round(g.cost * 10) / 10} ms`)
    prepared = () => { first?.finish(); requestAnimationFrame(frame) }; if (from) prepared()
  } catch (e) { say('failed', String(e.stack ?? e).slice(0, 2000)) }
})
// Some screens may be ready before others. All count from the same moment.
on('go', at => { from = at; if (prepared) prepared() })
on('next', async parts => { try { next = await pictures(parts) } catch (e) { console.error(e) } })
on('leave', () => { over = true; document.body.classList.add('gone') })

let last = 0, slow = 0, drawn = 0
const spent = []
function frame(now) {
  if (over) return
  requestAnimationFrame(frame)
  // No more than about 70 pictures a second, however fast the screen is.
  const since = now - last; if (since < 13.2) return
  last = now
  const run = (Date.now() - from) / 1000, { pace } = o, t = o.back ? END - run * BACK * pace : run * pace - DARK
  if (run < 0) return
  // Each frame that takes too long counts. Then it gets plainer at once, and never finer again.
  if (++drawn > 5 && since < 500) { spent.push(since); slow = since > 27 ? slow + 1 : Math.max(0, slow - .34); if (slow > 6) { slow = -20; if (g.level < 4) g.level++ } }
  // What comes next is put on the graphics card when nobody can see that take a moment.
  if (next && (t > TIMES.gone && t < TIMES.burst || o.back && t < TIMES.gone || !o.back && t > TIMES.burst)) { g.picture(o.back ? 'old' : 'now', next, ...size()); next = null }
  if (!told && (o.back ? t < TIMES.land - .1 : t > .3)) { told = true; say('dark') }
  if (o.back ? t <= -DARK : t >= END) { over = true; g.clear(); g.gone(); say('done', `level ${g.level}, ${drawn} pictures, ${Math.round(1000 / (spent.reduce((a, b) => a + b, 0) / spent.length || 1))} a second`); return }
  if (globalThis.hold !== undefined) return g.draw(globalThis.hold)
  // The shade was only there until this took over.
  g.draw(t); if (shade.style.display !== 'none' && (o.back || t > -.02)) shade.style.display = 'none'
}
addEventListener('keydown', e => { if (e.key === 'Escape') say('skip') })
// The click that began it must not end it.
addEventListener('pointerdown', () => { if (performance.now() - came > 1500) say('skip') })
let quiet = 0
addEventListener('pointermove', e => { if (!e.movementX && !e.movementY || performance.now() - came < 1500 || !o?.main) return; hint.classList.add('on'); clearTimeout(quiet); quiet = setTimeout(() => hint.classList.remove('on'), 1600) })
addEventListener('contextmenu', e => e.preventDefault())
// Everything above listens now.
say('here')
