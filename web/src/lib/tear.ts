/**
 * Tears the page into pieces that swirl into a black hole, while something else appears underneath. The browser takes a picture of each piece
 * (a view transition), so nothing has to be drawn by us and videos and other sites are in it too. Browsers without that switch at once. Looks: tear.css.
 */
import { knob } from './knobs.ts'
import { calm } from './calm.ts'
import './tear.css'

interface Piece { el: HTMLElement; name: string; r: DOMRect }
/** Goes down into everything large, so panels, rows, messages and pictures come off one by one. Only what's fully in sight: pieces aren't cut off by the box they're in. */
function pieces(): Piece[] {
  const W = innerWidth, H = innerHeight, found: Piece[] = [], most = knob('tear-pieces'), line: { el: HTMLElement; box: { l: number; t: number; r: number; b: number } }[] = [{ el: document.getElementById('root')!, box: { l: 0, t: 0, r: W, b: H } }]
  for (let i = 0; i < line.length && i < 900 && found.length < most; i++) {
    const { el, box } = line[i]
    for (const kid of el.children) {
      if (!(kid instanceof HTMLElement) || kid.matches('dialog, script, style, iframe, video, canvas')) continue
      const r = kid.getBoundingClientRect(), area = r.width * r.height, s = getComputedStyle(kid)
      if (s.display === 'none' || s.visibility === 'hidden' || s.opacity === '0') continue
      const whole = s.display !== 'contents' && s.display !== 'inline' && area > 0 && r.left >= box.l - 2 && r.top >= box.t - 2 && r.right <= box.r + 2 && r.bottom <= box.b + 2, cuts = s.overflow !== 'visible' || s.contain.includes('paint')
      if (whole && area > 500 && area < W * H * .8 && found.length < most) found.push({ el: kid, name: `torn-${found.length}`, r })
      if (area === 0 || area > W * H * .004) line.push({ el: kid, box: cuts ? { l: Math.max(box.l, r.left), t: Math.max(box.t, r.top), r: Math.min(box.r, r.right), b: Math.min(box.b, r.bottom) } : box })
    }
  }
  return found
}

const rough = (n: number) => Math.random() * n
/** A torn edge around the whole piece, and the straight one it had before, point by point. */
function edges(w: number, h: number) {
  const bite = Math.min(9, Math.min(w, h) * .14), n = 5, before: string[] = [], after: string[] = []
  const add = (x: number, y: number, nx: number, ny: number) => { before.push(`${x}% ${y}%`); const d = rough(bite); after.push(`calc(${x}% + ${(nx * d).toFixed(1)}px) calc(${y}% + ${(ny * d).toFixed(1)}px)`) }
  for (let i = 0; i < n; i++) add(i / n * 100, 0, 0, 1)
  for (let i = 0; i < n; i++) add(100, i / n * 100, -1, 0)
  for (let i = n; i > 0; i--) add(i / n * 100, 100, 0, -1)
  for (let i = n; i > 0; i--) add(0, i / n * 100, 1, 0)
  return { before: `polygon(${before})`, after: `polygon(${after})` }
}
let busy = false

/** `apply` changes the page, all of it before it returns. */
export async function tear(apply: () => void) {
  if (busy) return
  const root = document.documentElement
  if (!document.startViewTransition || calm() || !knob('tear') || document.hidden) return apply()
  busy = true
  const speed = knob('tear-speed'), RIP = 240 / speed, FALL = 980 / speed, SHUT = 420 / speed
  const torn = pieces(), hole = document.createElement('div'), mid = { x: innerWidth / 2, y: innerHeight / 2 }, reach = Math.hypot(mid.x, mid.y)
  hole.className = 'tear-hole'
  hole.innerHTML = '<span class="void"><i class="void-glow"></i><i class="void-disk"></i><i class="void-halo"></i><i class="void-core"></i><i class="void-disk front"></i></span>'
  document.body.append(hole)
  for (const p of torn) p.el.style.viewTransitionName = p.name
  root.classList.add('tearing')
  const clear = () => { for (const p of torn) p.el.style.viewTransitionName = '' }
  const over = document.startViewTransition(() => { clear(); apply() })
  const anim = (what: string, frames: Keyframe[], o: KeyframeAnimationOptions) => root.animate(frames, { fill: 'both', ...o, pseudoElement: `::view-transition-${what}` })
  try {
    await over.ready
    anim('group(tear-hole)', [{ transform: at(mid, 0, -160) }, { transform: at(mid, 1.15, 0), offset: .22 }, { transform: at(mid, 1, 60), offset: .3 }, { transform: at(mid, 1.5, 420), offset: .82 }, { transform: at(mid, 0, 620) }], { duration: RIP + FALL + SHUT, easing: 'linear' })
    // What's left of the page: it cracks, folds up and goes last.
    const e = edges(innerWidth, innerHeight)
    anim('old(root)', [{ transform: 'none', clipPath: e.before, filter: 'none' }, { transform: 'scale(.985)', clipPath: e.after, offset: .2 }, { transform: 'scale(.62) rotate(38deg)', filter: 'brightness(.7)', offset: .62 }, { transform: 'scale(0) rotate(230deg)', clipPath: e.after, filter: 'brightness(.4)' }], { duration: RIP + FALL, easing: 'cubic-bezier(.5, 0, .75, .4)' })
    // The other one, waiting in the dark behind it.
    anim('new(root)', [{ transform: 'scale(1.07)', filter: 'brightness(.12) saturate(.5)' }, { transform: 'scale(1.05)', filter: 'brightness(.3) saturate(.8)', offset: .72 }, { transform: 'none', filter: 'none' }], { duration: RIP + FALL + SHUT, easing: 'cubic-bezier(.4, 0, .2, 1)' })
    for (const p of torn) {
      const cx = p.r.left + p.r.width / 2, cy = p.r.top + p.r.height / 2, x = cx - mid.x, y = cy - mid.y, far = Math.hypot(x, y), from = Math.atan2(y, x), wait = RIP * .5 + (far / reach * 330 + rough(90)) / speed, turn = (Math.random() - .5) * 420, N = 12
      const base = `translate(${p.r.left}px, ${p.r.top}px)`, k = 14 + rough(16), tilt = (Math.random() - .5) * 9
      const frames: Keyframe[] = [{ transform: base, opacity: 1, offset: 0 }, { transform: `translate(${p.r.left + Math.cos(from) * k}px, ${p.r.top + Math.sin(from) * k}px) rotate(${tilt}deg)`, opacity: 1, offset: .16 }]
      for (let i = 1; i <= N; i++) {
        const t = i / N, d = (far + k) * (1 - t ** 1.9), a = from + knob('tear-swirl') * t ** 1.6
        frames.push({ transform: `translate(${p.r.left - x + Math.cos(a) * d}px, ${p.r.top - y + Math.sin(a) * d}px) rotate(${tilt + turn * t * t}deg) scale(${Math.max(.02, 1 - t ** 1.5)})`, opacity: t < .9 ? 1 : 0, offset: .16 + .84 * t })
      }
      anim(`group(${p.name})`, frames, { duration: (980 - 330 + far / reach * 120) / speed, delay: wait, easing: 'linear' })
      const edge = edges(p.r.width, p.r.height)
      anim(`old(${p.name})`, [{ clipPath: edge.before }, { clipPath: edge.after }], { duration: RIP, delay: wait * .4, easing: 'steps(3, end)' })
    }
    await over.finished
  } catch { /* The browser skipped it, for example as the window was resized. The page has changed all the same. */ } finally { clear(); hole.remove(); root.classList.remove('tearing'); busy = false }
}
const SIZE = 132
const at = (p: { x: number; y: number }, scale: number, turn: number) => `translate(${p.x - SIZE / 2}px, ${p.y - SIZE / 2}px) scale(${scale * knob('tear-size')}) rotate(${turn}deg)`
