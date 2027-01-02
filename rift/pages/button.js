import { BLOCKS } from './icons.js'
import { arrive } from './arrive.js'

const button = document.querySelector('button'), count = document.querySelector('b'), { style, classList } = document.body
// Left: above Discord. Right: on its right side.
button.addEventListener('click', () => { if (!held) program.toggle(false); held = false })
button.addEventListener('pointerdown', e => { if (e.button === 2) program.toggle(true); else if (e.button === 0) hold() })
/** Held for three seconds, a circle fills up around it and the choice of how VoidSync opens appears. Let go before, nothing happens. */
const HOLD = 3000, SHOWS = 300, ring = document.querySelector('circle:last-child')
let held = false, holding = 0
function hold() {
  const start = performance.now(); held = false; cancelAnimationFrame(holding)
  classList.remove('full')
  const step = () => {
    const past = performance.now() - start, x = Math.min(1, Math.max(0, (past - SHOWS) / (HOLD - SHOWS)))
    if (x && !held) { held = true; classList.add('holding') }
    ring.style.strokeDashoffset = 1 - x
    if (x < 1) return void (holding = requestAnimationFrame(step))
    holding = 0; classList.add('full'); program.choose(); setTimeout(() => classList.remove('holding', 'full'), 650)
  }
  holding = requestAnimationFrame(step)
}
function letGo() { if (!holding) return; cancelAnimationFrame(holding); holding = 0; classList.remove('holding') }
for (const what of ['pointerup', 'pointercancel', 'blur']) addEventListener(what, letGo)
button.addEventListener('pointerleave', letGo)
addEventListener('contextmenu', e => e.preventDefault())
// Not when the mouse only passes by.
let near = 0
button.addEventListener('pointerenter', () => { near = setTimeout(() => program.near(), 120) }); button.addEventListener('pointerleave', () => clearTimeout(near))
/* The dock. */
const nav = document.querySelector('nav'), svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`
/** For blocks that are newer than this program. */
const PLAIN = '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M4 9h16"/>'
let drawn = ''
function draw(dock) {
  nav.hidden = !dock
  const now = JSON.stringify(dock?.blocks ?? [])
  if (!dock || now === drawn) return
  drawn = now
  const tile = (name, icon, click) => { const b = document.createElement('button'); b.type = 'button'; b.title = b.ariaLabel = name; b.innerHTML = svg(icon); b.addEventListener('click', click); return b }
  nav.replaceChildren(...dock.blocks.map(({ id, type, title, on, plays }) => {
    const b = tile(title, BLOCKS[type]?.icon ?? PLAIN, () => program.dock(id))
    b.dataset.id = id; b.ariaPressed = String(on); b.classList.toggle('plays', plays)
    b.addEventListener('contextmenu', () => program.dockMenu(id))
    return b
  }), Object.assign(tile('Choose blocks for the dock', '<path d="M5 12h14M12 5v14"/>', () => program.dockChoose()), { className: 'more' }))
}

/** `come` is a new number each time the button arrives in Discord. While it's `veiled`, its place only looks like the list. */
let came = 0, stop = null
program.onButton(({ open, waiting, unread, size, room, around, icon, face, list, veiled, come, still, dock, cover }) => {
  button.ariaPressed = String(open)
  button.ariaLabel = unread ? `VoidSync, ${unread} unread` : 'VoidSync'
  count.hidden = !unread; count.textContent = unread > 99 ? '99+' : unread
  classList.toggle('unread', !!unread)
  classList.toggle('waiting', !!waiting)
  classList.toggle('beside', !!list)
  classList.toggle('light', !list && around?.match(/\d+/g)?.reduce((n, x) => n + Number(x), 0) > 380)
  for (const [k, v] of Object.entries({ size: `${size}px`, room: `${room}px`, around, icon, face, list, cover })) if (v) style.setProperty(`--${k}`, v); else style.removeProperty(`--${k}`)
  draw(dock)
  if (veiled) { stop?.(); stop = null; classList.add('coming') }
  else if (come !== came) {
    came = come; stop?.(); /* For tests: it's where it belongs. */ document.body.dataset.come = come
    const over = () => { stop = null; classList.remove('coming') }
    if (still || matchMedia('(prefers-reduced-motion: reduce)').matches) over(); else { classList.add('coming'); stop = arrive(button, over) }
  }
  if (veiled) requestAnimationFrame(() => requestAnimationFrame(() => program.veiled()))
})
