/** The sky behind the canvas. Stars drift with the camera, bend around the pointer and ripple when blocks land. */
import { camera } from '../state/board.ts'

interface Star { x: number; y: number; depth: number; r: number; phase: number; hue: number }
const ripples: { x: number; y: number; t: number; power: number }[] = []
export const ripple = (x: number, y: number, power = 1) => { ripples.push({ x, y, t: performance.now(), power }) }

/** Smooth noise, stretched into wisps. Drawn small once per theme and scaled up. */
function paintNebula(el: HTMLCanvasElement, light: boolean) {
  const w = (el.width = 240), h = (el.height = 150)
  const g = el.getContext('2d')!
  const N = 64
  const grid = Float32Array.from({ length: N * N }, (_, i) => (Math.sin(i * 127.1 + 311.7) * 43758.5453) % 1).map(Math.abs)
  const noise = (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), f = x - xi, k = y - yi
    const u = f * f * (3 - 2 * f), v = k * k * (3 - 2 * k)
    const at = (a: number, b: number) => grid[((b % N) + N) % N * N + (((a % N) + N) % N)]
    return (at(xi, yi) * (1 - u) + at(xi + 1, yi) * u) * (1 - v) + (at(xi, yi + 1) * (1 - u) + at(xi + 1, yi + 1) * u) * v
  }
  const fbm = (x: number, y: number) => { let s = 0, a = 0.5; for (let i = 0; i < 5; i++) { s += a * noise(x, y); x *= 2.03; y *= 2.03; a *= 0.5 } return s }
  const img = g.createImageData(w, h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const px = x / 52, py = y / 40
    const warp = fbm(px + 3, py + 7)
    const n = fbm(px + warp * 2.4, py + warp * 1.6)
    const cloud = Math.max(0, n - 0.4) * 2.6
    const warm = fbm(px * 0.8 + 20, py * 0.8 + 4)
    const i = (y * w + x) * 4
    img.data[i] = light ? 120 - warm * 30 : 90 + warm * 90
    img.data[i + 1] = light ? 80 : 38 + warm * 20
    img.data[i + 2] = light ? 190 : 175
    img.data[i + 3] = Math.min(255, cloud * (light ? 85 : 105))
  }
  g.putImageData(img, 0, 0)
}

export function startStarfield(sky: HTMLCanvasElement, nebula: HTMLCanvasElement) {
  const g = sky.getContext('2d')!
  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  let w = 0, h = 0, raf = 0, light = false, last = ''
  let stars: Star[] = []
  let shooting = { t: 0, x: 0, y: 0, a: 0 }, nextShot = performance.now() + 5000
  const mouse = { x: -999, y: -999 }, seen = { x: 0, y: 0 }
  let lastInput = 0, skip = false

  const resize = () => {
    const dpr = Math.min(2, devicePixelRatio)
    w = innerWidth; h = innerHeight
    sky.width = w * dpr; sky.height = h * dpr
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    const count = Math.min(420, Math.round((w * h) / 4600))
    stars = Array.from({ length: count }, () => {
      const depth = Math.random() ** 2
      return { x: Math.random(), y: Math.random(), depth: 0.04 + depth * 0.26, r: 0.45 + depth * 1.5, phase: Math.random() * 6.28, hue: Math.random() }
    })
    last = ''
  }
  const theme = () => { light = document.documentElement.dataset.theme === 'light'; paintNebula(nebula, light); last = '' }

  const draw = (now: number) => {
    raf = requestAnimationFrame(draw)
    // Twinkling alone looks the same at half the frame rate, and costs half as much.
    const moving = ripples.length || now - lastInput < 400 || now - shooting.t < 900 || camera.x !== seen.x || camera.y !== seen.y
    if (!moving && (skip = !skip)) return
    seen.x = camera.x; seen.y = camera.y
    // Without motion there is only something to draw when the camera moved.
    const state = `${camera.x}|${camera.y}|${light}`
    if (calm.matches) { if (state === last) return; last = state }
    g.clearRect(0, 0, w, h)
    while (ripples.length && now - ripples[0].t > 1100) ripples.shift()
    const mw = w + 40, mh = h + 40
    for (const s of stars) {
      let x = ((((s.x * mw + camera.x * s.depth) % mw) + mw) % mw) - 20
      let y = ((((s.y * mh + camera.y * s.depth) % mh) + mh) % mh) - 20
      if (!calm.matches) {
        const dx = x - mouse.x, dy = y - mouse.y, d2 = dx * dx + dy * dy
        if (d2 < 19600 && d2 > 1) { const d = Math.sqrt(d2), k = ((1 - d / 140) ** 2 * 22) / d; x += dx * k; y += dy * k }
        for (const r of ripples) {
          const age = (now - r.t) / 1100, rx = x - r.x, ry = y - r.y, d = Math.hypot(rx, ry) || 1
          const off = d - age * 760
          if (Math.abs(off) < 90) { const k = (Math.cos((off / 90) * 1.5708) * (1 - age) * 30 * r.power) / d; x += rx * k; y += ry * k }
        }
      }
      g.globalAlpha = calm.matches ? 0.75 : 0.62 + Math.sin(now / 1100 + s.phase) * 0.3
      g.fillStyle = light ? (s.hue > 0.85 ? '#8a3ffc' : '#2a1a4a') : s.hue > 0.9 ? '#ffc58f' : s.hue > 0.6 ? '#c9a6ff' : '#f2ecff'
      g.beginPath(); g.arc(x, y, s.r, 0, 6.2832); g.fill()
    }
    if (!calm.matches && now > nextShot) {
      shooting = { t: now, x: Math.random() * w * 0.8, y: Math.random() * h * 0.4, a: 0.25 + Math.random() * 0.5 }
      nextShot = now + 9000 + Math.random() * 12000
    }
    const age = (now - shooting.t) / 900
    if (shooting.t && age < 1) {
      const d = age * 520, c = Math.cos(shooting.a), n = Math.sin(shooting.a), len = 130 * Math.sin(age * Math.PI)
      const x = shooting.x + c * d, y = shooting.y + n * d
      const trail = g.createLinearGradient(x, y, x - c * len, y - n * len)
      trail.addColorStop(0, light ? '#5b21b6' : '#fff'); trail.addColorStop(1, 'transparent')
      g.globalAlpha = Math.sin(age * Math.PI); g.strokeStyle = trail; g.lineWidth = 1.6
      g.beginPath(); g.moveTo(x, y); g.lineTo(x - c * len, y - n * len); g.stroke()
    }
    g.globalAlpha = 1
  }

  const move = (e: PointerEvent) => { mouse.x = e.clientX; mouse.y = e.clientY; lastInput = performance.now() }
  const away = () => { mouse.x = mouse.y = -999 }
  const watch = new MutationObserver(theme)
  watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  addEventListener('resize', resize)
  addEventListener('pointermove', move, { passive: true })
  document.documentElement.addEventListener('pointerleave', away)
  resize(); theme(); raf = requestAnimationFrame(draw)
  return () => {
    cancelAnimationFrame(raf); watch.disconnect()
    removeEventListener('resize', resize); removeEventListener('pointermove', move)
    document.documentElement.removeEventListener('pointerleave', away)
  }
}
