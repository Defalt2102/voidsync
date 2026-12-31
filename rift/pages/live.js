/* How loud the PC and the second device are in the stream that's running, and whether they're heard at all. Hearing nothing of it here, people have to see it. */
let now = {}
const parts = Object.fromEntries([...document.querySelectorAll('[data-of]')].map(e => [e.dataset.of, { e, b: e.querySelector('button'), r: e.querySelector('input') }]))
function draw() {
  for (const [of, { e, b, r }] of Object.entries(parts)) {
    const it = now[of]
    if (e.hidden = !it) continue
    const off = it.off || !it.v, name = of === 'sound' ? 'This PC’s sound' : it.name
    e.classList.toggle('off', off); b.ariaPressed = String(off)
    b.ariaLabel = `${off ? 'Turn on' : 'Mute'} ${name} in your stream`; b.title = `${name}: ${off ? 'nobody hears it' : `${it.v} %`}`
    r.value = it.v; r.style.setProperty('--at', `${it.v}%`); r.ariaLabel = `Volume of ${name} in your stream`; r.title = b.title
  }
}
/** `done`: remembered for the next stream. */
function set(of, to, done = true) { now[of] = { ...now[of], ...to }; draw(); program.live(of, now[of].v, now[of].off, done) }
for (const [of, { e, b, r }] of Object.entries(parts)) {
  b.addEventListener('click', () => { const it = now[of], off = it.off || !it.v; set(of, off ? { off: false, v: it.v || 100 } : { off: true }) })
  // Turning it up means to hear it.
  r.addEventListener('input', () => set(of, { v: +r.value, off: false }, false)); r.addEventListener('change', () => set(of, {}))
  e.addEventListener('wheel', d => { d.preventDefault(); set(of, { v: Math.min(100, Math.max(0, now[of].v + (d.deltaY < 0 ? 5 : -5))), off: false }) }, { passive: false })
}
program.onLive(({ parts: p, small, light }) => { now = p; document.documentElement.classList.toggle('small', small); document.documentElement.classList.toggle('light', light); draw() })
