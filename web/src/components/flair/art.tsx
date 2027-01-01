/** What the decorations are drawn with. The picture is a circle with a radius of 42 around the middle of 120 × 120. */
import type { ReactNode } from 'react'

export type Point = [x: number, y: number]
export const Art = ({ className, children }: { className: string; children: ReactNode }) => <svg className={className} viewBox="0 0 120 120" aria-hidden>{children}</svg>
export const round = (n: number) => Math.round(n * 10) / 10
/** Degrees run clockwise from the top. */
export const at = (deg: number, r: number, [x, y]: Point = [60, 60]): Point => { const a = (deg - 90) * Math.PI / 180; return [round(x + Math.cos(a) * r), round(y + Math.sin(a) * r)] }

/** A soft line through all of the points. */
export function through(p: Point[], closed = false) {
  const n = p.length, get = (i: number) => (closed ? p[(i + n) % n] : p[Math.max(0, Math.min(n - 1, i))])
  let d = `M${p[0].map(round).join(' ')}`
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, e] = [get(i - 1), get(i), get(i + 1), get(i + 2)]
    d += `C${[b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6, c[0] - (e[0] - b[0]) / 6, c[1] - (e[1] - b[1]) / 6, c[0], c[1]].map(round).join(' ')}`
  }
  return closed ? `${d}Z` : d
}
/** A petal, leaf or feather from one point to another. `bow` bends it, `full` above 1 moves its widest part to the tip, `blunt` near 1 rounds it. */
export function blade([ax, ay]: Point, [bx, by]: Point, wide: number, bow = 0, full = 1, blunt = .78) {
  const x = bx - ax, y = by - ay, l = Math.hypot(x, y), p = (f: number, side: number) => `${round(ax + x * f - y / l * side)} ${round(ay + y * f + x / l * side)}`
  return `M${p(0, 0)}C${p(.3, bow + wide / full)} ${p(blunt, bow + wide * full)} ${p(1, 0)}C${p(blunt, bow - wide * full)} ${p(.3, bow - wide / full)} ${p(0, 0)}Z`
}
