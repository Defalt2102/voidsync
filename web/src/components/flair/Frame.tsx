/** The frame around a profile. It measures what it's around, so lines and stars keep their size on any. */
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Kind } from '../../../../shared/flair.ts'
import { dice, tones, useSeen } from '../../lib/flair.ts'
import './Deco.tsx'
import { Art, Astrolabe, n1, Nightbloom, Ouroboros, Silk, type Size } from './Ornate.tsx'

/** Points along the edge, `step` apart, and which way is out. */
function around({ w, h, k, r }: Size, step: number, seed: number, off: number) {
  const rnd = dice(seed), out: [number, number][] = [], c = r * .3
  const side = (x1: number, y1: number, x2: number, y2: number) => { const long = Math.hypot(x2 - x1, y2 - y1), n = Math.max(1, Math.round(long / step)), nx = (y2 - y1) / long, ny = -(x2 - x1) / long; for (let i = 0; i < n; i++) { const t = (i + (i ? (rnd() - .5) * .6 : 0)) / n, o = (rnd() - .5) * 2 * off * k; out.push([n1(x1 + (x2 - x1) * t + nx * o), n1(y1 + (y2 - y1) * t + ny * o)]) } }
  side(r, 0, w - r, 0); side(w - r, 0, w - c, c); side(w - c, c, w, r); side(w, r, w, h - r); side(w, h - r, w - c, h - c); side(w - c, h - c, w - r, h); side(w - r, h, r, h); side(r, h, c, h - c); side(c, h - c, 0, h - r); side(0, h - r, 0, r); side(0, r, c, c); side(c, c, r, 0)
  return out
}
const line = (p: [number, number][]) => `M${p.map(q => q.join(' ')).join('L')}Z`
const star = (x: number, y: number, s: number) => { const i = s * .2; return `M${n1(x)} ${n1(y - s)}L${n1(x + i)} ${n1(y - i)}L${n1(x + s)} ${n1(y)}L${n1(x + i)} ${n1(y + i)}L${n1(x)} ${n1(y + s)}L${n1(x - i)} ${n1(y + i)}L${n1(x - s)} ${n1(y)}L${n1(x - i)} ${n1(y - i)}Z` }

function Constellation(s: Size) {
  const { lines, stars } = useMemo(() => { const p = around(s, Math.max(9, 62 * s.k), 7, 5), rnd = dice(3), stars = ['', '', '']; p.forEach(([x, y], i) => { stars[i % 3] += star(x, y, (i % 4 ? 3.5 + rnd() * 3 : 9 + rnd() * 4) * s.k) }); return { lines: line(p), stars } }, [s.w, s.h, s.k])
  return <><Art s={s}><path className="links" d={lines} /></Art>{stars.map((d, i) => <Art key={i} s={s} className={`tw n${i}`}><path className="stars" d={d} /></Art>)}</>
}
/** Clusters at the corners, pointing out and along the edges: angle from the corner's diagonal, distance, length, width. */
const CLUSTER = [[0, 0, 34, 11], [-34, 5, 27, 9], [34, 5, 27, 9], [-62, 15, 21, 8], [62, 15, 21, 8], [-79, 32, 15, 6], [79, 32, 15, 6], [-85, 50, 9, 4], [85, 50, 9, 4]]
function Crystal(s: Size) {
  const { light, dark, edge } = useMemo(() => {
    let dark = ''; const light = ['', '']
    for (const [i, [x, y, dx, dy]] of [[0, 0, -1, -1], [s.w, 0, 1, -1], [s.w, s.h, 1, 1], [0, s.h, -1, 1]].entries()) for (const [j, [turn, far, long, wide]] of CLUSTER.entries()) {
      // Those further along stand on the edge and lean outwards.
      const a = Math.atan2(dy, dx) + turn * Math.PI / 180, b = Math.atan2(dy, dx) + turn * .72 * Math.PI / 180, sx = x - dx * 5 * s.k + Math.cos(a) * 0 + (Math.abs(turn) > 1 ? (Math.abs(Math.cos(a)) > Math.abs(Math.sin(a)) ? Math.sign(Math.cos(a)) * far * s.k * -1 : 0) : 0), sy = y - dy * 5 * s.k + (Math.abs(turn) > 1 ? (Math.abs(Math.cos(a)) > Math.abs(Math.sin(a)) ? 0 : Math.sign(Math.sin(a)) * far * s.k * -1) : 0)
      const ux = Math.cos(b), uy = Math.sin(b), l = long * 1.35 * s.k, w = wide * 1.35 * s.k / 2, at = (t: number, o: number) => `${n1(sx + ux * l * t - uy * w * o)} ${n1(sy + uy * l * t + ux * w * o)}`
      light[(i + j) % 2] += `M${at(-.25, 0)}L${at(.5, 1)}L${at(1, 0)}Z`; dark += `M${at(-.25, 0)}L${at(.5, -1)}L${at(1, 0)}Z`
    }
    return { light, dark, edge: `M${s.r} 0H${s.w - s.r}M${s.w} ${s.r}V${s.h - s.r}M${s.w - s.r} ${s.h}H${s.r}M0 ${s.h - s.r}V${s.r}` }
  }, [s.w, s.h, s.k])
  return <><Art s={s} className="grow"><path className="edge" d={edge} /><path className="t-deep" d={dark} /><path className="t-main" d={light.join('')} /></Art>{light.map((d, i) => <Art key={i} s={s} className={`glint n${i}`}><path className="t-light" d={d} /></Art>)}</>
}
function Static(s: Size) {
  const bolts = useMemo(() => [5, 17, 29].map(seed => line(around(s, Math.max(5, 17 * s.k), seed, 5.5))), [s.w, s.h, s.k])
  return <>{bolts.map((d, i) => <Art key={i} s={s} className={`tw n${i}`}><path className="bolt aura" d={d} /><path className="bolt core" d={d} /></Art>)}</>
}
const DRAWN: Record<Kind<'frame'>, (s: Size) => ReactNode> = {
  comet: () => <><v-box className="fr-line" /><v-box className="fr-ring wide"><v-box className="fr-sky" /></v-box><v-box className="fr-ring"><v-box className="fr-sky" /></v-box></>,
  plasma: () => <><v-box className="fr-glow" /><v-box className="fr-ring"><v-box className="fr-sky" /><v-box className="fr-sky back" /></v-box></>,
  constellation: Constellation, crystal: Crystal, static: Static,
  silk: Silk, ouroboros: Ouroboros, astrolabe: Astrolabe, nightbloom: Nightbloom,
}
/** These stand out the most, so they get finer on a whole profile as narrow as a phone. They move slowly (lib/slow.ts). */
const FINER = new Set<string>(['silk', 'ouroboros', 'astrolabe', 'nightbloom'])
/** Goes into something with `position: relative` and corners of `r` pixels. `k` is its size, 1 as usual. */
export default function Frame({ kind, color, k: full = 1, r = 20 }: { kind: Kind<'frame'>; color: string; k?: number; r?: number }) {
  const ref = useRef<HTMLElement>(null), [size, setSize] = useState<Size | null>(null), Drawn = DRAWN[kind], k = full === 1 && size && size.w < 500 && FINER.has(kind) ? .7 : full
  useSeen(ref, size && kind)
  useLayoutEffect(() => {
    // Without what an animation around it does to its size.
    const look = () => { const e = ref.current!; if (e.offsetWidth) setSize(s => (s?.w === e.offsetWidth && s.h === e.offsetHeight ? s : { w: e.offsetWidth, h: e.offsetHeight, k, r: r + 6 * k })) }, o = new ResizeObserver(look)
    look(); o.observe(ref.current!); return () => o.disconnect()
  }, [k, r])
  return <v-box ref={ref} className={`pframe fr-${kind}${FINER.has(kind) ? ' slow' : ''}`} style={{ ...tones(color), '--k': k, '--r': `${r}px`, '--d': `${Math.ceil(Math.hypot(size?.w ?? 0, size?.h ?? 0)) + 4}px` } as object}>{size && <Drawn {...size} />}</v-box>
}
