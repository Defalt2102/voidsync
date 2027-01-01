/** Chooses the blocks in the dock. Each click counts at once. */
import { BLOCKS } from './icons.js'

const $ = s => document.querySelector(s), list = $('ul'), search = $('input'), PLAIN = '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M4 9h16"/>'
let all = [], ids = [], most = 5
const mark = () => {
  const full = ids.length >= most
  $('#hint').textContent = full ? `That’s all ${most}. Take one out to add another.` : `Up to ${most}. A click on one in the dock pins it beside Discord.`
  for (const b of list.querySelectorAll('button')) { const n = ids.indexOf(b.dataset.id); b.ariaPressed = String(n >= 0); b.ariaDisabled = String(full && n < 0); b.querySelector('u').textContent = n < 0 ? '' : n + 1 }
}
function pick(id) {
  if (ids.includes(id)) ids = ids.filter(x => x !== id); else if (ids.length < most) ids = [...ids, id]; else return
  mark(); program.dockSet(ids)
}
function draw() {
  const q = search.value.trim().toLowerCase(), some = all.filter(b => `${b.title} ${BLOCKS[b.type]?.name ?? ''} ${b.board}`.toLowerCase().includes(q))
  list.replaceChildren(...some.map(({ id, type, title, board }) => {
    const li = document.createElement('li'), b = document.createElement('button'), icon = document.createElement('i'), text = document.createElement('span'), name = document.createElement('b'), more = document.createElement('small'), kind = BLOCKS[type]?.name
    b.type = 'button'; b.dataset.id = id; icon.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${BLOCKS[type]?.icon ?? PLAIN}</svg>`
    name.textContent = title; more.textContent = [kind !== title && kind, board].filter(Boolean).join(' · ')
    text.append(name, ...(more.textContent ? [more] : [])); b.append(icon, text, document.createElement('u')); b.addEventListener('click', () => pick(id)); li.append(b)
    return li
  }))
  $('#none').hidden = some.length > 0
  mark()
}
search.addEventListener('input', draw)
addEventListener('keydown', e => {
  if (e.key === 'Escape') return program.chosen('')
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
  const b = [...list.querySelectorAll('button')], i = b.indexOf(document.activeElement)
  e.preventDefault(); b[Math.min(b.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus()
})
addEventListener('contextmenu', e => e.preventDefault())
program.onDock(o => {
  ({ all, ids, most } = o)
  search.hidden = all.length <= 10
  draw()
  if (!search.hidden) search.focus(); else list.querySelector('button')?.focus({ focusVisible: false })
})
