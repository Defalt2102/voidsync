const $ = id => document.getElementById(id), shown = new Map()
function show({ on, list }) {
  $('ask').hidden = on; $('foot').hidden = !on; $('none').hidden = !on || !!list.length; $('clear').hidden = !list.length; $('list').hidden = !on
  const ids = new Set(list.map(c => c.id))
  for (const [id, el] of shown) if (!ids.has(id)) { el.remove(); shown.delete(id) }
  list.forEach((c, i) => {
    let el = shown.get(c.id)
    if (!el) shown.set(c.id, el = card(c))
    if ($('list').children[i] !== el) $('list').insertBefore(el, $('list').children[i] ?? null)
  })
}
function card(c) {
  const el = document.createElement('li'), x = Object.assign(document.createElement('button'), { textContent: '✕', ariaLabel: 'Take it off the shelf' })
  el.draggable = true; el.tabIndex = 0
  if (c.kind === 'text') el.append(Object.assign(document.createElement('p'), { textContent: c.text }))
  else { el.className = 'pic'; el.append(Object.assign(new Image(), { src: c.thumb, alt: `Picture, ${c.w} × ${c.h}` })) }
  el.append(x)
  const copy = async () => { await program.clip('copy', c.id); el.classList.add('done'); setTimeout(() => el.classList.remove('done'), 700) }
  x.addEventListener('click', e => { e.stopPropagation(); void program.clip('drop', c.id) })
  el.addEventListener('click', copy)
  el.addEventListener('keydown', e => { if (e.target !== el) return; if (e.key === 'Enter') void copy(); if (e.key === 'Delete') void program.clip('drop', c.id) })
  el.addEventListener('dragstart', e => {
    // A picture leaves as a file, which only the program can hand over.
    if (c.kind === 'image') { e.preventDefault(); return program.dragClip(c.id) }
    e.dataTransfer.setData('text/plain', program.wholeClip(c.id)); e.dataTransfer.effectAllowed = 'copy'
  })
  return el
}
program.onClips(show)
void program.clip('get').then(show)
$('on').addEventListener('click', () => program.clip('on'))
$('off').addEventListener('click', () => program.clip('off'))
$('clear').addEventListener('click', () => program.clip('clear'))
$('close').addEventListener('click', () => window.close())
addEventListener('keydown', e => { if (e.key === 'Escape') window.close() })
