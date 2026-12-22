/** The dotted paper of the canvas. Dots yield to the pointer and ripple when blocks land. Draws only while something moves. */
import { camera, GRID, onCamera } from '../state/board.ts'

const LENS = 110, WAVE = 900
const ripples: { x: number; y: number; t: number; power: number }[] = []
let wake = () => {}
export const ripple = (x: number, y: number, power = 1) => { ripples.push({ x, y, t: performance.now(), power }); wake() }

export function startDots(el: HTMLCanvasElement) {
  const g = el.getContext('2d')!
  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  let w = 0, h = 0, raf = 0, color = '', accent = ''
  const mouse = { x: 0, y: 0, pull: 0, target: 0 }

  const draw = (now: number) => {
    raf = 0
    while (ripples.length && now - ripples[0].t > WAVE) ripples.shift()
    mouse.pull += (mouse.target - mouse.pull) * 0.14
    if (Math.abs(mouse.target - mouse.pull) < 0.01) mouse.pull = mouse.target
    g.clearRect(0, 0, w, h)
    // Zoomed far out, every second (or fourth) dot is enough.
    let step = GRID * camera.s
    while (step < 15) step *= 2
    const r = Math.min(1.7, Math.max(0.9, 1.15 * Math.sqrt(camera.s)))
    const x0 = ((camera.x % step) + step) % step - step, y0 = ((camera.y % step) + step) % step - step
    const lit: number[] = []
    g.fillStyle = color
    g.beginPath()
    for (let gy = y0; gy < h + step; gy += step) for (let gx = x0; gx < w + step; gx += step) {
      let x = gx, y = gy, glow = 0
      if (mouse.pull) {
        const dx = gx - mouse.x, dy = gy - mouse.y, d2 = dx * dx + dy * dy
        if (d2 < LENS * LENS) {
          const d = Math.sqrt(d2) || 1, k = (1 - d / LENS) ** 2 * mouse.pull
          x += (dx / d) * k * 11; y += (dy / d) * k * 11; glow = k
        }
      }
      for (const p of ripples) {
        const age = (now - p.t) / WAVE, dx = gx - p.x, dy = gy - p.y, d = Math.hypot(dx, dy) || 1, off = d - age * 640
        if (off > -80 && off < 80) {
          const k = Math.cos((off / 80) * 1.5708) * (1 - age) * p.power
          x += (dx / d) * k * 15; y += (dy / d) * k * 15; glow += k
        }
      }
      if (glow > 0.04) lit.push(x, y, Math.min(1, glow))
      else { g.moveTo(x + r, y); g.arc(x, y, r, 0, 6.2832) }
    }
    g.fill()
    for (let i = 0; i < lit.length; i += 3) {
      const size = r * (1 + lit[i + 2] * 0.9)
      g.beginPath(); g.arc(lit[i], lit[i + 1], size, 0, 6.2832)
      g.fillStyle = color; g.fill()
      g.globalAlpha = lit[i + 2]; g.fillStyle = accent; g.fill(); g.globalAlpha = 1
    }
    if (ripples.length || mouse.pull !== mouse.target) wake()
  }
  wake = () => { if (calm.matches) ripples.length = 0; raf ||= requestAnimationFrame(draw) }

  const resize = () => {
    const dpr = Math.min(2, devicePixelRatio)
    w = innerWidth; h = innerHeight
    el.width = w * dpr; el.height = h * dpr
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    wake()
  }
  const theme = () => {
    const css = getComputedStyle(document.documentElement)
    color = css.getPropertyValue('--dot').trim(); accent = css.getPropertyValue('--dot-lit').trim()
    wake()
  }
  const move = (e: PointerEvent) => {
    if (calm.matches || e.pointerType === 'touch') return
    mouse.x = e.clientX; mouse.y = e.clientY
    // Over blocks and bars there are no dots to bend.
    mouse.target = (e.target as Element).closest?.('.block:not(.dragging), .bar, .side, .dock') ? 0 : 1
    wake()
  }
  const away = () => { mouse.target = 0; wake() }
  const watch = new MutationObserver(theme)
  watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'style'] })
  addEventListener('resize', resize)
  addEventListener('pointermove', move, { passive: true })
  document.documentElement.addEventListener('pointerleave', away)
  resize(); theme()
  const off = onCamera(() => wake())
  return () => {
    off(); watch.disconnect(); cancelAnimationFrame(raf)
    wake = () => {}
    removeEventListener('resize', resize); removeEventListener('pointermove', move)
    document.documentElement.removeEventListener('pointerleave', away)
  }
}
