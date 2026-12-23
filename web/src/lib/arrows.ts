/** Arrows between blocks. Each is a setting of the block it starts at, under its own key, so it's saved, shared and merged like everything else about a block. Only arithmetic, so it's easy to test. */
import type { Block } from '../../../shared/types.ts'

interface Point { x: number; y: number }
interface Rect extends Point { w: number; h: number }
export const SHAPES = ['curve', 'straight', 'angle'] as const, LINES = ['solid', 'dashed', 'dotted'] as const, ENDS = ['end', 'both', 'start', 'none'] as const, TIPS = ['arrow', 'dot'] as const, WIDTHS = ['thin', 'medium', 'thick'] as const
export interface Style { shape: (typeof SHAPES)[number]; line: (typeof LINES)[number]; /** Which ends have a tip. */ ends: (typeof ENDS)[number]; tip: (typeof TIPS)[number]; width: (typeof WIDTHS)[number]; /** One of `accents`. Without it, everyone's own accent colour. */ color?: string }
export interface Arrow extends Style { to: string; label?: string }
export interface Link extends Arrow { id: string; from: string }

const KEY = 'arrow:'
export const MAX_LABEL = 60, MAX_ARROWS = 30
export const keyOf = (id: string) => KEY + id
export const PLAIN: Style = { shape: 'curve', line: 'solid', ends: 'end', tip: 'arrow', width: 'medium' }
const one = <T extends string>(list: readonly T[], v: unknown, or: T) => (list.includes(v as T) ? (v as T) : or)
/** Someone else may have written it, so nothing about it is taken for granted. */
export function toArrow(v: any): Arrow | null {
  if (!v || typeof v !== 'object' || typeof v.to !== 'string') return null
  return {
    to: v.to, shape: one(SHAPES, v.shape, PLAIN.shape), line: one(LINES, v.line, PLAIN.line), ends: one(ENDS, v.ends, PLAIN.ends), tip: one(TIPS, v.tip, PLAIN.tip), width: one(WIDTHS, v.width, PLAIN.width),
    ...(typeof v.label === 'string' && v.label && { label: v.label.slice(0, MAX_LABEL) }), ...(typeof v.color === 'string' && { color: v.color }),
  }
}
export const arrowsFrom = (b: Block): Link[] => Object.keys(b.config).flatMap(k => { const a = k.startsWith(KEY) && toArrow(b.config[k]); return a ? [{ ...a, id: k.slice(KEY.length), from: b.id }] : [] })
/** Those that can be drawn: a block may be on another board or gone, and pinned ones lie on the screen, not on the canvas. */
export const arrowsOn = (blocks: Record<string, Block>) => Object.values(blocks).filter(b => !b.config.pin).flatMap(arrowsFrom).filter(a => a.to !== a.from && blocks[a.to] && !blocks[a.to].config.pin)
/** A block's settings without its arrows, or with them pointing at the copies of what they pointed at. */
export const retied = (config: Block['config'], ids?: Map<string, string>): Block['config'] =>
  Object.fromEntries(Object.entries(config).flatMap(([k, v]) => { if (!k.startsWith(KEY)) return [[k, v]]; const to = ids?.get((v as any)?.to); return to ? [[k, { ...(v as object), to }]] : [] }))

/* ---------- Where they go ---------- */

type Side = 'n' | 'e' | 's' | 'w'
const out: Record<Side, Point> = { n: { x: 0, y: -1 }, e: { x: 1, y: 0 }, s: { x: 0, y: 1 }, w: { x: -1, y: 0 } }
export const THICK = { thin: 2, medium: 3, thick: 5 }
/** Room between a block and the tip, and between arrows side by side. */
const AIR = 4, APART = 38
/** The sides that face each other. */
export function facing(a: Rect, b: Rect): [Side, Side] {
  const x = Math.max(b.x - a.x - a.w, a.x - b.x - b.w), y = Math.max(b.y - a.y - a.h, a.y - b.y - b.h)
  return x >= y ? (b.x + b.w / 2 >= a.x + a.w / 2 ? ['e', 'w'] : ['w', 'e']) : b.y + b.h / 2 >= a.y + a.h / 2 ? ['s', 'n'] : ['n', 's']
}
export interface Route { id: string; d: string; /** Paths of the tips. */ tips: string[]; mid: Point }

/** All at once, as those at the same side of a block share it. */
export function routes(links: Link[], rects: Record<string, Rect>): Route[] {
  const sides = new Map<string, { id: string; end: 0 | 1; at: number }[]>(), ends = new Map<string, [Point, Point]>()
  const shown = links.filter(l => rects[l.from] && rects[l.to]).map(l => ({ l, faces: facing(rects[l.from], rects[l.to]) }))
  for (const { l, faces } of shown) for (const end of [0, 1] as const) {
    const [me, other] = end ? [l.to, rects[l.from]] : [l.from, rects[l.to]], k = `${faces[end]}${me}`
    // In the order of what they lead to, so they don't cross.
    sides.set(k, [...(sides.get(k) ?? []), { id: l.id, end, at: out[faces[end]].x ? other.y + other.h / 2 : other.x + other.w / 2 }])
  }
  for (const [k, list] of sides) {
    const side = k[0] as Side, r = rects[k.slice(1)], flat = !out[side].x, length = flat ? r.w : r.h, step = Math.min(APART, length / (list.length + 1))
    list.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)).forEach((e, i) => {
      const along = length / 2 + (i - (list.length - 1) / 2) * step
      const p = flat ? { x: r.x + along, y: side === 's' ? r.y + r.h : r.y } : { x: side === 'e' ? r.x + r.w : r.x, y: r.y + along }
      const both = ends.get(e.id) ?? ends.set(e.id, [p, p]).get(e.id)!
      both[e.end] = p
    })
  }
  return shown.map(({ l, faces }) => route(l, ends.get(l.id)!, faces))
}

const n = (v: number) => Math.round(v * 10) / 10
const go = (p: Point, d: Point, by: number): Point => ({ x: p.x + d.x * by, y: p.y + d.y * by })
const at = (p: Point) => `${n(p.x)} ${n(p.y)}`
function route(l: Link, [from, to]: [Point, Point], faces: [Side, Side]): Route {
  const thick = THICK[l.width], long = l.tip === 'dot' ? thick * 2.6 : 7 + thick * 2
  const far = Math.hypot(to.x - from.x, to.y - from.y) || 1, line = { x: (to.x - from.x) / far, y: (to.y - from.y) / far }
  /** Away from the block, at both ends. */
  const away = l.shape === 'straight' ? [line, { x: -line.x, y: -line.y }] : [out[faces[0]], out[faces[1]]]
  const tips: string[] = []
  const [a, b] = [from, to].map((p, i) => {
    const start = go(p, away[i], AIR), tipped = l.ends === 'both' || l.ends === (i ? 'end' : 'start')
    if (!tipped) return start
    const base = go(start, away[i], long), across = { x: -away[i].y, y: away[i].x }, r = long / 2, c = go(start, away[i], r)
    tips.push(l.tip === 'dot' ? `M${n(c.x - r)} ${n(c.y)}a${n(r)} ${n(r)} 0 1 0 ${n(r * 2)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-r * 2)} 0z` : `M${at(start)}L${at(go(base, across, long * .52))}L${at(go(base, across, -long * .52))}z`)
    // Reaches into the tip a little, so there's no gap.
    return go(start, away[i], long - 1)
  })
  const half = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  if (l.shape === 'straight') return { id: l.id, d: `M${at(a)}L${at(b)}`, tips, mid: half }
  if (l.shape === 'curve') {
    const k = Math.min(220, Math.hypot(b.x - a.x, b.y - a.y) * .5), c = go(a, away[0], k), e = go(b, away[1], k)
    return { id: l.id, d: `M${at(a)}C${at(c)} ${at(e)} ${at(b)}`, tips, mid: { x: (a.x + 3 * c.x + 3 * e.x + b.x) / 8, y: (a.y + 3 * c.y + 3 * e.y + b.y) / 8 } }
  }
  const flat = !!away[0].x, [p, q] = flat ? [{ x: half.x, y: a.y }, { x: half.x, y: b.y }] : [{ x: a.x, y: half.y }, { x: b.x, y: half.y }]
  const r = Math.min(14, Math.abs(flat ? b.y - a.y : b.x - a.x) / 2, Math.abs(flat ? b.x - a.x : b.y - a.y) / 2)
  const near = (c: Point, t: Point) => { const f = Math.hypot(t.x - c.x, t.y - c.y) || 1; return go(c, { x: (t.x - c.x) / f, y: (t.y - c.y) / f }, r) }
  return { id: l.id, d: `M${at(a)}L${at(near(p, a))}Q${at(p)} ${at(near(p, q))}L${at(near(q, p))}Q${at(q)} ${at(near(q, b))}L${at(b)}`, tips, mid: half }
}
