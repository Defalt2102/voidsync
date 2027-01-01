/** A profile effect: plays, rests for a while with something barely visible, and plays again. Lies over what it's in, and lets every click through. */
import { useEffect, useRef } from 'react'
import type { Kind } from '../../../../shared/flair.ts'
import { calm } from '../../lib/calm.ts'
import { toLch } from '../../lib/colour.ts'
import { knob } from '../../lib/knobs.ts'
import { useRest } from '../../lib/rest.ts'
import { SHOWS } from './draw.ts'
import { thin, type Stage } from './stage.ts'
import './flair.css'

/** A soft round light. Copying a picture of it is far cheaper than drawing a gradient each time. */
function lamp(color: string) {
  const c = document.createElement('canvas'), x = c.getContext('2d')!; c.width = c.height = 128
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, color); g.addColorStop(.35, color.replace(')', ' / .38)')); g.addColorStop(1, color.replace(')', ' / 0)')); x.fillStyle = g; x.fillRect(0, 0, 128, 128)
  return c
}
/** A soft ray with a bright lower end, for light that hangs down. */
function veil(main: string, light: string) {
  const c = document.createElement('canvas'), x = c.getContext('2d')!; c.width = 32; c.height = 256
  const up = x.createLinearGradient(0, 256, 0, 0); for (const [at, color, a] of [[0, light, 0], [.05, light, .9], [.14, main, .8], [.42, main, .3], [1, main, 0]] as const) up.addColorStop(at, thin(color, a)); x.fillStyle = up; x.fillRect(0, 0, 32, 256)
  const side = x.createLinearGradient(0, 0, 32, 0); for (const [at, a] of [[0, 0], [.25, .3], [.5, 1], [.75, .3], [1, 0]]) side.addColorStop(at, `rgb(0 0 0 / ${a})`); x.globalCompositeOperation = 'destination-in'; x.fillStyle = side; x.fillRect(0, 0, 32, 256)
  return c
}
/** `idles`: it holds still while nobody is there, for places that stay open. */
export default function Effect({ kind, color, idles }: { kind: Kind<'effect'>; color: string; idles?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = ref.current!, c = el.getContext('2d')!, show = SHOWS[kind], { l, c: chroma, h } = toLch(color), of = (l: number, k: number) => `oklch(${l.toFixed(3)} ${(chroma * k).toFixed(3)} ${h.toFixed(1)})`
    const bright = Math.min(.8, Math.max(.55, l)), main = of(bright, 1), light = of(bright * .4 + .57, .55), deep = of(bright * .42, .8), glows = [lamp(main), lamp(light)]
    let hangs: HTMLCanvasElement | undefined, half: CanvasRenderingContext2D | undefined, to = c
    let size = { w: 0, h: 0 }, id = 0, seen = true, last = 0, start = 0
    const s: Stage = { c, w: 0, h: 0, u: 1, main, light, deep, glow: (x, y, r, a, light) => { c.globalAlpha = Math.min(1, Math.max(0, a)); c.drawImage(glows[light ? 1 : 0], x - r, y - r, r * 2, r * 2) },
      haze: draw => {
        half ??= document.createElement('canvas').getContext('2d')!; const w = Math.ceil(el.width / 2), h = Math.ceil(el.height / 2)
        if (half.canvas.width !== w || half.canvas.height !== h) { half.canvas.width = w; half.canvas.height = h } else { half.setTransform(1, 0, 0, 1, 0, 0); half.clearRect(0, 0, w, h) }
        half.setTransform(w / s.w, 0, 0, h / s.h, 0, 0); half.globalCompositeOperation = 'lighter'; to = half; draw(); to = c; c.globalAlpha = 1; c.drawImage(half.canvas, 0, 0, s.w, s.h)
      },
      ray: (x, y, wide, tall, a) => { to.globalAlpha = Math.min(1, Math.max(0, a)); to.drawImage(hangs ??= veil(main, light), x - wide / 2, y - tall, wide, tall * 1.05) } }
    const paint = (now: number) => {
      const rests = knob('effect-rest'), at = (now - start) % (show.long + rests), p = calm() ? 1 : at < show.long ? at / show.long : 1, rest = p >= 1 ? 1 : Math.max(0, 1 - p / .12, (p - .88) / .12), k = el.width / s.w
      el.dataset.now = p >= 1 ? 'rests' : 'plays'
      c.setTransform(k, 0, 0, k, 0, 0); c.clearRect(0, 0, s.w, s.h); c.globalCompositeOperation = 'lighter'
      show.draw(s, p, now / 1000, rest)
    }
    const tick = (now: number) => {
      id = requestAnimationFrame(tick)
      // Half the pictures are enough while it rests.
      if (now - last < (el.dataset.now === 'rests' ? 32 : 15)) return
      last = now; paint(now)
    }
    const go = () => {
      cancelAnimationFrame(id); id = 0
      if (!s.w) return
      if (calm()) return paint(0)
      if (seen && !(idles && useRest.getState().on)) id = requestAnimationFrame(tick)
    }
    const fit = () => {
      if (el.clientWidth === size.w && el.clientHeight === size.h) return
      size = { w: el.clientWidth, h: el.clientHeight }; s.w = size.w; s.h = size.h; if (!s.w || !s.h) { s.w = 0; return }
      s.u = Math.min(1.3, Math.max(.3, Math.sqrt(s.w * s.h) / 700))
      const k = Math.min(devicePixelRatio, 2, Math.sqrt(1.5e6 / (s.w * s.h))); el.width = Math.round(s.w * k); el.height = Math.round(s.h * k); go()
    }
    start = performance.now()
    const room = new ResizeObserver(fit), eye = new IntersectionObserver(e => { seen = e.at(-1)!.isIntersecting; go() }), stop = useRest.subscribe(go)
    room.observe(el); eye.observe(el); fit()
    return () => { cancelAnimationFrame(id); room.disconnect(); eye.disconnect(); stop() }
  }, [kind, color, idles])
  return <canvas ref={ref} className="effect" aria-hidden />
}
