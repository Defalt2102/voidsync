/** Arrows between blocks. Each is a setting of the block it starts at, under its own key, so it's saved, shared and merged like everything else about a block. Only arithmetic, so it's easy to test. */
import { toFolder, type FolderRef } from '../../../shared/bots.ts'
import type { Block } from '../../../shared/types.ts'

interface Point { x: number; y: number }
interface Rect extends Point { w: number; h: number }
export const SHAPES = ['curve', 'straight', 'angle'] as const, LINES = ['solid', 'dashed', 'dotted', /** A conveyor belt. */ 'belt'] as const, ENDS = ['end', 'both', 'start', 'none'] as const, TIPS = ['arrow', 'dot'] as const, WIDTHS = ['thin', 'medium', 'thick'] as const
export interface Style { shape: (typeof SHAPES)[number]; line: (typeof LINES)[number]; /** Which ends have a tip. */ ends: (typeof ENDS)[number]; tip: (typeof TIPS)[number]; width: (typeof WIDTHS)[number]; /** One of `accents`. Without it, everyone's own accent colour. */ color?: string }
export const SIDES = ['n', 'e', 's', 'w'] as const
export type Side = (typeof SIDES)[number]
/** Which side it leaves from and which it arrives at. Those from before 1.46 don't say, they take the sides that face each other. */
export interface Sides { out?: Side; in?: Side }
export interface Arrow extends Style, Sides { to: string; label?: string; /** From a collection to a Discord bot: the folder it posts from. */ folder?: FolderRef; /** Which of shared/wires.ts it does, if that's turned on, and for which chat. */ does?: string; chat?: number; /** A belt that carries no pictures. */ empty?: true }
export interface Link extends Arrow { id: string; from: string }

const KEY = 'arrow:'
export const MAX_LABEL = 60, MAX_ARROWS = 30
export const keyOf = (id: string) => KEY + id
export const PLAIN: Style = { shape: 'curve', line: 'solid', ends: 'end', tip: 'arrow', width: 'medium' }
const one = <T extends string>(list: readonly T[], v: unknown, or: T) => (list.includes(v as T) ? (v as T) : or)
/** Someone else may have written it, so nothing about it is taken for granted. */
export function toArrow(v: any): Arrow | null {
  if (!v || typeof v !== 'object' || typeof v.to !== 'string') return null
  const side = (s: unknown) => SIDES.find(x => x === s)
  const folder = toFolder(v.folder)
  return {
    to: v.to, ...(folder && { folder }), ...(typeof v.does === 'string' && /^[a-z]{2,20}$/.test(v.does) && { does: v.does }), ...(Number.isSafeInteger(v.chat) && v.chat > 0 && { chat: v.chat }), ...(v.empty === true && { empty: true as const }), ...(side(v.out) && { out: side(v.out) }), ...(side(v.in) && { in: side(v.in) }), shape: one(SHAPES, v.shape, PLAIN.shape), line: one(LINES, v.line, PLAIN.line), ends: one(ENDS, v.ends, PLAIN.ends), tip: one(TIPS, v.tip, PLAIN.tip), width: one(WIDTHS, v.width, PLAIN.width),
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

const out: Record<Side, Point> = { n: { x: 0, y: -1 }, e: { x: 1, y: 0 }, s: { x: 0, y: 1 }, w: { x: -1, y: 0 } }
export const THICK = { thin: 2, medium: 3, thick: 5 }, BELT = { thin: 16, medium: 24, thick: 34 }
/** Room between a block and the tip, and between arrows side by side. */
const AIR = 4, APART = 38
/** The sides that face each other. */
export function facing(a: Rect, b: Rect): [Side, Side] {
  const x = Math.max(b.x - a.x - a.w, a.x - b.x - b.w), y = Math.max(b.y - a.y - a.h, a.y - b.y - b.h)
  return x >= y ? (b.x + b.w / 2 >= a.x + a.w / 2 ? ['e', 'w'] : ['w', 'e']) : b.y + b.h / 2 >= a.y + a.h / 2 ? ['s', 'n'] : ['n', 's']
}
/** The side a point is at: the one it's past, or else the nearest. */
export function sideAt(r: Rect, p: Point): Side {
  const gaps: [Side, number][] = [['n', p.y - r.y], ['e', r.x + r.w - p.x], ['s', r.y + r.h - p.y], ['w', p.x - r.x]]
  return gaps.reduce((a, b) => (b[1] < a[1] ? b : a))[0]
}
export interface Route { id: string; d: string; /** Paths of the tips. */ tips: string[]; mid: Point }

/** All at once, as those at the same side of a block share it. */
export function routes(links: Link[], rects: Record<string, Rect>): Route[] {
  const sides = new Map<string, { id: string; end: 0 | 1; at: number }[]>(), ends = new Map<string, [Point, Point]>()
  const shown = links.filter(l => rects[l.from] && rects[l.to]).map(l => { const f = facing(rects[l.from], rects[l.to]); return { l, faces: [l.out ?? f[0], l.in ?? f[1]] as [Side, Side] } })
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
  return shown.map(({ l, faces }) => route(l, ends.get(l.id)!, faces, [rects[l.from], rects[l.to]]))
}

const n = (v: number) => Math.round(v * 10) / 10
const go = (p: Point, d: Point, by: number): Point => ({ x: p.x + d.x * by, y: p.y + d.y * by })
const at = (p: Point) => `${n(p.x)} ${n(p.y)}`
function route(l: Link, [from, to]: [Point, Point], faces: [Side, Side], rects: [Rect, Rect]): Route {
  const thick = THICK[l.width], long = l.tip === 'dot' ? thick * 2.6 : 7 + thick * 2
  const far = Math.hypot(to.x - from.x, to.y - from.y) || 1, line = { x: (to.x - from.x) / far, y: (to.y - from.y) / far }
  /** Away from the block, at both ends. */
  const away = faces.map((f, i) => {
    const s = i ? -1 : 1
    // A straight one that would leave through its own block steps out of it first.
    return l.shape === 'straight' && (line.x * out[f].x + line.y * out[f].y) * s > .25 ? { x: line.x * s, y: line.y * s } : out[f]
  })
  const tips: string[] = [], belt = l.line === 'belt', round = belt ? BELT[l.width] : 14
  /** How far it goes straight out of a side before it turns. */
  const step = belt ? round * 1.4 : 22
  const [a, b] = [from, to].map((p, i) => {
    // A belt has no tips and runs in under the edge, further if it does so at an angle.
    if (belt) return go(p, away[i], l.shape === 'straight' ? -round / 3 : -2)
    const start = go(p, away[i], AIR), tipped = l.ends === 'both' || l.ends === (i ? 'end' : 'start')
    if (!tipped) return start
    const base = go(start, away[i], long), across = { x: -away[i].y, y: away[i].x }, r = long / 2, c = go(start, away[i], r)
    tips.push(l.tip === 'dot' ? `M${n(c.x - r)} ${n(c.y)}a${n(r)} ${n(r)} 0 1 0 ${n(r * 2)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-r * 2)} 0z` : `M${at(start)}L${at(go(base, across, long * .52))}L${at(go(base, across, -long * .52))}z`)
    // Reaches into the tip a little, so there's no gap.
    return go(start, away[i], long - 1)
  })
  const half = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  if (l.shape === 'straight') {
    const turns = [a, ...(away[0] === out[faces[0]] ? [go(a, away[0], step)] : []), ...(away[1] === out[faces[1]] ? [go(b, away[1], step)] : []), b]
    return { id: l.id, tips, ...bent(turns, round) }
  }
  if (l.shape === 'curve') {
    // Enough of a bow to be seen where it leaves away from where it's going.
    const wrong = away.some((d, i) => (d.x * line.x + d.y * line.y) * (i ? -1 : 1) < .1)
    const k = Math.min(220, Math.max(wrong ? 80 : 0, Math.hypot(b.x - a.x, b.y - a.y) * .5)), c = go(a, away[0], k), e = go(b, away[1], k)
    return { id: l.id, d: `M${at(a)}C${at(c)} ${at(e)} ${at(b)}`, tips, mid: { x: (a.x + 3 * c.x + 3 * e.x + b.x) / 8, y: (a.y + 3 * c.y + 3 * e.y + b.y) / 8 } }
  }
  const flat = !!away[0].x, ahead = (b.x - a.x) * away[0].x + (b.y - a.y) * away[0].y
  // Sides that face each other: across in the middle. Even in a tight spot, as long as they were left to face each other.
  const facing = away[0].x === -away[1].x && away[0].y === -away[1].y && (ahead >= 0 || !(l.out || l.in))
  return { id: l.id, tips, ...bent(facing ? [a, ...(flat ? [{ x: half.x, y: a.y }, { x: half.x, y: b.y }] : [{ x: a.x, y: half.y }, { x: b.x, y: half.y }]), b] : around(a, b, away, rects, step), round) }
}

const len = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y)
/** A line with rounded turns, and its middle. */
function bent(all: Point[], round: number): { d: string; mid: Point } {
  const ps = all.filter((p, i) => !i || len(p, all[i - 1]) > .05), last = ps[ps.length - 1]
  let d = `M${at(ps[0])}`, left = ps.reduce((sum, p, i) => sum + (i ? len(ps[i - 1], p) : 0), 0) / 2, mid = last
  for (let i = 1; i < ps.length; i++) {
    const p = ps[i], from = ps[i - 1], l = len(from, p), next = ps[i + 1]
    if (left >= 0) { if (left <= l) mid = { x: from.x + (p.x - from.x) * left / l, y: from.y + (p.y - from.y) * left / l }; left -= l }
    if (!next) break
    const r = Math.min(round, l / 2, len(p, next) / 2), near = (t: Point) => go(p, { x: (t.x - p.x) / len(p, t), y: (t.y - p.y) / len(p, t) }, r)
    d += `L${at(near(from))}Q${at(p)} ${at(near(next))}`
  }
  return { d: `${d}L${at(last)}`, mid }
}
/** The shortest way with few turns around both blocks, along lines that leave them some room. */
function around(a: Point, b: Point, away: Point[], rects: [Rect, Rect], step: number): Point[] {
  const A = go(a, away[0], step), B = go(b, away[1], step), room = step - 1
  const uniq = (v: number[]) => [...new Set(v)].sort((p, q) => p - q)
  const xs = uniq([A.x, B.x, (A.x + B.x) / 2, ...rects.flatMap(r => [r.x - step, r.x + r.w + step])]), ys = uniq([A.y, B.y, (A.y + B.y) / 2, ...rects.flatMap(r => [r.y - step, r.y + r.h + step])])
  const hit = (p: Point, q: Point) => rects.some(r => Math.max(p.x, q.x) > r.x - room && Math.min(p.x, q.x) < r.x + r.w + room && Math.max(p.y, q.y) > r.y - room && Math.min(p.y, q.y) < r.y + r.h + room)
  interface Stop { i: number; j: number; d: number; cost: number; from: Stop | null }
  const moves = [[0, -1], [1, 0], [0, 1], [-1, 0]], way = (p: Point) => moves.findIndex(([x, y]) => x === Math.sign(p.x) && y === Math.sign(p.y))
  const best = new Map<number, number>(), open: Stop[] = [{ i: xs.indexOf(A.x), j: ys.indexOf(A.y), d: way(away[0]), cost: 0, from: null }], arrive = (way(away[1]) + 2) % 4
  while (open.length) {
    const s = open.splice(open.reduce((m, o, k) => (o.cost < open[m].cost ? k : m), 0), 1)[0], p = { x: xs[s.i], y: ys[s.j] }
    // The last turn, onto the side, is counted when it's got there.
    if (p.x === B.x && p.y === B.y) {
      if (s.d === arrive || s.d < 0) { const path = [b, B]; for (let t: Stop | null = s; t; t = t.from) path.push({ x: xs[t.i], y: ys[t.j] }); path.push(a); return straightened(path.reverse()) }
      if (s.d !== (arrive + 2) % 4) open.push({ ...s, d: -1, cost: s.cost + 50 })
      if (s.d < 0) continue
    }
    moves.forEach(([x, y], d) => {
      const i = s.i + x, j = s.j + y
      if (i < 0 || j < 0 || i >= xs.length || j >= ys.length || (d + 2) % 4 === s.d) return
      const q = { x: xs[i], y: ys[j] }, k = (i * 16 + j) * 4 + d, cost = s.cost + len(p, q) + (d === s.d ? 0 : 50)
      if (hit(p, q) || (best.get(k) ?? Infinity) <= cost) return
      best.set(k, cost); open.push({ i, j, d, cost, from: s })
    })
  }
  // Too close for that.
  return straightened([a, A, away[0].x ? { x: A.x, y: B.y } : { x: B.x, y: A.y }, B, b])
}
/** Without the points that aren't turns. */
function straightened(ps: Point[]) {
  const kept: Point[] = []
  for (const p of ps) {
    const q = kept.at(-1), o = kept.at(-2)
    if (q && len(p, q) < .05) continue
    if (o && q && ((o.x === q.x && q.x === p.x) || (o.y === q.y && q.y === p.y))) kept.pop()
    kept.push(p)
  }
  return kept
}
