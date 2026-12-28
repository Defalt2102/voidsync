/** The arithmetic of a gallery's free layout. A place is a picture's middle, so turning it doesn't move it. */
import type { Pic, Place } from '../../../shared/types.ts'

type Sized = Pick<Pic, 'id' | 'w' | 'h' | 'at'>
export interface Box { x: number; y: number; w: number; h: number }
export interface Eye { x: number; y: number; s: number }
export const MIN_SIDE = 24, MAX_SIDE = 6000
const round = (n: number) => Math.round(n * 100) / 100
export const heightOf = (p: Pick<Pic, 'w' | 'h'>, at: Pick<Place, 'w'>) => (at.w * p.h) / p.w

/** Around everything, turned ones with their corners. Null without any. */
export function around(all: { p: Pick<Pic, 'w' | 'h'>; at: Place }[]): Box | null {
  let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity
  for (const { p, at } of all) {
    const a = (at.r * Math.PI) / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)), h = heightOf(p, at), hw = (at.w * c + h * s) / 2, hh = (at.w * s + h * c) / 2
    l = Math.min(l, at.x - hw); r = Math.max(r, at.x + hw); t = Math.min(t, at.y - hh); b = Math.max(b, at.y + hh)
  }
  return l === Infinity ? null : { x: l, y: t, w: r - l, h: b - t }
}
/** Rows that fill the width, as the other layout looks. The last one isn't stretched, and nothing is cropped. */
export function inRows(pics: Sized[], width: number, tall: number, x = 0, y = 0, z = 0, gap = 8): Record<string, Place> {
  const out: Record<string, Place> = {}
  let row: Sized[] = [], sum = 0
  const flush = (full: boolean) => {
    const h = Math.min(full ? Infinity : tall, (width - gap * (row.length - 1)) / sum)
    let at = x
    for (const p of row) { const w = (h * p.w) / p.h; out[p.id] = { x: round(at + w / 2), y: round(y + h / 2), w: round(Math.max(8, w)), r: 0, z: z++ }; at += w + gap }
    y += h + gap; row = []; sum = 0
  }
  for (const p of pics) { row.push(p); sum += p.w / p.h; if (sum * tall + gap * (row.length - 1) >= width) flush(true) }
  if (row.length) flush(false)
  return out
}
export interface Seat { x: number; y: number; w: number }
/** The other layout: rows of the same height, where each picture gets the width its shape asks for. The last row isn't stretched. */
export function seats(ratios: number[], width: number, tall: number, gap = 6): { all: Seat[]; height: number } {
  const all: Seat[] = []
  let from = 0, sum = 0, y = 0
  const flush = (to: number, full: boolean) => {
    const room = width - gap * (to - from - 1), unit = full ? room / sum : Math.min(tall, room / sum)
    let x = 0
    for (let i = from; i < to; i++) { const w = ratios[i] * unit; all.push({ x: round(x), y, w: round(w) }); x += w + gap }
    from = to; sum = 0; y += tall + gap
  }
  ratios.forEach((r, i) => { if (i > from && (sum + r) * tall + gap * (i - from) > width) flush(i, true); sum += r })
  if (ratios.length > from) flush(ratios.length, false)
  return { all, height: Math.max(0, y - gap) }
}
/** Whether something of this size around a place reaches into the box. Turned ones count with the circle around them. */
export function inside(b: Box, p: Pick<Pic, 'w' | 'h'>, at: Place): boolean {
  const far = Math.hypot(at.w, heightOf(p, at)) / 2
  return at.x + far > b.x && at.x - far < b.x + b.w && at.y + far > b.y && at.y - far < b.y + b.h
}
/** The places of those that have none yet: below the others. The same for everyone, so it needn't be saved to be seen. */
export function missing(pics: Sized[], width = 900, tall = 200): Record<string, Place> {
  const placed = pics.filter(p => p.at).map(p => ({ p, at: p.at! })), box = around(placed)
  return inRows(pics.filter(p => !p.at), width, tall, box?.x ?? 0, box ? box.y + box.h + 8 : 0, Math.max(-1, ...placed.map(x => x.at.z)) + 1)
}
/** A new picture around where it was dropped. Several stand in rows with that spot in their middle. */
export function beside(spot: { x: number; y: number; tall: number }, i: number, n: number, ratio: number): { x: number; y: number; w: number } {
  const cols = Math.ceil(Math.sqrt(n)), rows = Math.ceil(n / cols), cell = spot.tall * 1.08, side = Math.sqrt(ratio)
  // About the same area each, whatever the shape.
  const w = n > 1 ? spot.tall * Math.min(1, ratio) : spot.tall * Math.min(2.5, Math.max(0.4, side))
  return { x: round(spot.x + ((i % cols) - (cols - 1) / 2) * cell), y: round(spot.y + (Math.floor(i / cols) - (rows - 1) / 2) * cell), w: round(w) }
}
/** Pulling a corner (`cx`, `cy`: -1 or 1) to a point, while the opposite one stays. The shape is kept. */
export function pull(p: Pick<Pic, 'w' | 'h'>, at: Place, cx: number, cy: number, to: { x: number; y: number }): Place {
  const a = (at.r * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), k = p.h / p.w, h = at.w * k
  const turn = (x: number, y: number) => ({ x: x * c - y * s, y: x * s + y * c })
  const off = turn((-cx * at.w) / 2, (-cy * h) / 2), fix = { x: at.x + off.x, y: at.y + off.y }
  // How far along the diagonal the pointer is.
  const dir = turn(cx, cy * k), w = Math.min(MAX_SIDE, Math.max(MIN_SIDE, ((to.x - fix.x) * dir.x + (to.y - fix.y) * dir.y) / (1 + k * k)))
  const mid = turn((cx * w) / 2, (cy * w * k) / 2)
  return { ...at, w: round(w), x: round(fix.x + mid.x), y: round(fix.y + mid.y) }
}
/** Straight is easy to hit, and with Shift it goes in steps. */
export function angle(deg: number, steps: boolean) {
  let d = ((((deg + 180) % 360) + 360) % 360) - 180
  if (steps) d = Math.round(d / 15) * 15
  else for (const n of [-180, -90, 0, 90, 180]) if (Math.abs(d - n) < 3) d = n
  return Math.round(d * 10) / 10
}
export const MIN_ZOOM = 0.03, MAX_ZOOM = 6
/** So that all of it is in view, never larger than it is. */
export function fitting(box: Box | null, w: number, h: number, edge = 14): Eye {
  if (!box) return { x: w / 2, y: h / 2, s: 1 }
  const s = Math.max(MIN_ZOOM, Math.min(1, (w - edge * 2) / box.w, (h - edge * 2) / box.h))
  return { s, x: w / 2 - (box.x + box.w / 2) * s, y: h / 2 - (box.y + box.h / 2) * s }
}
export function zoomed(e: Eye, x: number, y: number, by: number): Eye {
  const s = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, e.s * by)), k = s / e.s
  return { s, x: x - (x - e.x) * k, y: y - (y - e.y) * k }
}
