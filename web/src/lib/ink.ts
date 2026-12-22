/** Drawing strokes onto a canvas. The sheet is 1600 by 1000, whatever size it's shown in. */
import type { Stroke } from '../../../shared/types.ts'
export const W = 1600, H = 1000, SCALE = 1.5, PAPER = '#fbf9ff'

export const context = (c: HTMLCanvasElement) => { const x = c.getContext('2d')!; x.setTransform(SCALE, 0, 0, SCALE, 0, 0); x.lineCap = x.lineJoin = 'round'; return x }
export const wipe = (x: CanvasRenderingContext2D) => { x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, W, H) }
/** Draws a stroke from its point number `from` on, so a growing one only gets its new part. */
export function ink(x: CanvasRenderingContext2D, s: Pick<Stroke, 'color' | 'size' | 'erase' | 'points'>, from = 0) {
  const p = s.points, n = p.length / 3, at = (i: number) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]] as const
  x.globalCompositeOperation = s.erase ? 'destination-out' : 'source-over'
  x.strokeStyle = x.fillStyle = s.color
  if (!from) { const [a, b, w] = at(0); x.beginPath(); x.arc(a, b, (s.size * w) / 200, 0, Math.PI * 2); x.fill() }
  // Curves between the middles of the lines look smooth at any speed.
  for (let i = Math.max(1, from); i < n; i++) {
    const [ax, ay] = at(i - 1), [bx, by, w] = at(i), [zx, zy] = at(Math.max(0, i - 2))
    x.lineWidth = Math.max(0.5, (s.size * w) / 100)
    x.beginPath(); x.moveTo((zx + ax) / 2, (zy + ay) / 2); x.quadraticCurveTo(ax, ay, (ax + bx) / 2, (ay + by) / 2)
    if (i === n - 1) x.lineTo(bx, by)
    x.stroke()
  }
}
