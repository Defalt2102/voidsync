const button = document.querySelector('button'), count = document.querySelector('b'), { style, classList } = document.body
button.addEventListener('click', () => program.toggle())
program.onButton(({ open, unread, size, around, icon, list }) => {
  button.ariaPressed = String(open)
  button.ariaLabel = unread ? `VoidSync, ${unread} unread` : 'VoidSync'
  count.hidden = !unread; count.textContent = unread > 99 ? '99+' : unread
  classList.toggle('unread', !!unread)
  classList.toggle('beside', !!list)
  for (const [k, v] of Object.entries({ size: `${size}px`, around, icon, list })) if (v) style.setProperty(`--${k}`, v); else style.removeProperty(`--${k}`)
})
