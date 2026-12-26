const $ = id => document.getElementById(id)
function show(s) {
  $('home').textContent = s.home || 'None yet'
  for (const k of ['start', 'tray', 'toasts', 'slim', 'update', 'explorer', 'shelf-on']) $(k).checked = s[k === 'shelf-on' ? 'shelf' : k]
  const u = s.updates, v = u.version
  $('updates').textContent = !s.update ? 'New versions have to be installed by hand' : u.phase === 'loading' ? `Loading ${v}` : u.phase === 'ready' ? `${v} is ready. It’s installed the next time you close or start VoidSync` : u.phase === 'stuck' ? `${v} couldn’t be installed. Do it by hand, from your profile in VoidSync` : 'At the start and while it’s closed, never while you use it'
  $('kept').textContent = s.kept ? `Last time it stayed loaded, because ${s.kept}.` : ''
  $('start').disabled = !s.packaged
  for (const k of ['show', 'mini', 'mute', 'shelf']) {
    $(k).value = s.keys[k].replace('CommandOrControl', 'Ctrl') || 'Off'
    $(k).classList.toggle('taken', !!s.taken[k])
    const says = document.querySelector(`[data-for=${k}]`)
    says.textContent = s.taken[k] ? 'Another program uses these keys' : ''; says.className = s.taken[k] ? 'bad' : ''
  }
  $('note').textContent = !s.notes.keys.length ? 'Add the Note Delivery block to your board first' : s.taken.note ? `Another program uses ${s.taken.note}. Pick others in the block’s header` : `${s.notes.keys.join(' or ')}, chosen in the header of the Note Delivery block`
  $('version').textContent = `VoidSync for Windows ${s.version}, with companion ${s.companion}`
}
const set = what => program.set(what).then(show)
void program.get().then(show)
for (const k of ['start', 'tray', 'toasts', 'slim', 'update', 'explorer']) $(k).addEventListener('change', e => set({ [k]: e.target.checked }))

$('shelf-on').addEventListener('change', e => set({ shelf: e.target.checked }))

/** What Electron calls a key, or null for those that can't stand at the end. */
function named(e) {
  if (/^Key[A-Z]$/.test(e.code)) return e.key.length === 1 && /[a-z]/i.test(e.key) ? e.key.toUpperCase() : e.code.slice(3)
  if (/^Digit\d$/.test(e.code)) return e.code.slice(5)
  if (/^F\d{1,2}$/.test(e.code)) return e.code
  if (/^Numpad\d$/.test(e.code)) return `num${e.code.slice(6)}`
  return { Space: 'Space', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown', Insert: 'Insert', Delete: 'Delete' }[e.code] ?? null
}
for (const k of ['show', 'mini', 'mute', 'shelf']) {
  const i = $(k)
  let before = ''
  i.addEventListener('focus', () => { before = i.value; i.value = 'Press keys' })
  i.addEventListener('blur', () => { if (i.value === 'Press keys') i.value = before })
  i.addEventListener('keydown', e => {
    if (e.key === 'Tab') return
    e.preventDefault()
    if (e.key === 'Escape') return i.blur()
    if (e.key === 'Backspace') { i.value = 'Off'; void set({ keys: { [k]: '' } }); return i.blur() }
    const key = named(e), mods = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Super'].filter(Boolean)
    // Without Ctrl or Alt, it would take a letter away from every other program.
    if (!key || (!/^F\d/.test(key) && !e.ctrlKey && !e.altKey && !e.metaKey)) return
    i.value = [...mods, key].join('+')
    void set({ keys: { [k]: i.value } })
    i.blur()
  })
}
$('change').addEventListener('click', () => program.setup())
$('forget').addEventListener('click', async () => { $('forget').disabled = true; await program.forget(); $('forgot').textContent = 'Signed out everywhere on this PC.' })
