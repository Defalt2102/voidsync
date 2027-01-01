/** Decorations that are drawn in full: night bloom, seraph, astrolabe and night tide. Their motion is in `drawn.css`. */
import { dice } from '../../lib/flair.ts'
import { Art, at, blade, round, through, type Point } from './art.tsx'
import './drawn.css'

const range = (n: number) => Array.from({ length: n }, (_, i) => i)
/** From the darkest to the lightest tone, outwards from a point. */
const Glow = ({ id, x = 60, y = 60, r, stops }: { id: string; x?: number; y?: number; r: number; stops: [number, 'void' | 'deep' | 'main' | 'light'][] }) =>
  <radialGradient id={id} gradientUnits="userSpaceOnUse" cx={x} cy={y} r={r}>{stops.map(([o, tone]) => <stop key={o} offset={o} className={`s-${tone}`} />)}</radialGradient>

/* Night bloom: a vine around the picture, with one large flower that opens and closes. */
const BIG: Point = at(222, 46)
const petals = (c: Point, n: number, r: number, wide: number, turn: number) => range(n).map(i => blade(at(turn + i * 360 / n, r * .1, c), at(turn + i * 360 / n, r, c), wide, 0, 1.25)).join('')
const VINE = through(range(28).map(i => at(334 - i * 9.9, 45 + Math.sin(i * 1.05) * 1.9)))
const LEAVES = [[310, 1, 11], [308, -1, 8], [291, 1, 13], [276, -1, 9], [250, 1, 12], [190, 1, 12], [176, -1, 8], [152, 1, 12], [133, -1, 8], [118, 1, 11], [103, -1, 8], [90, 1, 10], [76, 1, 8]]
  .map(([deg, side, long]) => { const from = at(deg, 45), to = at(deg + 13 * (side > 0 ? 1 : .8), 45 + side * long * .78); return { d: blade(from, to, long * .26, side * 1.2), rib: `M${from.join(' ')}L${round(from[0] + (to[0] - from[0]) * .75)} ${round(from[1] + (to[1] - from[1]) * .75)}` } })
const curl = (deg: number, r: number, way: number) => through(range(12).map(i => { const c = at(deg, r); return at(deg + 180 + way * i * 42, 5.2 - i * .42, c) }))
const CURLS = curl(334, 50.5, 1) + curl(64, 50, -1) + curl(147, 51, 1)
const SMALL: [Point, number][] = [[at(268, 47.5), 8], [at(169, 48), 9.5], [at(84, 47), 6.5]]

/* Seraph: wings that reach up from behind the picture, and a halo. The left wing is drawn, the right one is its reflection. */
const TIPS: Point[] = along([[20, 99], [9, 87], [3.5, 69], [2, 49], [5, 30], [12, 14], [23, 2]], 25)
/** So many points, evenly along the way. */
function along(p: Point[], n: number): Point[] { return range(n).map(i => { const f = i / (n - 1) * (p.length - 1), k = Math.min(p.length - 2, Math.floor(f)), t = f - k; return [p[k][0] + (p[k + 1][0] - p[k][0]) * t, p[k][1] + (p[k + 1][1] - p[k][1]) * t] }) }
const feather = (i: number, n: number, reach: number, wide: number) => {
  const f = i / (n - 1), root = at(212 + f * 84, 37), tip = TIPS[Math.round(f * (TIPS.length - 1))], to: Point = [root[0] + (tip[0] - root[0]) * reach, root[1] + (tip[1] - root[1]) * reach]
  return { d: blade(root, to, wide, 1.5 + f * 3, 1.1, .96), rib: `M${root.join(' ')}Q${round((root[0] + to[0]) / 2 - (to[1] - root[1]) * .07)} ${round((root[1] + to[1]) / 2 + (to[0] - root[0]) * .07)} ${round(root[0] + (to[0] - root[0]) * .9)} ${round(root[1] + (to[1] - root[1]) * .9)}` }
}
const LONG = range(13).map(i => feather(12 - i, 13, 1, 3.6)), SHORT = range(12).map(i => feather(11 - i, 12, .64, 3.7)), DOWN = [blade([14, 60], [19, 67], 1.7, 1), blade([101, 70], [98, 78], 1.7, -1), blade([27, 104], [33, 109], 1.5, 1)].join('')
const Wing = ({ id }: { id: string }) => <>
  <Art className="se-long"><defs><Glow id={id + 'l'} r={76} stops={[[.55, 'deep'], [.75, 'main'], [1, 'light']]} /></defs>{LONG.map((f, i) => <g key={i}><path d={f.d} fill={`url(#${id}l)`} /><path d={f.rib} className="rib" /></g>)}</Art>
  <Art className="se-short"><defs><Glow id={id + 's'} r={64} stops={[[.62, 'main'], [.95, 'light']]} /></defs>{SHORT.map((f, i) => <g key={i}><path d={f.d} fill={`url(#${id}s)`} /><path d={f.rib} className="rib" /></g>)}</Art>
</>

/* Astrolabe: an engraved ring that ticks on like a clock, star pointers that turn against it, and sun and moon on their way around. */
const TICKS = range(72).map(i => `M${at(i * 5, i % 6 ? i % 3 ? 47 : 46.2 : 44.6).join(' ')}L${at(i * 5, 48.6).join(' ')}`).join('')
/** A ray with a lit and a shaded side. */
const ray = (deg: number, from: number, to: number, wide: number, c?: Point) => { const [a, b, l, r] = [at(deg, from, c), at(deg, to, c), at(deg - wide, from, c), at(deg + wide, from, c)].map(p => p.join(' ')); return { lit: `M${a}L${l}L${b}Z`, shade: `M${a}L${r}L${b}Z` } }
const star = (c: Point, r: number, turn: number) => `M${range(4).map(i => `${at(turn + i * 90, i % 2 ? r * .7 : r, c).join(' ')}Q${c.join(' ')} `).join('')}${at(turn, r, c).join(' ')}Z`
const POINTERS = range(12).filter(i => i % 3).map(i => ray(i * 30, 49, 57.5, 2.6)), STARS = range(4).map(i => star(at(i * 90, 53.6), 6.6, i * 90)).join('')
const AT: Point = [60, 13], SUN = range(16).map(i => ray(i * 22.5, 4.5, i % 2 ? 8.8 : 12, 15, AT))

/* Night tide: water that sways in the round, a wave about to break, and a paper boat. */
/** The sea between two angles: how deep it is, its waves, and where they begin. */
function sea(from: number, to: number, r: number, high: number, waves: number, shift: number) {
  const n = 26, top = range(n + 1).map(i => { const f = i / n; return at(from + (to - from) * f, r + (52 - r) * Math.abs(f * 2 - 1) ** 3 + Math.sin(f * Math.PI * 2 * waves + shift) * high * Math.sin(f * Math.PI)) })
  const low = range(15).map(i => { const f = 1 - i / 14; return at(from + (to - from) * f, 52 + 5 * Math.sin(f * Math.PI) ** .6) })
  return { body: `${through(top)}L${through(low).slice(1)}Z`, foam: through(top.slice(1, -1)) }
}
const BACK = sea(86, 262, 37, 2.4, 3.5, .6), FRONT = sea(96, 268, 44, 2, 4, 2.4)
const CREST: [number, number][] = [[192, 54], [222, 58], [246, 59.5], [268, 60], [286, 60.5], [300, 60.5], [312, 59], [322, 55], [329, 48], [330, 41.5], [325, 38.5], [318, 41], [309, 45], [296, 46.5], [281, 45], [264, 41], [246, 37.5], [228, 37.5], [206, 43]]
const WAVE = through(CREST.map(([d, r]) => at(d, r)), true)
const LINES = [.26, .5, .74].map(f => through(range(9).map(i => { const d = 238 + i * 7.9, outer = 58.5 + i * .3, inner = 36.5 + Math.sin(i / 8 * Math.PI * .6) * 10; return at(d, inner + (outer - inner) * f) }))).join('')
/** Foam along the edge that breaks, thicker towards its end, from where small claws reach down. */
const FOAM = range(44).map(i => { const f = i / 43, [x, y] = along(CREST.slice(3, 11).map(([d, r]) => at(d, r - .8)), 44)[i]; return [x, y, .5 + f * 2 + [0, .9, .3, 1.3, .5][i % 5] * (.35 + f * .5)] })
const CLAWS = [[327, 40, 320, 32, 1.6, 1.5], [330, 41, 328, 30.5, 1.7, 1.6], [331, 43, 337, 32, 1.8, 1.9], [331, 46, 345, 37, 1.9, 2.2], [330, 49, 346, 43.5, 1.9, 2.2], [326, 53, 341, 50.5, 1.8, 2], [319, 56, 332, 57, 1.7, 1.8]].map(([a, r, b, q, w, bow]) => blade(at(a, r), at(b, q), w, -bow, .7)).join('')
const spray = dice(8), SPRAY = range(11).map(() => { const [x, y] = at(338 + spray() * 34, 46 + spray() * 12); return [x, y, round(.6 + spray() * 1)] })

export const bloom = ({ id }: { id: string }) => <>
  <Art className="bl-vine"><path d={VINE} className="stem" /><path d={CURLS} className="stem thin" />{LEAVES.map((l, i) => <g key={i}><path d={l.d} className={i % 2 ? 'leaf dark' : 'leaf'} /><path d={l.rib} className="rib" /></g>)}</Art>
  <Art className="bl-small">{SMALL.map(([c, r], i) => <g key={i}><defs><Glow id={id + i} x={c[0]} y={c[1]} r={r} stops={[[.1, 'deep'], [.55, 'main'], [1, 'light']]} /></defs>
    <path d={petals(c, 5, r, r * .36, i * 30)} fill={`url(#${id}${i})`} className="petal" /><circle cx={c[0]} cy={c[1]} r={r * .2} className="t-light" /></g>)}</Art>
  <Art className="bl-big b0"><defs><Glow id={id + 'a'} x={BIG[0]} y={BIG[1]} r={18} stops={[[.2, 'deep'], [1, 'main']]} /></defs><path d={petals(BIG, 8, 19, 5.3, 0)} fill={`url(#${id}a)`} className="petal" /></Art>
  <Art className="bl-big b1"><defs><Glow id={id + 'b'} x={BIG[0]} y={BIG[1]} r={14} stops={[[.1, 'deep'], [.5, 'main'], [1, 'light']]} /></defs><path d={petals(BIG, 8, 14, 4.2, 22.5)} fill={`url(#${id}b)`} className="petal" /></Art>
  <Art className="bl-big b2"><path d={petals(BIG, 6, 8.5, 2.7, 10)} className="petal t-light" /><circle cx={BIG[0]} cy={BIG[1]} r="2.6" className="heart" /></Art>
  {[0, 1].map(k => <Art key={k} className={`bl-pollen p${k}`}>{[[20, 66, 1.1], [38, 78, .9], [14, 84, .8], [84, 102, 1], [103, 62, .9], [50, 104, 1.1], [98, 92, .8], [28, 54, .8]].filter((_, i) => i % 2 === k).map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} className="t-light" />)}</Art>)}
</>
export const seraph = ({ id }: { id: string }) => <>
  <v-box className="se-behind"><v-box className="se-room"><v-box className="se-wing"><Wing id={id + 'a'} /></v-box><v-box className="se-wing right"><Wing id={id + 'b'} /></v-box></v-box></v-box>
  <Art className="se-halo"><ellipse cx="60" cy="9" rx="19" ry="5" className="aura" /><ellipse cx="60" cy="9" rx="19" ry="5" className="ring" /></Art>
  <Art className="se-down"><path d={DOWN} className="t-light" /></Art>
</>
export const astrolabe = ({ id }: { id: string }) => <>
  <Art className="as-stars"><circle cx="60" cy="60" r="53.4" className="line" /><path d={POINTERS.map(p => p.lit).join('')} className="t-main" /><path d={POINTERS.map(p => p.shade).join('')} className="t-deep" /><path d={STARS} className="t-light" /></Art>
  <Art className="as-ring"><defs><Glow id={id} r={50} stops={[[.84, 'deep'], [.9, 'void'], [.96, 'void'], [1, 'deep']]} /></defs><circle cx="60" cy="60" r="45.7" className="band" stroke={`url(#${id})`} /><circle cx="60" cy="60" r="42.3" className="line" /><circle cx="60" cy="60" r="49.4" className="line" /><path d={TICKS} className="ticks" />{range(12).map(i => { const [x, y] = at(i * 30 + 15, 44.6); return <circle key={i} cx={x} cy={y} r=".8" className="t-main" /> })}</Art>
  <Art className="as-sun"><path d={SUN.map(p => p.lit).join('')} className="t-light" /><path d={SUN.map(p => p.shade).join('')} className="t-main" /><circle cx="60" cy="13" r="5.4" className="face" /></Art>
  <Art className="as-moon"><circle cx="60" cy="13" r="6.6" className="dark" /><path d="M63.4 7.4A6.6 6.6 0 1 0 66.1 15.5A5.3 5.3 0 1 1 63.4 7.4Z" className="t-light" /></Art>
</>
export const tide = ({ id }: { id: string }) => <>
  <Art className="ti-back"><defs><Glow id={id + 'b'} r={57} stops={[[.58, 'main'], [.95, 'deep']]} /></defs><path d={BACK.body} fill={`url(#${id}b)`} /><path d={BACK.foam} className="foam" /></Art>
  <Art className="ti-boat"><path d="M54.5 91L62 80.5L69 91Z" className="sail" /><path d="M62 80.5L62 91L69 91Z" className="shade" /><path d="M49 89.5L55.5 97H68.5L75 89.5L62 92.5Z" className="hull" /></Art>
  <Art className="ti-wave"><defs><Glow id={id + 'w'} r={64} stops={[[.6, 'main'], [1, 'deep']]} /></defs><path d={WAVE} fill={`url(#${id}w)`} /><path d={LINES} className="ti-lines" /><path d={CLAWS} className="white" />{FOAM.map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={round(r)} className="white" />)}</Art>
  <Art className="ti-front"><defs><Glow id={id + 'f'} r={57} stops={[[.72, 'deep'], [1, 'deep']]} /></defs><path d={FRONT.body} fill={`url(#${id}f)`} /><path d={FRONT.foam} className="foam" /></Art>
  <Art className="ti-spray">{SPRAY.map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} className="t-light" />)}</Art>
</>
