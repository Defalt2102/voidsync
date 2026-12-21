/** Where groups ("mats") and the blocks on them go. Only arithmetic, so it's easy to test. */
import type { Block } from '../../../shared/types.ts'
interface Rect { x: number; y: number; w: number; h: number }
interface Point { x: number; y: number }

/** Room around the blocks on a mat. The top also holds its name. */
export const PAD = 24, HEAD = 48
export const middle = (r: Rect): Point => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 })
const holds = (r: Rect, p: Point) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h

export const membersOf = (blocks: Record<string, Block>, id: string) => Object.values(blocks).filter(b => b.group === id && b.type !== 'group')
/** The mat under any of these points. The smallest wins, so a small one on a big one can be reached. */
export const matAt = (blocks: Record<string, Block>, ...points: Point[]): Block | undefined =>
  Object.values(blocks).filter(b => b.type === 'group' && points.some(p => holds(b, p))).sort((a, b) => a.w * a.h - b.w * b.h)[0]

/** Blocks lying in an area that aren't on a mat yet. */
export const looseIn = (blocks: Record<string, Block>, r: Rect) => Object.values(blocks).filter(b => b.type !== 'group' && !blocks[b.group ?? ''] && holds(r, middle(b)))

/** The mat, made big enough for everything on it. */
export function around(mat: Rect, on: Rect[]): Rect {
  const x = Math.min(mat.x, ...on.map(b => b.x - PAD)), y = Math.min(mat.y, ...on.map(b => b.y - HEAD))
  return { x, y, w: Math.max(mat.x + mat.w, ...on.map(b => b.x + b.w + PAD)) - x, h: Math.max(mat.y + mat.h, ...on.map(b => b.y + b.h + PAD)) - y }
}
export const byPlace = (a: Rect, b: Rect) => Math.round((a.y - b.y) / 240) || a.x - b.x

/**
 * Shares an area evenly between blocks, in rows. The number of rows is the one that suits their shapes best.
 * When there are too many to stay usable, `scale` says how much smaller everything has to be shown.
 */
export function spread<T extends { id: string; w: number; h: number; minW: number; minH: number }>(list: T[], width: number, height: number, gap: number) {
  let best = { cost: Infinity, scale: 1, rows: [] as T[][] }
  for (let n = 1; n <= list.length; n++) {
    const small = Math.floor(list.length / n), more = list.length % n
    let at = 0
    const rows = Array.from({ length: n }, (_, i) => list.slice(at, at += small + (i < more ? 1 : 0)))
    const h = (height - gap * (n - 1)) / n
    let cost = 0, scale = 1
    for (const row of rows) for (const b of row) {
      const w = (width - gap * (row.length - 1)) / row.length
      cost += Math.abs(Math.log(w / h / (b.w / b.h))) / list.length
      scale = Math.min(scale, w / b.minW, h / b.minH)
    }
    scale = Math.max(0.35, scale)
    cost += 3 * (1 / scale - 1)
    if (cost < best.cost) best = { cost, scale, rows }
  }
  const { scale, rows } = best, W = width / scale, H = height / scale, rects: Record<string, Rect> = {}
  const h = (H - gap * (rows.length - 1)) / rows.length
  rows.forEach((row, r) => {
    const w = (W - gap * (row.length - 1)) / row.length
    row.forEach((b, c) => { rects[b.id] = { x: c * (w + gap), y: r * (h + gap), w, h } })
  })
  return { scale, rects }
}
