/** The decoration around someone's picture. Each layer is an element of its own that's only turned, moved and faded, so it costs next to nothing. */
import { useId, useRef, type ReactNode } from 'react'
import type { Kind } from '../../../../shared/flair.ts'
import { dice, tones, useSeen } from '../../lib/flair.ts'
import './flair.css'

// Elements without a meaning, which the selectors of other parts (`span`, `i`) don't reach.
declare module 'react' { namespace JSX { interface IntrinsicElements { 'v-box': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> } } }

// The picture is a circle with a radius of 42 around the middle of 120 × 120.
const Art = ({ className, children }: { className: string; children: ReactNode }) => <svg className={className} viewBox="0 0 120 120" aria-hidden>{children}</svg>
const round = (n: number) => Math.round(n * 10) / 10, at = (deg: number, r: number) => { const a = (deg - 90) * Math.PI / 180; return [round(60 + Math.cos(a) * r), round(60 + Math.sin(a) * r)] }

/** Tongues of fire all around, long at the top and short below. */
function flames(seed: number, n: number, size: number) {
  const rnd = dice(seed); let d = ''
  for (let i = 0; i < n; i++) {
    const deg = (i + rnd() * .6) * 360 / n, up = (Math.cos(deg * Math.PI / 180) + 1) / 2, long = (5 + up * 17 * (.55 + rnd() * .6)) * size, wide = 6.5 + rnd() * 3.5
    const [ax, ay] = at(deg - wide, 43), [bx, by] = at(deg + wide, 43), [ox, oy] = at(deg, 44 + long * .5), tip = [ox + (rnd() - .5) * 7, oy - long * .62], lean = (rnd() - .5) * 8
    d += `M${ax} ${ay}Q${round(ax + (ox - 60) * .12 + lean)} ${round(ay - long * .35)} ${round(tip[0])} ${round(tip[1])}Q${round(bx + (ox - 60) * .1 + lean)} ${round(by - long * .2)} ${bx} ${by}Z`
  }
  return d
}
const FIRE = [flames(4, 24, 1.2), flames(11, 25, .95), flames(23, 21, .66)]

/** Crystals like a laurel, open at the top: where, how long, how wide. */
const CRYSTALS = [[180, 8, 4], [158, 9, 4], [203, 9, 4], [136, 16, 5.5], [225, 16, 5.5], [113, 12, 4], [248, 13, 4.2], [92, 15, 4.4], [270, 11, 3.8], [72, 9, 3], [290, 10, 3.2]]
function crystal([deg, l, w]: number[]) {
  const long = l * 1.25, wide = w * 1.75
  const [bx, by] = at(deg, 43), [tx, ty] = at(deg, 43 + long), [mx, my] = at(deg, 43 + long * .62), nx = (ty - by) / long * wide / 2, ny = -(tx - bx) / long * wide / 2, p = (x: number, y: number) => `${round(x)} ${round(y)}`
  return { light: `M${p(bx, by)}L${p(mx + nx, my + ny)}L${p(tx, ty)}Z`, dark: `M${p(bx, by)}L${p(mx - nx, my - ny)}L${p(tx, ty)}Z` }
}
const Crystals = ({ from }: { from: number }) => <>{CRYSTALS.filter((_, i) => i % 2 === from).map((c, i) => { const s = crystal(c); return <g key={i}><path d={s.dark} className="t-deep" /><path d={s.light} className="t-main" /></g> })}</>

const DRAWN: Record<Kind<'deco'>, (p: { id: string }) => ReactNode> = {
  horizon: () => <>
    <v-box className="hz-ring" />
    <v-box className="hz-disks"><v-box className="hz-tilt"><v-box className="hz-flat"><v-box className="hz-disk" /></v-box></v-box></v-box>
  </>,
  moons: () => <>{[0, 1, 2].map(i => <v-box key={i} className={`mo-path m${i}`}><v-box className="mo-tail" /><v-box className="mo-moon" /></v-box>)}</>,
  flames: ({ id }) => <>{FIRE.map((d, i) => <Art key={i} className={`fl-${i}`}>
    <defs><radialGradient id={id + i} gradientUnits="userSpaceOnUse" cx="60" cy="60" r="66"><stop offset=".6" className={i === 2 ? 's-light' : 's-deep'} /><stop offset=".76" className={i === 2 ? 's-light' : 's-main'} /><stop offset="1" className={i ? 's-light' : 's-main'} stopOpacity={.25} /></radialGradient></defs>
    <path d={d} fill={`url(#${id + i})`} /></Art>)}</>,
  shards: () => <>
    <Art className="sh-a"><Crystals from={0} /></Art><Art className="sh-b"><Crystals from={1} /></Art>
    <Art className="sh-glint"><path d={CRYSTALS.map(c => crystal(c).light).join('')} className="t-light" /></Art>
  </>,
  // Something small from the void, sitting on the picture.
  voidling: () => <>
    <Art className="vo-tail"><path d="M73 17C90 13 101 24 99 38C98 47 104 50 108 45" /></Art>
    <Art className="vo-body"><path d="M44 22C41 13 43 8 45 6L43 -8L54 0Q60 -2 66 0L77 -8L75 6C77 8 79 13 76 22Q60 27 44 22Z" /><path className="in" d="M46 3L45.5 -3L50 .5ZM74 3L74.5 -3L70 .5Z" /><ellipse cx="50" cy="22" rx="5" ry="3.6" /><ellipse cx="70" cy="22" rx="5" ry="3.6" /></Art>
    <Art className="vo-eyes"><ellipse cx="53.5" cy="11" rx="3" ry="4" /><ellipse cx="66.5" cy="11" rx="3" ry="4" /></Art>
    <Art className="vo-dust"><path d="M27 21l1.2 3 3 1.2-3 1.2-1.2 3-1.2-3-3-1.2 3-1.2zM15 38l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8zM37 6l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" /></Art>
  </>,
}
export default function Deco({ kind, color }: { kind: Kind<'deco'>; color: string }) {
  const ref = useRef<HTMLElement>(null), id = useId(), Drawn = DRAWN[kind]
  useSeen(ref)
  return <v-box ref={ref} className={`deco d-${kind}`} style={tones(color) as object}><Drawn id={id} /></v-box>
}
