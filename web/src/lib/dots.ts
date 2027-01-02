/** What's behind the blocks: dots, a grid, stars or nothing, as chosen in the profile. All of them yield to the pointer and ripple when blocks land. Draws only while something moves. */
import { knob } from './knobs.ts'
import { calm } from './calm.ts'
import { camera, GRID, onCamera } from '../state/board.ts'
import { useSession, worn } from '../state/session.ts'

/** Those with stars. What else is in them is drawn by Backdrop.tsx. */
const SKIES = ['stars', 'nebula', 'aurora', 'retro', 'galaxy', 'moonrise', 'jellyfish']
const WAVE = 900
const ripples: { x: number; y: number; t: number; power: number }[] = []
let wake = () => {}
export const ripple = (x: number, y: number, power = 1) => { ripples.push({ x, y, t: performance.now(), power }); wake() }

/** How deep the stars are, from far to near. Each layer repeats itself after `SKY` and follows the camera at its own pace. */
const SKY = 720
const layers = [[0.08, 130, 0.75], [0.18, 60, 1.1], [0.34, 22, 1.65]].map(([pace, n, r]) => ({ pace, r, stars: Array.from({ length: n }, () => ({ x: Math.random() * SKY, y: Math.random() * SKY, r: r * (0.75 + Math.random() * 0.5), warm: Math.random() > 0.88 })) }))

export function startDots(el: HTMLCanvasElement) {
  const g = el.getContext('2d')!
  let w = 0, h = 0, raf = 0, color = '', accent = '', ink = '', ember = ''
  const mouse = { x: 0, y: 0, pull: 0, target: 0 }

  let bx = 0, by = 0
  /** Where something at this place goes, in `bx` and `by`, and how much it lights up. */
  const bend = (gx: number, gy: number, now: number) => {
    let glow = 0
    bx = gx; by = gy
    if (mouse.pull) {
      const dx = gx - mouse.x, dy = gy - mouse.y, d2 = dx * dx + dy * dy, lens = knob('lens')
      if (d2 < lens * lens) {
        const d = Math.sqrt(d2) || 1, k = (1 - d / lens) ** 2 * mouse.pull
        bx += (dx / d) * k * 11; by += (dy / d) * k * 11; glow = k
      }
    }
    for (const p of ripples) {
      const age = (now - p.t) / WAVE, dx = gx - p.x, dy = gy - p.y, d = Math.hypot(dx, dy) || 1, off = d - age * 640
      if (off > -80 && off < 80) {
        const k = Math.cos((off / 80) * 1.5708) * (1 - age) * p.power
        bx += (dx / d) * k * 15; by += (dy / d) * k * 15; glow += k
      }
    }
    return glow
  }
  /** Dots far from the pointer, drawn once on a small tile that repeats. Thousands of single ones would take most of the time a frame has. */
  let tile: { key: string; paint: CanvasPattern; side: number; px: number } | null = null
  function tiled(step: number, r: number) {
    const dpr = Math.min(2, devicePixelRatio), key = `${step.toFixed(3)} ${r.toFixed(3)} ${color} ${dpr}`
    if (tile?.key === key) return tile
    // As many dots as make it at least this large, so rounding it to whole pixels shifts nothing one could see.
    const n = Math.ceil(240 / step), side = n * step, px = Math.round(side * dpr), c = document.createElement('canvas'), t = c.getContext('2d')!
    c.width = c.height = px; t.scale(px / side, px / side); t.fillStyle = color; t.beginPath()
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const cx = (x + 0.5) * step, cy = (y + 0.5) * step; t.moveTo(cx + r, cy); t.arc(cx, cy, r, 0, 6.2832) }
    t.fill()
    return (tile = { key, paint: g.createPattern(c, 'repeat')!, side, px })
  }
  const lit: number[] = []
  const glows = (r: number) => {
    for (let i = 0; i < lit.length; i += 3) {
      g.beginPath(); g.arc(lit[i], lit[i + 1], r * (1 + lit[i + 2] * 0.9), 0, 6.2832)
      g.globalAlpha = lit[i + 2]; g.fillStyle = accent; g.fill(); g.globalAlpha = 1
    }
    lit.length = 0
  }
  function paper(now: number, grid: boolean) {
    const lens = knob('lens')
    // Zoomed far out, every second (or fourth) dot is enough.
    let step = GRID * camera.s
    while (step < 15) step *= 2
    const r = Math.min(1.7, Math.max(0.9, 1.15 * Math.sqrt(camera.s)))
    const x0 = ((camera.x % step) + step) % step - step, y0 = ((camera.y % step) + step) % step - step
    g.beginPath()
    if (grid) {
      // Straight, unless something bends them.
      const still = !mouse.pull && !ripples.length, line = (across: boolean) => {
        for (let b = across ? y0 : x0; b < (across ? h : w) + step; b += step) {
          const end = (across ? w : h) + step, at = across ? mouse.x : mouse.y
          // Without waves, only what the pointer pulls at has to be walked along.
          const straight = still || (!ripples.length && Math.abs(b - (across ? mouse.y : mouse.x)) >= lens)
          for (let a = across ? x0 : y0, first = true; ; a = straight ? end : ripples.length || (a + step > at - lens && a < at + lens) ? a + step : a < at ? Math.max(a + step, a + step * Math.floor((at - lens - a) / step)) : Math.max(a + step, end), first = false) {
            const glow = bend(across ? a : b, across ? b : a, now)
            if (first) g.moveTo(bx, by); else g.lineTo(bx, by)
            if (across && glow > 0.04) lit.push(bx, by, Math.min(1, glow))
            if (a >= end) break
          }
        }
      }
      line(true); line(false)
      g.strokeStyle = color; g.lineWidth = 1; g.globalAlpha = 0.5; g.stroke(); g.globalAlpha = 1
      return glows(r)
    }
    let left = x0, top = y0, right = w + step, bottom = h + step
    if (!ripples.length) {
      const t = tiled(step, r)
      // The cells the pointer pulls at are left out, and drawn one by one below.
      left = top = right = bottom = 0
      if (mouse.pull) {
        const cell = (v: number, o: number) => o + Math.floor((v - o) / step) * step
        left = cell(mouse.x - lens, x0); top = cell(mouse.y - lens, y0); right = cell(mouse.x + lens, x0) + step * 1.6; bottom = cell(mouse.y + lens, y0) + step * 1.6
      }
      const half = step / 2, ox = x0 - half, oy = y0 - half, k = t.side / t.px
      g.save()
      if (mouse.pull) { g.beginPath(); g.rect(0, 0, w, h); g.rect(left - half, top - half, Math.round((right - left) / step) * step, Math.round((bottom - top) / step) * step); g.clip('evenodd') }
      t.paint.setTransform(new DOMMatrix([k, 0, 0, k, ox, oy])); g.fillStyle = t.paint; g.fillRect(0, 0, w, h)
      g.restore()
      if (!mouse.pull) return
      g.beginPath()
    }
    g.fillStyle = color
    for (let gy = top; gy < bottom; gy += step) for (let gx = left; gx < right; gx += step) {
      const glow = bend(gx, gy, now), size = glow > 0.04 ? r * (1 + Math.min(1, glow) * 0.9) : r
      if (glow > 0.04) lit.push(bx, by, Math.min(1, glow))
      g.moveTo(bx + size, by); g.arc(bx, by, size, 0, 6.2832)
    }
    g.fill()
    glows(r)
  }
  function stars(now: number) {
    for (const { pace, stars, r } of layers) {
      const x0 = ((camera.x * pace) % SKY + SKY) % SKY - SKY, y0 = ((camera.y * pace) % SKY + SKY) % SKY - SKY
      for (const warm of [false, true]) {
        g.beginPath()
        for (const s of stars) if (s.warm === warm) for (let y = y0 + s.y; y < h + 40; y += SKY) for (let x = x0 + s.x; x < w + 40; x += SKY) {
          const glow = bend(x, y, now)
          if (glow > 0.04) lit.push(bx, by, Math.min(1, glow))
          g.moveTo(bx + s.r, by); g.arc(bx, by, s.r, 0, 6.2832)
        }
        g.fillStyle = warm ? ember : ink; g.globalAlpha = 0.5 + pace; g.fill(); g.globalAlpha = 1
      }
      glows(r * 1.2)
    }
  }

  /** For the pointer and ripples at most about 80 times a second: each time the whole window is put together anew. With the camera always, as the dots stick to the blocks. */
  const AT_MOST = 9
  let drawn = 0, due = true
  const draw = (now: number) => {
    raf = 0
    if (!due && now - drawn < AT_MOST) { raf = requestAnimationFrame(draw); return }
    drawn = now; due = false
    while (ripples.length && now - ripples[0].t > WAVE) ripples.shift()
    mouse.pull += (mouse.target - mouse.pull) * 0.14
    if (Math.abs(mouse.target - mouse.pull) < 0.01) mouse.pull = mouse.target
    g.clearRect(0, 0, w, h)
    const { back } = worn(useSession.getState())
    if (back === 'plain' || back === 'picture' || back === 'blossom') ripples.length = 0
    else if (SKIES.includes(back)) stars(now); else paper(now, back !== 'dots')
    if (ripples.length || mouse.pull !== mouse.target) wake()
  }
  wake = () => { if (calm()) ripples.length = 0; raf ||= requestAnimationFrame(draw) }

  const resize = () => {
    const dpr = Math.min(2, devicePixelRatio)
    w = innerWidth; h = innerHeight
    el.width = w * dpr; el.height = h * dpr
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    due = true; wake()
  }
  const theme = () => {
    // As the browser works them out, since a canvas doesn't do sums.
    const css = getComputedStyle(el), real = (name: string) => { el.style.color = `var(${name})`; return css.color }
    color = real('--dot'); accent = real('--dot-lit'); ink = real('--ink'); ember = real('--ember')
    wake()
  }
  const move = (e: PointerEvent) => {
    if (calm() || e.pointerType === 'touch') return
    mouse.x = e.clientX; mouse.y = e.clientY
    // Over blocks and bars there are no dots to bend.
    mouse.target = (e.target as Element).closest?.('.block:not(.dragging), .bar, .side, .dock') ? 0 : 1
    if (mouse.target || mouse.pull) wake()
  }
  const away = () => { mouse.target = 0; if (mouse.pull) wake() }
  const watch = new MutationObserver(theme)
  watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-tint', 'style'] })
  addEventListener('resize', resize)
  addEventListener('pointermove', move, { passive: true })
  document.documentElement.addEventListener('pointerleave', away)
  resize(); theme()
  const off = onCamera(() => { due = true; wake() }), offLook = useSession.subscribe((s, p) => { if (worn(s).back !== worn(p).back) wake() })
  return () => {
    off(); offLook(); watch.disconnect(); cancelAnimationFrame(raf)
    wake = () => {}
    removeEventListener('resize', resize); removeEventListener('pointermove', move)
    document.documentElement.removeEventListener('pointerleave', away)
  }
}
