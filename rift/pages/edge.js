let held = false
addEventListener('pointerdown', e => { if (e.button === 0) { held = true; document.body.setPointerCapture(e.pointerId); document.body.className = 'held' } })
addEventListener('pointermove', () => { if (held) program.edge(false) })
for (const over of ['pointerup', 'pointercancel']) addEventListener(over, () => { if (held) { held = false; document.body.className = ''; program.edge(true) } })
addEventListener('dblclick', () => program.edge('reset'))
