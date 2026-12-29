/** Small pictures of the ways to open. They come with the program (scripts/stills.mjs makes them from the drawings), so they're there at once: only the one people look at is prepared, and moves. */
import { EFFECTS, painter } from './effects.js'

const main = document.querySelector('main'), box = document.querySelector('div'), tiles = {}, STILL = { rift: .56, hole: .56, nova: .575, stars: .58, dawn: .47, meteor: .56 }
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
function show(kind, t) {
  const g = tiles[kind].querySelector('canvas').getContext('2d')
  paint.use(kind); paint.place(place(), k * fine); paint.clear(); paint.draw(t)
  g.drawImage(page.behind, 0, 0); g.drawImage(paint.canvas, 0, 0, W, H)
}
/** Gets a drawing ready. Graphics cards need a moment for each. */
let filled = false
async function prepare(kind) {
  if (tiles[kind].ready || !paint) return
  await paint.ready(kind); if (leaving) return
  paint.use(kind); if (!filled) { filled = true; paint.set({ ...place(), picture: page.picture, width: W, height: H }, k * fine, W / k, H / k) }
  tiles[kind].ready = true
}
let running = 0, slow = 0
function run() {
  running = 0
  if (!on || still || leaving || !tiles[on].ready) return
  const began = performance.now(), at = (began - since) % (OPEN + STAY + CLOSE + REST)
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

for (const [kind, { name, about }] of Object.entries(EFFECTS)) {
  const b = tiles[kind] = document.createElement('button'), title = document.createElement('b'), more = document.createElement('small')
  b.setAttribute('role', 'radio'); b.dataset.kind = kind; title.textContent = name; more.textContent = about
  b.append(canvas(1, 1), title, more); box.append(b)
  b.addEventListener('click', () => pick(kind)); b.addEventListener('pointerenter', () => look(kind)); b.addEventListener('focus', () => look(kind))
}
addEventListener('keydown', e => {
  if (e.key === 'Escape') return program.chosen('')
  const all = Object.values(tiles), step = { ArrowRight: 1, ArrowDown: 3, ArrowLeft: -1, ArrowUp: -3 }[e.key]
  if (step) { e.preventDefault(); all[(Math.max(0, all.indexOf(document.activeElement)) + step + all.length) % all.length].focus() }
})
addEventListener('contextmenu', e => e.preventDefault())

program.onChoose(async o => {
  mark(EFFECTS[o.effect] ? o.effect : 'rift'); still = o.still; document.querySelector('p').hidden = !still
  const first = tiles[chosen].querySelector('canvas'); k = devicePixelRatio; W = Math.round(first.clientWidth * k); H = Math.round(first.clientHeight * k)
  // Lines this thin would break up into dots, so they're drawn larger than they're shown.
  fine = k < 2 ? 2 : 1; const sheet = canvas(W * fine, H * fine); paint = still ? null : painter(sheet); page = scenes()
  for (const b of Object.values(tiles)) { const c = b.querySelector('canvas'); c.width = W; c.height = H }
  if (paint) paint.canvas = sheet
  if (!on) tiles[chosen].focus({ focusVisible: false })
})
