/** The line between Discord and the block beside it, and what's there until the block is. */
const line = document.querySelector('div'), { classList } = document.body
let held = false
line.addEventListener('pointerdown', e => { if (e.button === 0) { held = true; classList.add('held'); line.setPointerCapture(e.pointerId) } })
line.addEventListener('pointermove', () => { if (held) program.pane(false) })
for (const up of ['pointerup', 'pointercancel']) line.addEventListener(up, () => { if (held) { held = false; classList.remove('held'); program.pane(true) } })
line.addEventListener('dblclick', () => program.pane('reset'))
addEventListener('contextmenu', e => e.preventDefault())
program.onPane(there => classList.toggle('there', there))
