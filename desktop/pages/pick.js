const $ = id => document.getElementById(id), kinds = ['window', 'screen'], shown = new Map()
let all = [], kind = 'window', chosen = null
const visible = () => all.filter(s => s.kind === kind)
function show() {
  const now = visible()
  if (chosen && !all.some(s => s.id === chosen)) chosen = null
  for (const k of kinds) $(k).ariaSelected = String(k === kind)
  $('none').hidden = !!now.length || kind !== 'window'; $('list').hidden = !now.length; $('go').disabled = !chosen
  for (const [id, el] of shown) if (!now.some(s => s.id === id)) { el.remove(); shown.delete(id) }
  // The pictures change every few seconds, the tiles stay, so nothing slips away under the mouse.
  for (const s of now) {
    if (!shown.has(s.id)) { shown.set(s.id, tile(s.id)); $('list').append(shown.get(s.id)) }
    const el = shown.get(s.id), b = el.querySelector('button'), icon = el.querySelector('span img')
    el.querySelector('.shot').src = s.picture; el.querySelector('b').textContent = b.title = s.name; b.ariaPressed = String(s.id === chosen)
    icon.hidden = !s.icon; if (s.icon) icon.src = s.icon
  }
}
function tile(id) {
  const li = document.createElement('li'), b = document.createElement('button'), line = document.createElement('span'), pic = Object.assign(new Image(), { className: 'shot', alt: '' })
  line.append(Object.assign(new Image(), { alt: '' }), document.createElement('b')); b.append(pic, line); li.append(b)
  b.addEventListener('click', () => { chosen = id; show() })
  b.addEventListener('dblclick', () => { chosen = id; share() })
  return li
}
const share = () => { if (chosen) program.pick({ id: chosen, sound: !$('sound').hidden && $('sound').querySelector('input').checked }) }
let first = true
async function look() {
  const s = await program.sources()
  if (!s) return
  all = s.list; $('sound').hidden = !s.sound
  if (first && !visible().length) kind = 'screen'
  first = false
  show()
}
for (const k of kinds) $(k).addEventListener('click', () => { kind = k; chosen = null; show() })
$('go').addEventListener('click', share)
$('cancel').addEventListener('click', () => window.close())
addEventListener('keydown', e => { if (e.key === 'Escape') window.close(); if (e.key === 'Enter' && e.target === document.body) share() })
void look()
setInterval(() => { if (!document.hidden) void look() }, 3000)
