/**
 * Falls through a black hole from one look of VoidSync into the other: a small galaxy opens over the page, its middle grows past the edges of
 * the screen, and the other look comes closer inside of it. Four layers (the old page, the galaxy, the hole, the new page) that only get
 * scaled, turned and faded: the graphics card does that by itself, so it stays smooth while the new page is still busy starting. Don't add
 * filters or clip paths here. The browser takes the pictures of both pages (a view transition); browsers without that switch at once.
 */
import { moment, part, soft } from './fall.ts'
import { knob } from './knobs.ts'
import { calm } from './calm.ts'
import './dive.css'

/** Both are painted once, on squares of this size. The hole's edge is at `EDGE` in its own picture, and at `INNER` in the galaxy's. */
const SIDE = 1024, EDGE = 400, INNER = 118
type Brush = CanvasRenderingContext2D
function sheet(name: string) { const c = document.createElement('canvas'); c.width = c.height = SIDE; c.className = name; const g = c.getContext('2d')!; g.translate(SIDE / 2, SIDE / 2); return { c, g } }
function ball(g: Brush, x: number, y: number, r: number, stops: [number, string][]) {
  const f = g.createRadialGradient(x, y, 0, x, y, r)
  for (const [at, colour] of stops) f.addColorStop(at, colour)
  g.fillStyle = f; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill()
}
/** More in the middle than far out, as dice are. */
const bell = () => (Math.random() + Math.random() + Math.random()) / 1.5 - 1

/** Two arms of dust and stars, winding out of the hole. */
function paintGalaxy(hue: number) {
  const { c, g } = sheet('dive-sky'), half = SIDE / 2, glow = (l: number, ch: number, h: number, a: number) => `oklch(${l} ${ch} ${hue + h} / ${a})`
  // Darkness first, or nothing of it would show on a light page.
  ball(g, 0, 0, half, Array.from({ length: 13 }, (_, i): [number, string] => [i / 12, `oklch(.13 .05 ${hue} / ${.94 * soft(1 - part(i / 12, .2, 1)) ** 1.35})`]))
  g.globalCompositeOperation = 'lighter'
  const arm = (t: number, side: number) => ({ r: INNER + (half * .9 - INNER) * t, a: side * Math.PI + 4.1 * Math.log(1 + 2.1 * t) })
  for (let i = 0; i < 210; i++) {
    const t = Math.random() ** 1.25, { r, a } = arm(t, i % 2), off = bell() * (22 + 60 * t), size = 26 + 58 * t, fade = (1 - t) ** 1.1
    ball(g, Math.cos(a) * (r + off), Math.sin(a) * (r + off), size, [[0, glow(.62 - .16 * t, .21, (1 - t) * 34 - 26 * t, .13 * fade)], [1, glow(.5, .2, 0, 0)]])
  }
  for (let i = 0; i < 1500; i++) {
    const t = Math.random() ** 1.15, { r, a } = arm(t, i % 2), off = bell() * (16 + 74 * t), turn = a + bell() * .16, d = r + off, big = Math.random() ** 7
    if (d < INNER) continue
    g.fillStyle = glow(.8 + .18 * Math.random(), .04 + .1 * Math.random(), Math.random() < .2 ? 60 : -10, (.25 + .7 * Math.random()) * (1 - t) ** .7)
    g.beginPath(); g.arc(Math.cos(turn) * d, Math.sin(turn) * d, .55 + 1.7 * big, 0, 7); g.fill()
  }
  // The hot rim, all around.
  ball(g, 0, 0, INNER * 2.1, [[0, glow(.9, .1, 40, 0)], [.44, glow(.9, .1, 40, .1)], [.5, glow(.9, .11, 34, .6)], [.66, glow(.66, .2, 8, .24)], [1, glow(.5, .2, 0, 0)]])
  return c
}
/** What's behind the edge: the dark, a few stars, and the ring of light around it, brighter where it turns towards you. */
function paintHole(hue: number) {
  const { c, g } = sheet('dive-hole'), half = SIDE / 2
  ball(g, 0, 0, EDGE, [[0, `oklch(.2 .09 ${hue})`], [.45, `oklch(.13 .05 ${hue})`], [.96, '#07040e'], [1, '#07040e']])
  for (let i = 0; i < 260; i++) { const a = Math.random() * 7, d = EDGE * .95 * Math.sqrt(Math.random()), big = Math.random() ** 6; g.fillStyle = `oklch(.92 .05 ${hue + 20} / ${.15 + .7 * Math.random()})`; g.beginPath(); g.arc(Math.cos(a) * d, Math.sin(a) * d, .5 + 1.2 * big, 0, 7); g.fill() }
  g.globalCompositeOperation = 'lighter'
  const halo = g.createRadialGradient(0, 0, EDGE * .9, 0, 0, half)
  for (const [at, a] of [[0, 0], [.33, .2], [.38, .55], [.6, .16], [1, 0]]) halo.addColorStop(at, `oklch(.68 .21 ${hue + 8} / ${a})`)
  g.fillStyle = halo; g.beginPath(); g.arc(0, 0, half, 0, 7); g.fill()
  for (const [wide, a] of [[9, .22], [4, .5], [1.8, 1]]) {
    const f = g.createConicGradient(0, 0, 0)
    for (const [at, k] of [[0, 1], [.28, .45], [.5, .22], [.72, .45], [1, 1]]) f.addColorStop(at, `oklch(.95 .06 ${hue + 36} / ${a * k})`)
    g.strokeStyle = f; g.lineWidth = wide; g.beginPath(); g.arc(0, 0, EDGE, 0, 7); g.stroke()
  }
  return c
}
let kept: { hue: number; sky: HTMLCanvasElement; hole: HTMLCanvasElement } | undefined
function painted() {
  const hue = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hue')) || 300
  return kept?.hue === hue ? kept : (kept = { hue, sky: paintGalaxy(hue), hole: paintHole(hue) })
}

let busy = false
/** `apply` changes the page, all of it before it returns. `way` is 1 or -1: there and back turn differently. */
export async function dive(apply: () => void, way: 1 | -1 = 1) {
  if (busy) return
  const root = document.documentElement
  if (!document.startViewTransition || calm() || !knob('dive') || document.hidden) return apply()
  busy = true
  const { sky, hole } = painted()
  root.classList.add('diving')
  const over = document.startViewTransition(() => {
    apply()
    // Only now, so nobody sees them before it starts. The new page gets a name of its own, as the hole has to fit between the two.
    root.classList.add('arrived'); document.body.append(sky, hole)
  })
  try {
    await over.ready
    const W = innerWidth, H = innerHeight, reach = Math.hypot(W, H) * .53, N = 60, small = .085 * knob('dive-size'), to = `translate(${(W - SIDE) / 2}px, ${(H - SIDE) / 2}px)`
    const old: Keyframe[] = [], far: Keyframe[] = [], ring: Keyframe[] = [], fresh: Keyframe[] = [], set = (scale: number, turn: number) => `scale(${scale.toFixed(5)}) rotate(${turn.toFixed(4)}turn)`
    for (let i = 0; i <= N; i++) {
      const m = moment(i / N, way, small, knob('dive-swirl')), r = reach * m.near
      old.push({ transform: set(m.old.scale, m.old.turn), opacity: m.old.opacity })
      far.push({ transform: `${to} ${set(r / INNER, m.sky.turn)}`, opacity: m.sky.opacity })
      ring.push({ transform: `${to} ${set(r / EDGE, m.hole.turn)}`, opacity: m.hole.opacity })
      fresh.push({ transform: set(m.near, m.fresh.turn), opacity: m.fresh.opacity })
    }
    for (const [name, frames] of [['root', old], ['dive-sky', far], ['dive-hole', ring], ['dive-new', fresh]] as const) root.animate(frames, { duration: 1500 / knob('dive-speed'), fill: 'both', pseudoElement: `::view-transition-group(${name})` })
    await over.finished
  } catch { /* The browser skipped it, for example as the window was resized. The page has changed all the same. */ } finally { sky.remove(); hole.remove(); root.classList.remove('diving', 'arrived'); busy = false }
}
