const input = document.querySelector('input'), button = document.querySelector('button'), says = document.querySelector('[role=status]')
void program.get().then(s => { if (s.home) { input.value = s.home; input.select() } })
document.querySelector('form').addEventListener('submit', async e => {
  e.preventDefault()
  says.textContent = ''; button.disabled = true; button.textContent = 'Looking…'
  const r = await program.home(input.value).catch(() => ({ error: 'That didn’t work. Try again.' }))
  if (r.error) { says.textContent = r.error; button.disabled = false; button.textContent = 'Connect'; input.focus() } else button.textContent = 'Found it'
})
