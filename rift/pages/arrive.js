/** The button arrives, in a second: a tiny black hole turns where it will be, and the planet comes out of it. Its disk lies the way the planet's ring does, so one becomes the other. Nothing is drawn outside the button. */
const LONG = 1050, TILT = -14 * Math.PI / 180
const ease = x => 1 - (1 - x) ** 3, part = (t, from, to) => Math.min(1, Math.max(0, (t - from) / (to - from)))
/** The disk from where it comes towards us to where it goes: ember, pink, violet. */
const FIRE = [[255, 196, 130], [255, 150, 110], [212, 102, 201], [150, 96, 250]]
const fire = x => { const i = Math.min(FIRE.length - 2, Math.floor(x * (FIRE.length - 1))), f = x * (FIRE.length - 1) - i; return FIRE[i].map((c, n) => Math.round(c + (FIRE[i + 1][n] - c) * f)) }

/** One moment of it, `t` from 0 to 1, in a square of `s`. */
export function hole(g, s, t) {
  const grown = ease(part(t, 0, .36)), out = part(t, .7, .86), calm = part(t, .5, .74), near = calm * calm * (3 - 2 * calm), c = s / 2, a = (1 - out) * part(t, 0, .1)
  // At the end the disk is as large as the planet's ring, and nearly as white.
  const R = s * .19 * grown, W = s * (.43 + (.3375 - .43) * near) * grown, H = s * (.116 + (.09 - .116) * near) * grown
  if (!a || !grown) return
  g.save(); g.translate(c, c); g.globalAlpha = a
  const glow = g.createRadialGradient(0, 0, R * .9, 0, 0, s * .5 * grown); glow.addColorStop(0, '#8b4dffb0'); glow.addColorStop(.45, '#6d28d940'); glow.addColorStop(1, '#6d28d900')
  g.fillStyle = glow; g.fillRect(-c, -c, s, s)
  g.rotate(TILT)
  const turn = t * 9, disk = front => {
    // Bright places wander along it: to the right in front, and back behind.
    const light = g.createLinearGradient(-W, 0, W, 0)
    for (let i = 0; i <= 12; i++) { const x = i / 12, hot = .7 + .3 * Math.sin(x * 7 + (front ? -turn : turn)), rgb = fire(x).map(n => Math.round(n + (255 - n) * near)); light.addColorStop(x, `rgb(${rgb.join(' ')} / ${hot * (1 - x * .35 * (1 - near))})`) }
    g.strokeStyle = light; g.lineWidth = s * (front ? .064 : .05) * grown
    g.beginPath(); g.ellipse(0, 0, W, H, 0, front ? 0 : Math.PI, front ? Math.PI : Math.PI * 2); g.stroke()
  }
  disk(false)
  g.fillStyle = '#05030a'; g.beginPath(); g.arc(0, 0, R, 0, 7); g.fill()
  g.strokeStyle = '#d9c8ff'; g.lineWidth = s * .03 * grown; g.beginPath(); g.arc(0, 0, R, 0, 7); g.stroke()
  disk(true)
  g.restore()
}
/** Plays it over `button`, then calls `over`. Returns what ends it early. */
export function arrive(button, over) {
  const canvas = button.querySelector('canvas'), face = button.querySelector('.face'), g = canvas.getContext('2d'), s = button.clientWidth
  canvas.width = canvas.height = Math.round(s * devicePixelRatio); canvas.hidden = false
  let frame = 0, start = 0
  const end = () => { cancelAnimationFrame(frame); canvas.hidden = true; face.style.clipPath = face.style.scale = face.style.opacity = '' }
  const step = now => {
    start ||= now
    // Tests stop it on the way.
    const t = globalThis.hold ?? Math.min(1, (now - start) / LONG)
    if (t >= 1) { end(); return over() }
    g.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0); g.clearRect(0, 0, s, s); hole(g, s, t)
    // The button grows out of the dark core, and settles.
    const open = part(t, .56, .86), x = part(t, .56, 1)
    face.style.clipPath = `circle(${(.17 + .56 * ease(open)) * (open > 0) * 100}% at 50% 50%)`; face.style.scale = String(1 - .1 * (1 - x) ** 2 * Math.cos(x * 7))
    face.style.opacity = String(part(t, .56, .68))
    frame = requestAnimationFrame(step)
  }
  frame = requestAnimationFrame(step)
  return end
}
