const button = document.querySelector('button'), count = document.querySelector('b')
let from = null, moved = false
button.addEventListener('pointerdown', e => { if (e.button === 0) { from = [e.screenX, e.screenY]; moved = false; button.setPointerCapture(e.pointerId) } })
button.addEventListener('pointermove', e => {
  if (!from) return
  if (!moved && Math.hypot(e.screenX - from[0], e.screenY - from[1]) < 6) return
  moved = true; program.drag()
})
for (const end of ['pointerup', 'pointercancel']) button.addEventListener(end, () => { if (from && moved) program.drop(); from = null })
button.addEventListener('click', () => { if (!moved) program.toggle(); moved = false })
program.onState(({ open, unread }) => {
  button.ariaExpanded = String(open)
  button.ariaLabel = unread ? `VoidSync, ${unread} unread` : 'VoidSync'
  count.hidden = !unread; count.textContent = unread > 99 ? '99+' : unread
})
