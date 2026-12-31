/** The dots of the canvas around a black hole that bends them, for the popups of an update. Draws only while something moves, like dots.ts. */
import { knob } from './knobs.ts'
import { calm } from './calm.ts'

export interface Well {
  /** A wave runs through the dots, from the hole outwards. */ wave: () => void
  /** How hard it pulls, 1 being normal. */ pull: (n: number) => void
  /** Every dot falls in, within this time. */ swallow: (ms: number) => void
  stop: () => void
}
const STEP = 24, WAVE = 1100, BURST = 1000
const clamp = (n: number) => Math.min(1, Math.max(0, n))

/** `out`: everything comes out of the hole first, as after a reload. Otherwise the dots lie flat until the hole opens. Both elements need the same positioned parent. */
export function startWell(el: HTMLCanvasElement, hole: HTMLElement, out: boolean): Well {
  const g = el.getContext('2d')!, still = calm(), born = performance.now()
  let w = 0, h = 0, cx = 0, cy = 0, R = 1, raf = 0, last = 0, color = '', accent = '', ember = ''
  // The pull is a spring, so it overshoots a little.
  let a = still || out ? 1 : 0, speed = 0, goal = a, waves: number[] = [], falls = 0, fallTime = 1
  const mouse = { x: 0, y: 0, pull: 0, target: 0 }

  function draw(now: number) {
    raf = 0
    const dt = Math.min(.032, (now - last) / 1000 || .016); last = now
    speed += ((goal - a) * 90 - speed * 11) * dt; a += speed * dt
    if (Math.abs(goal - a) < .002 && Math.abs(speed) < .01) { a = goal; speed = 0 }
    mouse.pull += (mouse.target - mouse.pull) * .14
    if (Math.abs(mouse.target - mouse.pull) < .01) mouse.pull = mouse.target
    waves = waves.filter(t => now - t < WAVE)
    const burst = out && !still ? clamp((now - born) / BURST) : 1, gone = falls ? clamp((now - falls) / fallTime) : 0, far = Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy)), lens = knob('lens')
    g.clearRect(0, 0, w, h); g.lineCap = 'butt'
    for (let gy = STEP / 2; gy < h + STEP * 2; gy += STEP) for (let gx = STEP / 2; gx < w + STEP * 2; gx += STEP) {
      const dx = gx - cx, dy = gy - cy, r0 = Math.hypot(dx, dy) || 1
      // Those near the hole go first, and come out last.
      const q = Math.max(clamp(gone * 1.5 - r0 / far * .5) ** 2, (1 - clamp(burst * 1.5 - (1 - r0 / far) * .5)) ** 3)
      let r = (r0 - a * 2.1 * R * R / (r0 + R * .7)) * (1 - q)
      if (r < R * .9) continue
      const near = Math.exp(-(r / R - 1) / 1.1) * Math.min(1.4, a), turn = Math.atan2(dy, dx) + near * 1.15 + q * 2.6
      let glow = near + q * .7
      for (const t of waves) { const age = (now - t) / WAVE, off = r - R - age * far * 1.1; if (Math.abs(off) < 60) { const k = Math.cos(off / 60 * 1.5708) * (1 - age); r += k * 13; glow += k } }
      let x = cx + Math.cos(turn) * r, y = cy + Math.sin(turn) * r
      if (mouse.pull) { const mx = x - mouse.x, my = y - mouse.y, d = Math.hypot(mx, my) || 1; if (d < lens) { const k = (1 - d / lens) ** 2 * mouse.pull; x += mx / d * k * 11; y += my / d * k * 11; glow += k } }
      glow = clamp(glow)
      const size = 1.15 * (1 + glow * .6), tail = Math.max(near * near * .62, q * .5)
      // Close to the hole a dot becomes a streak along its way, fading behind it.
      const mark = (paint: string, alpha: number) => {
        g.globalAlpha = alpha; g.fillStyle = g.strokeStyle = paint
        g.beginPath(); g.arc(x, y, size, 0, 6.2832); g.fill()
        if (tail < .02) return
        for (let i = 0; i < 4; i++) { g.globalAlpha = alpha * (1 - i / 4) * .6; g.lineWidth = size * (1.7 - i * .35); g.beginPath(); g.arc(cx, cy, r, turn - tail * i / 4, turn - tail * (i + 1) / 4, true); g.stroke() }
      }
      if (glow < 1) mark(color, 1 - glow * .6)
      if (glow > .04) mark(accent, glow)
      if (near > .45) mark(ember, clamp((near - .45) * 1.8))
    }
    g.globalAlpha = 1
    if (a !== goal || waves.length || burst < 1 || (falls && gone < 1) || mouse.pull !== mouse.target) wake()
  }
  const wake = () => { raf ||= requestAnimationFrame(draw) }
  const size = () => {
    const dpr = Math.min(2, devicePixelRatio), css = getComputedStyle(el), real = (name: string) => { el.style.color = `var(${name})`; return css.color }
    w = el.offsetWidth; h = el.offsetHeight; R = hole.offsetWidth / 2; cx = hole.offsetLeft + R; cy = hole.offsetTop + R
    el.width = w * dpr; el.height = h * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0)
    // As the browser works them out, since a canvas doesn't do sums.
    color = real('--dot'); accent = real('--accent'); ember = real('--ember')
    wake()
  }
  const box = el.parentElement!, seen = new ResizeObserver(size)
  const move = (e: PointerEvent) => { if (still || e.pointerType === 'touch') return; const b = el.getBoundingClientRect(); mouse.x = e.clientX - b.left; mouse.y = e.clientY - b.top; mouse.target = 1; wake() }
  const away = () => { mouse.target = 0; wake() }
  seen.observe(el); box.addEventListener('pointermove', move, { passive: true }); box.addEventListener('pointerleave', away)
  return {
    wave: () => { if (!still) { waves.push(performance.now()); wake() } },
    pull: n => { if (!still) { goal = n; wake() } },
    swallow: ms => { falls = performance.now(); fallTime = ms; wake() },
    stop: () => { cancelAnimationFrame(raf); raf = 1; seen.disconnect(); box.removeEventListener('pointermove', move); box.removeEventListener('pointerleave', away) },
  }
}
