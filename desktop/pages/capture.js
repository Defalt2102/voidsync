import { write } from '../built/scene.js'
const p = new URLSearchParams(location.search), hue = Number(p.get('hue'))
if (Number.isFinite(hue) && p.get('hue')) document.documentElement.style.setProperty('--hue', hue)
write({
  calm: p.get('calm') === 'yes' || matchMedia('(prefers-reduced-motion: reduce)').matches,
  send: async text => { const error = await program.note(text); if (error) throw new Error(error) },
  closed: () => program.done(),
})
