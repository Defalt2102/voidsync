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
program.onButton(({ open, waiting, unread, size, around, icon, face, list }) => {
  button.ariaPressed = String(open)
  button.ariaLabel = unread ? `VoidSync, ${unread} unread` : 'VoidSync'
  count.hidden = !unread; count.textContent = unread > 99 ? '99+' : unread
  classList.toggle('unread', !!unread)
  classList.toggle('waiting', !!waiting)
  classList.toggle('beside', !!list)
  for (const [k, v] of Object.entries({ size: `${size}px`, around, icon, face, list })) if (v) style.setProperty(`--${k}`, v); else style.removeProperty(`--${k}`)
})
