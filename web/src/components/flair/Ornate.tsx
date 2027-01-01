/** The frames that are drawn rather than made of light: silk, a serpent, an astrolabe, and flowers. Each follows the edge, so its parts keep their size on any profile. */
import { useId, useMemo, type CSSProperties, type ReactNode } from 'react'
import { dice } from '../../lib/flair.ts'
import './ornate.css'

export type Size = { w: number; h: number; k: number; r: number }
type Spot = [x: number, y: number]
export const n1 = (n: number) => Math.round(n * 10) / 10
export const Art = ({ s, className, children }: { s: Size; className?: string; children: ReactNode }) => <svg className={className} viewBox={`0 0 ${s.w} ${s.h}`} aria-hidden>{children}</svg>
/** The same for something small: only as large as that is, so nothing empty has to be moved and faded. `box`: left, top, right, bottom. */
const Bit = ({ box, className, children }: { box: number[]; className?: string; children: ReactNode }) => { const x = Math.floor(box[0]), y = Math.floor(box[1]), w = Math.ceil(box[2]) - x, h = Math.ceil(box[3]) - y; return <svg className={`bit ${className ?? ''}`} viewBox={`${x} ${y} ${w} ${h}`} style={{ '--x': `${x}px`, '--y': `${y}px`, '--w': `${w}px`, '--h': `${h}px` } as CSSProperties} aria-hidden>{children}</svg> }
const TAU = Math.PI * 2, soft = (n: number) => { const x = Math.min(1, Math.max(0, n)); return x * x * (3 - 2 * x) }

/** Once around, clockwise from the left end of the top. `at(d, o)`: the point after `d` pixels, `o` outside of the edge. `out`: which way is out there. `corner(i)`: the middle of a corner, from the top right on. */
function edge({ w, h, r }: Size) {
  const a = w - 2 * r, b = h - 2 * r, q = r * Math.PI / 2, long = 2 * (a + b) + 4 * q
  const sides = [[a, r, 0, w - r, r], [b, w, r, w - r, h - r], [a, w - r, h, r, h - r], [b, 0, h - r, r, r]]
  const look = (d: number): [number, number, number] => {
    d = ((d % long) + long) % long
    for (const [i, [side, x, y, cx, cy]] of sides.entries()) {
      const way = i * Math.PI / 2
      if (d <= side) return [x + Math.cos(way) * d, y + Math.sin(way) * d, way - Math.PI / 2]
      if ((d -= side) <= q) { const o = way - Math.PI / 2 + d / r; return [cx + Math.cos(o) * r, cy + Math.sin(o) * r, o] }
      d -= q
    }
    return [r, 0, -Math.PI / 2]
  }
  return { long, out: (d: number) => look(d)[2], at: (d: number, o = 0): Spot => { const [x, y, n] = look(d); return [x + Math.cos(n) * o, y + Math.sin(n) * o] }, corner: (i: number) => [a, a + q + b, 2 * a + 2 * q + b, 2 * (a + b) + 3 * q][i] + q / 2 }
}
const pt = ([x, y]: Spot) => `${n1(x)} ${n1(y)}`
/** A soft line through points. */
function flow(p: Spot[], closed = false) {
  const mid = (i: number): Spot => { const a = p[i], b = p[(i + 1) % p.length]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }
  let d = `M${pt(closed ? mid(p.length - 1) : p[0])}`
  for (let i = closed ? 0 : 1; i < p.length - (closed ? 0 : 1); i++) d += `Q${pt(p[i])} ${pt(mid(i))}`
  return d + (closed ? 'Z' : `L${pt(p[p.length - 1])}`)
}
const range = (n: number) => Array.from({ length: n }, (_, i) => i)
/** From places around a middle, turned and moved to where they belong. */
const placed = (x: number, y: number, turn: number, k: number) => (a: number, b: number) => `${n1(x + (a * Math.cos(turn) - b * Math.sin(turn)) * k)} ${n1(y + (a * Math.sin(turn) + b * Math.cos(turn)) * k)}`
/** Light that wanders around behind a stencil. On whole profiles only along the edges: the large empty middle would cost more than all the rest. */
const Lit = ({ s, d, width, fill, className = '' }: { s: Size; d: string; width?: number; fill?: boolean; className?: string }) => {
  const m = 30 * s.k, mask = useMemo(() => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-m} ${-m} ${s.w + 2 * m} ${s.h + 2 * m}"><path d="${d}" fill="${fill ? '#000' : 'none'}" stroke="${fill ? 'none' : '#000'}" stroke-width="${width ?? 1}"/></svg>`)}")`, [d, s.w, s.h])
  const W = s.w + 2 * m, H = s.h + 2 * m, deep = Math.ceil(m + 28 * s.k), strips = s.w > 300 && H > 3 * deep ? [[0, 0, W, deep], [0, H - deep, W, deep], [0, deep, deep, H - 2 * deep], [W - deep, deep, deep, H - 2 * deep]] : [[0, 0, W, H]], size = `${W}px ${H}px`
  return <>{strips.map(([x, y, w, h], i) => { const at = `${-x}px ${-y}px`; return <v-box key={i} className={`lit ${className}`} style={{ inset: 'auto', left: x - m, top: y - m, width: w, height: h, maskImage: mask, WebkitMaskImage: mask, maskSize: size, WebkitMaskSize: size, maskPosition: at, WebkitMaskPosition: at }}><v-box style={{ inset: 'auto', left: -x, top: -y, width: W, height: H }}><v-box className="fr-sky" /></v-box></v-box> })}</>
}

/** Two ribbons of fine threads that fold over each other. */
export function Silk(s: Size) {
  const { sheets, threads } = useMemo(() => {
    const e = edge(s), { k } = s, n = Math.max(40, Math.round(e.long / Math.max(4, 9 * k))), folds = Math.max(3, Math.round(e.long / (250 * k))), many = k < .5 ? 6 : 11
    const thread = (b: number, u: number) => flow(range(n).map(i => {
      const t = i / n * TAU, wide = 11 + 5 * Math.sin(t * 2 + 1 + b * 2.4)
      return e.at(i / n * e.long, k * (5.5 + 2.5 * Math.sin(t * 3 + b * 3) + wide * Math.sin(t * folds + b * 1.9 + .9 * Math.sin(t * 2 + b) + u * 1.15)))
    }), true)
    return { sheets: [0, 1].map(b => thread(b, -1) + thread(b, 1)), threads: [0, 1].map(b => range(many).map(i => thread(b, i / (many - 1) * 2 - 1)).join('')) }
  }, [s.w, s.h, s.k])
  return <><Art s={s}>{sheets.map((d, i) => <path key={i} className={`sheet n${i}`} d={d} />)}{threads.map((d, i) => <path key={i} className={`thread n${i}`} d={d} />)}</Art><Lit s={s} d={threads[0]} width={1.5 * Math.max(.6, s.k)} /><Lit s={s} d={threads[1]} width={1.5 * Math.max(.6, s.k)} className="back" /></>
}

/** A serpent around the whole profile, biting its own tail. */
export function Ouroboros(s: Size) {
  const g = useMemo(() => {
    const e = edge(s), { k } = s, top = s.w - 2 * s.r, from = Math.min(top * .7, top - 30 * k), long = e.long - 6 * k, waves = Math.max(4, Math.round(long / (190 * k)))
    const half = (t: number) => k * (2.1 + 6.3 * soft(t / .36) ** .8 - 1.2 * soft((t - .93) / .07)), mid = (t: number) => k * (1.5 + 3.6 * Math.sin(t * waves * TAU) * soft(t / .05) * soft((1 - t) / .05))
    /** `v` goes across: -1 is the belly, 1 the back. */
    const on = (d: number, v: number) => { const t = Math.min(1, Math.max(0, d / long)); return e.at(from + d, mid(t) + half(t) * v) }
    const n = Math.round(long / Math.max(3, 7 * k)), band = (a: number, b: number) => `${flow(range(n + 1).map(i => on(i / n * long, a)))}L${flow(range(n + 1).map(i => on(long - i / n * long, b))).slice(1)}Z`
    let scales = '', shine = '', spines = '', ribs = ''
    for (let d = 10 * k, i = 0; d < long - 3 * k; i++) {
      const z = half(d / long), step = Math.max(2.2, z * .78)
      for (const v of i % 2 ? [-.16, .5] : [.17, .83]) {
        const tip = on(d - step * 1.25, v), one = `M${pt(on(d + step * .35, v - .34))}Q${pt(on(d - step * .7, v - .36))} ${pt(tip)}Q${pt(on(d - step * .7, v + .36))} ${pt(on(d + step * .35, Math.min(1, v + .34)))}`
        scales += one; if ((i * 7 + (v > .4 ? 3 : 0)) % 5 < 2) shine += one + 'Z'
      }
      ribs += `M${pt(on(d, -1))}L${pt(on(d - step * .3, -.5))}`
      if (i % 2 === 0 && d > 30 * k) spines += `M${pt(on(d - step * .9, .9))}Q${pt(on(d - step * .9, 1.35))} ${pt(on(d - step * 1.9, 1 + .75 * Math.min(1, d / long * 3)))}Q${pt(on(d + step * .1, 1.5))} ${pt(on(d + step * .9, .9))}Z`
      d += step
    }
    const [x, y] = e.at(from, k * 1.5)
    return { body: band(-1, 1), belly: band(-1, -.5), shade: band(.62, 1), gloss: band(.12, .34), scales, shine, spines, ribs, head: `translate(${n1(x - 9 * k)} ${n1(y - k)}) scale(${n1(16.5 * k) / 10})`, face: [x - 64 * k, y - 38 * k, x + 42 * k, y + 22 * k], eyes: [x - 14 * k, y - 20 * k, x + 20 * k, y + 8 * k] }
  }, [s.w, s.h, s.k])
  return <>
    <Art s={s}>
      <path className="t-deep rim" d={g.spines} />
      <path className="jaw rim" transform={g.head} d="M-9 5.5C-4 8.5 4 9.6 11 9.3C17 9 22 8.4 24.5 5.4C17 6.4 10 5 4 1.5L-6 0Z" />
      <path className="t-main rim" d={g.body} /><path className="belly" d={g.belly} /><path className="ribs" d={g.ribs} /><path className="shade" d={g.shade} /><path className="gloss" d={g.gloss} /><path className="scales" d={g.scales} />
    </Art>
    <Lit s={s} d={g.shine} fill />
    <Bit box={g.face}><g transform={g.head}>
      <path className="horn rim" d="M-1 -9C-8 -12 -15 -19 -28 -18C-20 -15 -16 -9 -7 -4Z" /><path className="t-deep rim" d="M-4 -5C-9 -9 -13 -12 -20 -13C-16 -9 -15 -7 -14 -5.5C-18 -5 -21 -4 -25 -1C-20 -1 -17 0 -14.5 1.5C-17 4 -18.5 6.5 -19 10C-15 7.5 -11 6.8 -5 6Z" />
      <path className="t-main rim" d="M-10 -5.5C-6 -8 -3 -10.5 2 -11C7 -11.5 10 -8.5 15 -7.5C19 -7 21 -8.5 24 -6.5C27.5 -4.5 28.5 -1.5 27.5 2C26.5 .5 25 .3 23 .8C16 2.2 10 1.5 4 2C2 5 -3 7 -10 6.5C-7 2 -7 -1 -10 -5.5Z" />
      <path className="gloss" d="M0 -9.5C6 -10.5 9 -7.5 15 -6C19 -5.3 21 -6.7 23.5 -5C19 -4 13 -4 8 -6C5 -7.3 3 -8.3 0 -9.5Z" />
      <path className="fang rim" d="M22 .8L21.6 6.4L19.4 1.3ZM16.4 1.7L15.6 5L14 1.8Z" /><path className="t-void" d="M24 -4.4C25.4 -4.6 26 -3.8 25.8 -3C25 -3.4 24.4 -3.6 24 -4.4Z" />
      <path className="t-void" d="M1.2 -7.6C6 -8.6 10.8 -6 12.4 -2.6C8 -1 3 -2.2 1.2 -7.6Z" />
    </g></Bit>
    <Bit box={g.eyes} className="eye"><g transform={g.head}><path className="iris" d="M2.7 -6.6C6.2 -7.2 9.6 -5.3 11 -3.2C7.6 -2.1 4.2 -3 2.7 -6.6Z" /><path className="t-void" d="M6.9 -6.6Q7.9 -4.6 7.2 -2.5Q6 -4.5 6.9 -6.6Z" /></g></Bit>
  </>
}

/** How much of each moon is lit, from a new one to full and back. */
const MOONS = [.14, .5, .84, 1, .84, .5, .14]
const moon = (x: number, y: number, r: number, lit: number, waning: boolean) => { const p = (n: number) => `${n1(x)} ${n1(y + n * r)}`, side = waning ? 0 : 1; return `M${p(-1)}A${n1(r)} ${n1(r)} 0 0 ${side} ${p(1)}A${n1(r * Math.abs(1 - 2 * lit))} ${n1(r)} 0 0 ${lit < .5 ? 1 - side : side} ${p(-1)}Z` }
/** Lines from `a` to `b` around a middle, every `each`-th one longer. */
const spokes = (n: number, a: number, b: number, each = 0, more = 0) => range(n).map(i => { const o = i / n * TAU, c = Math.cos(o), v = Math.sin(o), to = each && i % each === 0 ? b + more : b; return `M${n1(c * a)} ${n1(v * a)}L${n1(c * to)} ${n1(v * to)}` }).join('')
/** Pointed rays, one half of each in the light. */
const rays = (n: number, a: number, b: number, wide: number, turn = 0) => [1, -1].map(side => range(n).map(i => { const o = i / n * TAU + turn, p = (q: number, l: number) => `${n1(Math.cos(q) * l)} ${n1(Math.sin(q) * l)}`; return `M${p(o, a * .4)}L${p(o + wide * side, a)}L${p(o, b)}Z` }).join(''))
const ROSE = [...rays(4, 4.2, 15, .78), ...rays(4, 3.6, 9.5, .6, Math.PI / 4)], SUN = [...rays(8, 7.5, 17, .24), ...rays(8, 7.5, 12.5, .2, Math.PI / 8)]
/** An instrument for reading the sky: a scale around the edge, dials at the corners, the moon above and the sun below. */
export function Astrolabe(s: Size) {
  const { rails, ticks, marks, moons, discs, dials, sun } = useMemo(() => {
    const e = edge(s), { k } = s, n = Math.round(e.long / Math.max(2.6, 6 * k) / 5) * 5, top = s.w / 2, gap = Math.min(22 * k, (s.w - 50 * k) / 7), dials = range(4).map(i => e.at(e.corner(i), 1.5 * k)), free = (x: number, y: number) => dials.every(d => Math.hypot(x - d[0], y - d[1]) > 27 * k) && !(y < s.r / 2 && Math.abs(x - top) < gap * 3.6) && !(y > s.h - s.r / 2 && Math.abs(x - top) < 24 * k)
    let ticks = '', marks = ''
    for (let i = 0; i < n; i++) { const d = i / n * e.long, a = e.at(d, -2.5 * k); if (!free(...a)) continue; const one = `M${pt(a)}L${pt(e.at(d, (i % 5 ? 1.5 : 7) * k))}`; if (i % 5) ticks += one; else marks += one }
    const rail = (o: number) => { const r = s.r + o; return `M${n1(s.r)} ${n1(-o)}H${n1(s.w - s.r)}A${n1(r)} ${n1(r)} 0 0 1 ${n1(s.w + o)} ${n1(s.r)}V${n1(s.h - s.r)}A${n1(r)} ${n1(r)} 0 0 1 ${n1(s.w - s.r)} ${n1(s.h + o)}H${n1(s.r)}A${n1(r)} ${n1(r)} 0 0 1 ${n1(-o)} ${n1(s.h - s.r)}V${n1(s.r)}A${n1(r)} ${n1(r)} 0 0 1 ${n1(s.r)} ${n1(-o)}Z` }
    const at = MOONS.map((lit, i) => [top + (i - 3) * gap, -2.2 * k, gap * (i === 3 ? .5 : .36 - Math.abs(i - 3) * .025), lit, i > 3] as const)
    return { rails: [rail(7 * k), rail(-2.5 * k)], ticks, marks, moons: at.map(m => moon(...m)), discs: at, dials, sun: [top, s.h + 2 * k] as Spot }
  }, [s.w, s.h, s.k])
  const wheel = ([x, y]: Spot, children: ReactNode, i?: number, k = s.k * 1.2) => <v-box key={i} className="dial" style={{ inset: 'auto', left: x - 26 * k, top: y - 26 * k, width: 52 * k, height: 52 * k }}>{children}</v-box>
  const turning = (className: string, children: ReactNode) => <svg className={className} viewBox="-26 -26 52 52" aria-hidden>{children}</svg>
  const halves = (d: string[]) => d.map((p, i) => <path key={i} className={i % 2 ? 't-deep' : i > 1 ? 't-main' : 't-light'} d={p} />)
  return <>
    <Art s={s}><path className="band" d={rails.join('')} /><path className="rail" d={rails[0]} /><path className="rail fine" d={rails[1]} /><path className="ticks" d={ticks} /><path className="marks" d={marks} />
      {discs.map(([x, y, r], i) => <circle key={i} className="plate" cx={x} cy={y} r={r + 2 * s.k} />)}{dials.map(([x, y], i) => <circle key={i} className="plate" cx={x} cy={y} r={25 * s.k} />)}</Art>
    <Lit s={s} d={marks + ticks} width={1.6 * Math.max(.6, s.k)} />
    {moons.map((d, i) => { const [x, y, r] = discs[i]; return <Bit key={i} box={[x - r - 1, y - r - 1, x + r + 1, y + r + 1]} className={`moon n${i}`}><path className="t-light" d={d} /></Bit> })}
    {dials.map((d, i) => wheel(d, <>
      {turning(`ring n${i}`, <><circle className="rail" r="18.6" /><path className="marks" d={spokes(36, 15.6, 17, 3, 1.6)} /><circle className="t-light" cx="18.6" r="2.3" /><circle className="t-main" cx="-18.6" r="1.5" /></>)}
      {turning(`rose n${i}`, halves(ROSE))}</>, i))}
    {wheel(sun, <>{turning('sun', halves(SUN))}{turning('core', <><circle className="plate" r="7.4" /><circle className="t-light" r="4.2" /></>)}</>)}
  </>
}

/** A ring of petals: how many, how long, how wide, and turned how far. */
const petals = (n: number, long: number, wide: number, turn: number) => range(n).map(i => { const p = placed(0, 0, (i / n + turn) * TAU, 1); return `M0 0C${p(long * .3, wide)} ${p(long * .78, wide * .95)} ${p(long, 0)}C${p(long * .78, -wide * .95)} ${p(long * .3, -wide)} 0 0Z` }).join('')
const veins = (n: number, a: number, b: number, turn: number) => range(n).map(i => { const p = placed(0, 0, (i / n + turn) * TAU, 1); return `M${p(a, 0)}L${p(b, 0)}` }).join('')
const LAYERS: [number, number, number, number][] = [[7, 27, 9.5, 0], [7, 21.5, 7.6, 1 / 14], [6, 14.5, 5.4, .03]]
/** Vines that grow from two corners, with flowers that only open at night. */
export function Nightbloom(s: Size) {
  const id = useId(), g = useMemo(() => {
    const e = edge(s), { k } = s, rnd = dice(11), blooms: [number, number, number, number][] = [], dust: Spot[] = []
    let stems = '', thin = '', light = '', dark = '', ribs = '', buds = '', cups = ''
    const leaf = (x: number, y: number, turn: number, size: number, bend: number) => { const p = placed(x, y, turn, size * k); light += `M${p(0, 0)}C${p(.25, -.34)} ${p(.7, -.3)} ${p(1, bend)}Q${p(.55, bend * .1)} ${p(0, 0)}Z`; dark += `M${p(0, 0)}C${p(.2, .32)} ${p(.66, .34)} ${p(1, bend)}Q${p(.55, bend * .1)} ${p(0, 0)}Z`; ribs += `M${p(0, 0)}Q${p(.55, bend * .1)} ${p(.9, bend * .8)}` }
    const grow = (start: number, way: 1 | -1, long: number, big: boolean) => {
      const wave = 64 * k, off = (d: number, side = 1) => k * (1.5 + side * 4.6 * Math.sin(d / wave * TAU)) * soft(d / (24 * k)), n = Math.max(6, Math.round(long / Math.max(3, 8 * k)))
      const vine = (side: number, to: number) => range(n + 1).map(i => { const d = i / n * to; return e.at(start + way * d, off(d, side)) })
      // It ends in a curl that turns outwards.
      const end = e.at(start + way * long, off(long)), turn = e.out(start + way * long) + way * Math.PI / 2, tip = range(15).map((i): Spot => { const p = i / 14, q = -way * p * 4.9, r = 9 * k * (1 - p * .72), o = turn - way * Math.PI / 2; return [end[0] + Math.cos(o) * 9 * k + Math.cos(o + Math.PI + q * -1) * r, end[1] + Math.sin(o) * 9 * k + Math.sin(o + Math.PI + q * -1) * r] })
      stems += flow(vine(1, long)) + flow([end, ...tip]); thin += flow(vine(-1, long * .86))
      for (let d = 27 * k, i = 0; d < long - 8 * k; i++) {
        const left = 1 - d / long, out = i % 2 ? 1 : -1, size = (10 + 11 * left + rnd() * 3) * (out < 0 ? .78 : 1), ahead = e.out(start + way * d) + way * Math.PI / 2
        leaf(...e.at(start + way * d, off(d)), ahead - way * out * (.62 + rnd() * .3), size, way * out * .16)
        if (i % 7 === 4) { const [x, y] = e.at(start + way * d, off(d)), o = ahead - way * .95, p = placed(x, y, o, k * (.75 + left * .4)); thin += `M${p(0, 0)}Q${p(7, way * 2)} ${p(13, 0)}`; cups += `M${p(11, 0)}C${p(13, -4.5)} ${p(18, -4)} ${p(20, -1.5)}L${p(17, 0)}L${p(20, 1.5)}C${p(18, 4)} ${p(13, 4.5)} ${p(11, 0)}Z`; buds += `M${p(13, 0)}C${p(15, -5)} ${p(21, -4)} ${p(26, 0)}C${p(21, 4)} ${p(15, 5)} ${p(13, 0)}Z` }
        if (big && i % 11 === 9 && left > .12) blooms.push([...e.at(start + way * (d + 7 * k), 3 * k), .42 + left * .26, rnd()])
        if (i % 4 === 1) dust.push(e.at(start + way * d, (10 + rnd() * 12) * k))
        d += (11 + 6 * left) * k
      }
    }
    for (const [i, big] of [[2, true], [0, false]] as const) { const c = e.corner(i), at = e.at(c, 2 * k), o = e.out(c); for (const way of [1, -1] as const) { grow(c, way, (e.long / 2 - 24 * k) * (big ? .59 : .41), big); for (const a of [.5, 1.05, 1.7]) leaf(...at, o + way * a, big ? 42 : 36, way * .12) } blooms.unshift([...at, big ? 1.18 : 1, i * .2]) }
    return { stems, thin, light, dark, ribs, buds, cups, blooms, dust }
  }, [s.w, s.h, s.k])
  return <>
    <Art s={s}><path className="stem thin" d={g.thin} /><path className="stem" d={g.stems} /><path className="leaf-b" d={g.dark} /><path className="leaf-a" d={g.light} /><path className="rib" d={g.ribs} /><path className="t-light" d={g.buds} /><path className="leaf-b" d={g.cups} /></Art>
    {g.blooms.map(([x, y, size, turn], i) => <v-box key={i} className={`bloom n${i % 3}`} style={{ inset: 'auto', left: x - 30 * s.k * size, top: y - 30 * s.k * size, width: 60 * s.k * size, height: 60 * s.k * size, rotate: `${n1(turn * 360)}deg` }}>
      {LAYERS.map((l, j) => <svg key={j} className={`petals l${j}`} viewBox="-30 -30 60 60" aria-hidden>
        <radialGradient id={`${id}${i}${j}`} gradientUnits="userSpaceOnUse" cx="0" cy="0" r={l[1]}><stop offset=".12" className={j === 2 ? 's-main' : 's-void'} /><stop offset=".62" className={j ? 's-main' : 's-deep'} /><stop offset="1" className={j ? 's-light' : 's-main'} /></radialGradient>
        <path fill={`url(#${id}${i}${j})`} className="petal" d={petals(...l)} /><path className="vein" d={veins(l[0], l[1] * .3, l[1] * .8, l[3])} /></svg>)}
      <svg className="heart" viewBox="-30 -30 60 60" aria-hidden><circle className="t-void" r="3.6" /><path className="stamen" d={spokes(9, 2, 6.2)} />{range(9).map(q => <circle key={q} className="grain" r="1.15" cx={n1(Math.cos(q / 9 * TAU) * 6.6)} cy={n1(Math.sin(q / 9 * TAU) * 6.6)} />)}</svg>
    </v-box>)}
    {g.dust.map(([x, y], i) => <v-box key={i} className="mote" style={{ inset: 'auto', left: x, top: y, animationDelay: `${-i * 1.37 % 6}s` }} />)}
  </>
}
