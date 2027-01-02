/** The lower edge of VoidSync: torn like the rift, with the void showing and a little light on it. It can be dragged, and moves slowly under the mouse and just after opening. */
let held = false, over = false, calm = matchMedia('(prefers-reduced-motion: reduce)').matches, still = true, turned = false, timer = 0, opened = 0, clock = 0
addEventListener('pointerdown', e => { if (e.button === 0) { held = true; document.body.setPointerCapture(e.pointerId) } })
addEventListener('pointermove', () => { over = true; if (held) program.edge(false) })
for (const up of ['pointerup', 'pointercancel']) addEventListener(up, () => { if (held) { held = false; program.edge(true) } })
document.addEventListener('pointerleave', () => { over = false })
addEventListener('dblclick', () => program.edge('reset'))

const canvas = document.querySelector('canvas'), g = canvas.getContext('2d'), /** Where VoidSync ends in here. */ END = 6
const hash = n => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s) }
const noise = x => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return (hash(i) * (1 - u) + hash(i + 1) * u) * 2 - 1 }
/** How far down the tear goes at `x`. Its shape stays, it only stirs. */
const tear = (x, t) => END + 5 + noise(x / 83) * 3 + noise(x / 29 + 40 + t * .12) * 2.2 + noise(x / 9 + 90) * 1.1 + Math.sin(x / 140 + t * .7) * .8
let glow = 0
function draw() {
  const k = devicePixelRatio, [W, H] = turned ? [innerHeight, innerWidth] : [innerWidth, innerHeight], [cw, ch] = turned ? [H, W] : [W, H], t = calm ? 0 : clock / 1000
  if (canvas.width !== Math.round(cw * k) || canvas.height !== Math.round(ch * k)) { canvas.width = Math.round(cw * k); canvas.height = Math.round(ch * k) }
  // On its side, VoidSync lies right of it instead of above.
  if (turned) g.setTransform(0, k, -k, 0, H * k, 0); else g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, W, H)
  const line = new Path2D(), hole = new Path2D()
  hole.moveTo(0, 0)
  for (let x = 0; x <= W + 3; x += 3) { const y = tear(x, t); if (x) line.lineTo(x, y); else line.moveTo(x, y); hole.lineTo(x, y) }
  hole.lineTo(W + 3, 0); hole.closePath()
  // VoidSync sinks into the void before it's torn off.
  const dark = g.createLinearGradient(0, 0, 0, END); dark.addColorStop(0, '#0c071600'); dark.addColorStop(1, '#0c0716')
  g.fillStyle = dark; g.fill(hole)
  const deep = g.createLinearGradient(0, END - 2, 0, END + 9); deep.addColorStop(0, '#38177500'); deep.addColorStop(1, '#4c1d9590')
  g.fillStyle = deep; g.fill(hole)
  // Light wanders along the edge, brighter here and there.
  glow += ((held ? 1 : over ? .5 : 0) - glow) * (calm ? 1 : .25)
  const light = (a, rgb) => { const l = g.createLinearGradient(0, 0, W, 0); for (let i = 0; i <= 12; i++) l.addColorStop(i / 12, `rgb(${rgb} / ${Math.min(1, a * (.62 + .38 * noise(i * .9 + t * .22) + glow * .6))})`); return l }
  g.lineJoin = 'round'
  for (const [w, a, rgb] of [[13, .07, '109 40 217'], [7, .13, '124 58 237'], [3, .34, '139 92 246'], [1, .75, '221 206 255']]) { g.lineWidth = w; g.strokeStyle = light(a, rgb); g.stroke(line) }
  // Hairline cracks run down from it.
  g.lineWidth = .7
  for (let x = 60 + hash(3) * 90, n = 1; x < W; x += 150 + hash(n * 7) * 190, n++) {
    const y = tear(x, t), lean = hash(n * 3) * 10 - 5, long = 5 + hash(n * 5) * 6
    g.strokeStyle = `rgb(167 139 250 / ${.3 + .2 * noise(n * 5 + t * .4)})`; g.beginPath(); g.moveTo(x, y); g.lineTo(x + lean * .3, y + long * .5); g.lineTo(x + lean, y + long); g.stroke()
  }
}
/** Every step makes Windows put the whole window together again. So few are made, and only under the mouse or for 3 seconds after opening. None in calm mode or while nobody is at it. Its own clock goes on from where it stopped. */
const STEP = 160, moves = () => !document.hidden && !still && !calm && (held || over || glow > .02 || performance.now() - opened < 3000)
function step() { clock += STEP; draw(); globalThis.steps = (globalThis.steps ?? 0) + 1; if (!moves()) { clearInterval(timer); timer = 0 } }
function run() { draw(); if (!moves()) { clearInterval(timer); timer = 0 } else timer ||= setInterval(step, STEP) }
document.addEventListener('visibilitychange', () => { if (!document.hidden) opened = performance.now(); run() })
addEventListener('resize', draw)
// After the ones above, which say whether the mouse is here.
for (const [on, what] of [[window, 'pointermove'], [window, 'pointerup'], [document, 'pointerleave']]) on.addEventListener(what, () => { if (!timer) run() })
program.onCalm((on, rest, side) => { still = rest; turned = !!side; document.documentElement.classList.toggle('turned', turned); calm = on || matchMedia('(prefers-reduced-motion: reduce)').matches; run() })
run()
