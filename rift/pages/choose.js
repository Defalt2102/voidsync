/** Small pictures of the ways to open. They come with the program (scripts/stills.mjs makes them from the drawings), so they're there at once: only the one people look at is prepared, and moves. */
import { EFFECTS, painter } from './effects.js'
import { genesis, TIMES } from './genesis.js'

const main = document.querySelector('main'), box = document.querySelector('div'), tiles = {}, STILL = { rift: .56, hole: .56, nova: .575, stars: .58, dawn: .47, meteor: .56, genesis: 2.75 }
/** The one that takes all screens has a wide card of its own below the others. */
const GENESIS = { name: 'Genesis', about: 'The end of everything on every screen. Then VoidSync, as wide as all of them.' }, ALL = { ...EFFECTS, genesis: GENESIS }
/** How long it opens, stays, closes and stays, in milliseconds. */
const OPEN = 2600, STAY = 700, CLOSE = 1300, REST = 500
let paint = null, W = 0, H = 0, k = 1, fine = 1, page = null, chosen = '', still = false, on = '', since = 0, leaving = false

const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h })
/** A chat for the drawings to play with, and a board that's behind it. Nothing of what's really in Discord. */
function scenes() {
  const c = canvas(W, H), g = c.getContext('2d', { willReadFrequently: true }), round = (x, y, w, h, r, fill) => { g.fillStyle = fill; g.beginPath(); g.roundRect(x * W, y * H, w * W, h * H, r * k); g.fill() }
  const back = () => {
    g.fillStyle = '#0e0819'; g.fillRect(0, 0, W, H)
    g.fillStyle = '#b48cff30'; for (let x = 5; x < W / k; x += 11) for (let y = 5; y < H / k; y += 11) g.fillRect(x * k, y * k, k, k)
    round(.05, .12, .52, .72, 5, '#1d1233'); round(.61, .12, .34, .44, 5, '#1d1233'); round(.61, .62, .34, .22, 5, '#7c4ddb')
    ;['#8a3b67', '#6a3fc0', '#c8664f', '#4a3aa8', '#93408f', '#3f5bc4'].forEach((f, i) => round(.08 + i % 3 * .16, .24 + (i > 2) * .29, .14, .25, 3, f))
    ;[.22, .32, .42].forEach((y, i) => round(.65, y, .26 - i * .06, .045, 2, '#a78bfa90'))
  }
  back(); const behind = canvas(W, H); behind.getContext('2d').drawImage(c, 0, 0)
  g.fillStyle = '#1a1a1e'; g.fillRect(0, 0, W, H)
  ;[['#5865f2', .5], ['#faa61a', .72], ['#3ba55d', .4], ['#ec4899', .62]].forEach(([f, w], i) => { round(.05, .1 + i * .215, .075, .12, 9, f); round(.16, .11 + i * .215, .13, .035, 2, '#fff'); round(.16, .17 + i * .215, w, .035, 2, '#8e9099') })
  const d = g.getImageData(0, 0, W, H).data
  for (let i = 0; i < d.length; i += 4) { const r = d[i]; d[i] = d[i + 2]; d[i + 2] = r }
  return { behind, picture: new Uint8Array(d.buffer) }
}
const place = () => ({ box: { x: 0, y: 0, width: W / k, height: H / k }, from: { x: 0, y: H / k * .16 }, unit: .27 })
/** Three small screens before, and VoidSync across them after. */
let big = null
async function prepareBig() {
  const c = tiles.genesis.querySelector('canvas'), w = c.width, h = c.height, before = canvas(w, h), after = canvas(w, h), a = before.getContext('2d'), b = after.getContext('2d'), side = Math.round(w * .28), mid = w - side * 2
  const box = (g, x, y, w, h, r, fill) => { g.fillStyle = fill; g.beginPath(); g.roundRect(x, y, w, h, r * k); g.fill() }
  for (const x of [0, w - side]) { const f = a.createLinearGradient(x, 0, x + side, h); f.addColorStop(0, '#24568c'); f.addColorStop(1, '#8c5a8f'); a.fillStyle = f; a.fillRect(x, 0, side, h); box(a, x + side * .14, h * .16, side * .6, h * .56, 4, '#e9ecf4'); for (let i = 0; i < 5; i++) box(a, x + side * .2, h * (.25 + i * .085), side * (.2 + i * 7 % 5 * .06), h * .028, 1, '#5b6478') }
  a.fillStyle = '#1a1a1e'; a.fillRect(side, 0, mid, h); ['#5865f2', '#faa61a', '#3ba55d', '#ec4899', '#00a8fc'].forEach((f, i) => { const y = h * (.1 + i * .17); box(a, side + mid * .06, y, h * .1, h * .1, 9, f); box(a, side + mid * .06 + h * .15, y + h * .005, mid * .14, h * .03, 1, '#fff'); box(a, side + mid * .06 + h * .15, y + h * .06, mid * (.34 + i * 3 % 4 * .1), h * .03, 1, '#8e9099') })
  b.fillStyle = '#0e0819'; b.fillRect(0, 0, w, h); b.fillStyle = '#b48cff30'; for (let x = 5; x < w / k; x += 11) for (let y = 5; y < h / k; y += 11) b.fillRect(x * k, y * k, k, k)
  const hues = ['#8a3b67', '#6a3fc0', '#c8664f', '#4a3aa8', '#93408f', '#3f5bc4']; for (let n = 0; n < 5; n++) { const x = w * (.02 + n * .195), wide = w * .18; box(b, x, h * .1, wide, h * .8, 6, '#1d1233'); if (n % 2) { for (let i = 0; i < 5; i++) box(b, x + wide * .08, h * (.19 + i * .12), wide * (.4 + (i * 5 + n) % 4 * .14), h * .045, 2, '#a78bfa90'); box(b, x + wide * .08, h * .76, wide * .84, h * .09, 5, '#7c4ddb') } else for (let i = 0; i < 6; i++) box(b, x + wide * (.06 + i % 3 * .3), h * (.17 + (i > 2) * .36), wide * .27, h * .32, 3, hues[(i + n) % 6]) }
  const g = genesis(canvas(1, 1), { level: 4 }); if (!g) return
  await g.ready(); if (leaving) return
  const at = (x, w) => ({ x, y: 0, width: w, height: h })
  g.place({ view: { x: 0, y: 0, width: w, height: h }, window: at(side, mid), screens: [at(side, mid), at(0, side), at(w - side, side)], k: fine }); g.picture('old', [{ at: [0, 0, 1, 1], source: before }], w, h); g.picture('now', [{ at: [0, 0, 1, 1], source: after }], w, h)
  if (globalThis.best !== undefined) g.level = globalThis.best; else if (!g.tune()) return g.gone()
  big = { g, before, after }; tiles.genesis.ready = true
}
function show(kind, t) {
  if (kind === 'genesis') { const c = tiles.genesis.querySelector('canvas'), x = c.getContext('2d'); x.drawImage(t < 9 ? big.before : big.after, 0, 0); big.g.draw(t); x.drawImage(big.g.gl.canvas, 0, 0, c.width, c.height); return }
  const g = tiles[kind].querySelector('canvas').getContext('2d')
  paint.use(kind); paint.place(place(), k * fine); paint.clear(); paint.draw(t)
  g.drawImage(page.behind, 0, 0); g.drawImage(paint.canvas, 0, 0, W, H)
}
/** Gets a drawing ready. Graphics cards need a moment for each. */
let filled = false
async function prepare(kind) {
  if (tiles[kind].ready || !paint) return
  if (kind === 'genesis') return prepareBig()
  await paint.ready(kind); if (leaving) return
  paint.use(kind); if (!filled) { filled = true; paint.set({ ...place(), picture: page.picture, width: W, height: H }, k * fine, W / k, H / k) }
  tiles[kind].ready = true
}
let running = 0, slow = 0
function run() {
  running = 0
  if (!on || still || leaving || !tiles[on].ready) return
  const began = performance.now(), at = (began - since) % (OPEN + STAY + CLOSE + REST)
  // The big one is so long that it plays faster here.
  if (on === 'genesis') { const { dark, end } = TIMES; show(on, Math.min((began - since) / 1000 * 1.6 % (dark + end + 2) - dark, end)); big.g.wait(); const took = performance.now() - began; slow = took > 24 ? slow + 1 : 0; if (slow > 5 && big.g.level < 4) { big.g.level++; slow = 0 } running = slow > 5 ? setTimeout(run, took) : requestAnimationFrame(run); return }
  show(on, at < OPEN ? at / OPEN : at < OPEN + STAY ? 1 : Math.max(0, 1 - (at - OPEN - STAY) / CLOSE))
  // Without a graphics card it takes long. It gets coarser then, and leaves the rest of the program as much time as it takes itself.
  const took = paint.wait() - began; slow = took > 24 ? slow + 1 : 0; if (slow > 5 && fine > 1) { fine = 1; paint.set(place(), k, W / k, H / k) }
  if (slow > 5) running = setTimeout(run, took); else running = requestAnimationFrame(run)
}
function look(kind) {
  if (on === kind) return
  if (on && tiles[on].ready) show(on, STILL[on])
  on = kind; if (kind && !still) void prepare(kind).then(() => { if (on === kind) { since = performance.now(); if (!running) run() } }).catch(e => console.error(e))
}
function pick(kind) {
  if (leaving) return
  leaving = true; mark(kind); program.chosen(kind)
  setTimeout(() => main.classList.add('gone'), 130); setTimeout(() => program.chosen(''), 330)
}
function mark(kind) { chosen = kind; for (const [k, b] of Object.entries(tiles)) { b.ariaChecked = String(k === kind); b.tabIndex = k === kind ? 0 : -1 } }

for (const [kind, { name, about }] of Object.entries(ALL)) {
  const b = tiles[kind] = document.createElement('button'), title = document.createElement('b'), more = document.createElement('small')
  b.setAttribute('role', 'radio'); b.dataset.kind = kind; title.textContent = name; more.textContent = about
  b.append(canvas(1, 1), title, more); box.append(b)
  b.addEventListener('click', () => pick(kind)); b.addEventListener('pointerenter', () => look(kind)); b.addEventListener('focus', () => look(kind))
}
addEventListener('keydown', e => {
  if (e.key === 'Escape') return program.chosen('')
  const all = Object.values(tiles), last = all.length - 1, i = Math.max(0, all.indexOf(document.activeElement)), to = { ArrowRight: i + 1, ArrowLeft: i - 1, ArrowDown: i === last ? 0 : Math.min(i + 3, last), ArrowUp: i === last ? last - 2 : i < 3 ? last : i - 3 }[e.key]
  if (to !== undefined) { e.preventDefault(); all[(to + all.length) % all.length].focus() }
})
addEventListener('contextmenu', e => e.preventDefault())

program.onChoose(async o => {
  mark(ALL[o.effect] ? o.effect : 'rift'); still = o.still; document.querySelector('p').hidden = !still
  const first = tiles.rift.querySelector('canvas'); k = devicePixelRatio; W = Math.round(tiles.rift.clientWidth * k); H = Math.round(first.clientHeight * k)
  // Lines this thin would break up into dots, so they're drawn larger than they're shown.
  fine = k < 2 ? 2 : 1; const sheet = canvas(W * fine, H * fine); paint = still ? null : painter(sheet); page = scenes()
  for (const b of Object.values(tiles)) { const c = b.querySelector('canvas'); c.width = b === tiles.genesis ? Math.round(c.clientWidth * k) : W; c.height = b === tiles.genesis ? Math.round(c.clientHeight * k) : H }
  if (paint) paint.canvas = sheet
  if (!on) tiles[chosen].focus({ focusVisible: false })
})
