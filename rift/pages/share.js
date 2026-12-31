const $ = id => document.getElementById(id), tabs = [...document.querySelectorAll('[role=tab]')], shown = new Map()
const NONE = { window: 'No other window is open. Minimised ones don’t show up here.', screen: 'No screen found.', cam: 'No webcam found.' }
let about = null, all = [], cams = [], sounds = [], kind = 'window', chosen = null, face = null
const visible = () => (kind === 'cam' ? cams : all.filter(s => s.kind === kind)), is = (el, on) => { el.ariaChecked = String(on) }, on = el => !el.hidden && el.ariaChecked === 'true'

function show() {
  const now = visible()
  if (chosen && !now.some(s => s.id === chosen)) chosen = null
  for (const t of tabs) t.ariaSelected = String(t.dataset.kind === kind)
  $('none').textContent = NONE[kind]; $('none').hidden = !!now.length; $('list').hidden = !now.length
  for (const [id, el] of shown) if (!now.some(s => s.id === id)) { el.remove(); shown.delete(id) }
  // The pictures change every few seconds, the tiles stay, so nothing slips away under the mouse.
  for (const s of now) {
    if (!shown.has(s.id)) { shown.set(s.id, tile(s.id)); $('list').append(shown.get(s.id)) }
    const el = shown.get(s.id), b = el.querySelector('button'), icon = el.querySelector('span img'), pic = el.querySelector('.shot img')
    pic.hidden = !s.picture; if (s.picture) pic.src = s.picture; el.querySelector('b').textContent = b.title = s.name; b.ariaPressed = String(s.id === chosen)
    icon.hidden = !s.icon; if (s.icon) icon.src = s.icon
  }
  ready()
}
const ready = () => { $('device').hidden = !on($('with')); $('go').disabled = !chosen || (on($('with')) && !$('device').value) }
function tile(id) {
  const li = document.createElement('li'), b = document.createElement('button'), line = document.createElement('span'), shot = Object.assign(document.createElement('div'), { className: 'shot' })
  shot.append(Object.assign(new Image(), { alt: '' })); line.append(Object.assign(new Image(), { alt: '' }), document.createElement('b')); b.append(shot, line); li.append(b)
  const take = () => { chosen = id; show(); void look(kind === 'cam' ? id : null, shot) }
  b.addEventListener('click', take)
  b.addEventListener('dblclick', () => { take(); share() })
  return li
}
/** A webcam only turns on once it's chosen. */
async function look(id, shot) {
  if (face?.id === id) return
  for (const t of face?.stream?.getTracks() ?? []) t.stop()
  face?.el?.remove()
  const mine = face = id ? { id } : null
  if (!mine) return
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: id }, width: { ideal: 640 }, frameRate: { ideal: 30 } } })
    if (face !== mine) { for (const t of s.getTracks()) t.stop(); return }
    mine.stream = s; mine.el = Object.assign(document.createElement('video'), { muted: true, autoplay: true, srcObject: s }); shot.append(mine.el)
  } catch { shot.dataset.why = 'In use by another program' }
}
const end = what => { void look(null); program.done(what) }
function share() {
  if ($('go').disabled) return
  const cam = kind === 'cam' ? cams.find(c => c.id === chosen)?.name : ''
  end({ id: cam ? '' : chosen, cam, sound: on($('pc')), with: on($('with')), device: $('device').selectedOptions[0]?.dataset.name ?? '' })
}
/** What's remembered are names, as numbers change with every start. */
async function devices() {
  const found = await navigator.mediaDevices.enumerateDevices(), of = k => found.filter(d => d.kind === k && d.label && !['default', 'communications'].includes(d.deviceId)).map(d => ({ id: d.deviceId, name: d.label, kind: 'cam' })), clean = n => n.replace(/ \([\da-f]{4}:[\da-f]{4}\)$/, '')
  cams = of('videoinput').map(c => ({ ...c, name: c.name })); sounds = of('audioinput')
  const box = $('device'), was = box.selectedOptions[0]?.dataset.name || about.last?.device
  box.replaceChildren(...[{ id: '', name: sounds.length ? 'Choose a device' : 'No sound device found' }, ...sounds].map(d => { const o = new Option(clean(d.name), d.id); if (d.id) o.dataset.name = d.name; return o }))
  box.value = sounds.find(d => d.name === was)?.id ?? ''
}
async function refresh() { all = await program.list(); show() }

for (const t of tabs) t.addEventListener('click', () => { kind = t.dataset.kind; chosen = null; void look(null); show() })
for (const id of ['pc', 'with']) $(id).addEventListener('click', () => { is($(id), !on($(id))); ready() })
$('device').addEventListener('change', ready)
$('go').addEventListener('click', share)
for (const id of ['cancel', 'x']) $(id).addEventListener('click', () => end(null))
addEventListener('pointerdown', e => { if (e.target === document.body || e.target === document.documentElement) end(null) })
addEventListener('keydown', e => { if (e.key === 'Escape') end(null); if (e.key === 'Enter' && e.target === document.body) share() })

void (async () => {
  about = await program.about()
  const root = document.documentElement
  root.dataset.look = about.look; if (about.light) root.dataset.light = ''; if (about.card) root.dataset.card = ''
  if (/^rgb\([\d, ]+\)$|^#[\da-f]{6}$/i.test(about.tone ?? '')) root.style.setProperty('--tone', about.tone)
  if (/^[\d.]{1,8}$/.test(about.hue ?? '')) root.style.setProperty('--hue', about.hue)
  if (about.look === 'discord') $('go').textContent = 'Go live'
  tabs.find(t => t.dataset.kind === 'cam').hidden = !about.cams
  $('pc').hidden = !about.heard; $('with').hidden = !about.devices
  is($('pc'), about.last?.sound !== false); is($('with'), about.last?.with === true)
  if (about.devices || about.cams) { await devices(); navigator.mediaDevices.addEventListener('devicechange', () => void devices().then(show)) }
  all = await program.list()
  if (!visible().length) kind = 'screen'
  show(); document.body.hidden = false
  setInterval(() => { if (!document.hidden) void refresh() }, 3000)
})()
