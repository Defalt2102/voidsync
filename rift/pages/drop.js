const MINE = ['application/x-voidsync-art', 'application/x-voidsync-picture'], says = document.querySelector('div'), text = says.textContent
const fits = e => MINE.some(t => e.dataTransfer.types.includes(t))
addEventListener('dragover', e => { if (fits(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; document.body.className = 'over' } })
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.className = '' })
addEventListener('drop', e => {
  e.preventDefault(); document.body.className = ''
  const raw = MINE.map(t => e.dataTransfer.getData(t)).find(Boolean)
  if (raw) program.drop({ raw, x: e.clientX, y: e.clientY })
})
program.onDrop(s => { says.textContent = s || text })
