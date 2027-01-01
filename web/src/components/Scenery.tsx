/** The four painted scenes behind the blocks. Painted in layers by lib/scenery.ts when they appear and when a colour or the window's size changes, then only moved. Farther layers follow the camera less. */
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { arms, bell, branch, bulge, deepSpace, disk, evening, kelp, mist, moon, petal, range, rays, sky, water, type Painter, type Tone } from '../lib/scenery.ts'
import { useSeen } from '../lib/flair.ts'
import { camera, onCamera } from '../state/board.ts'

const Scene = createContext<{ tone: Tone; size: string }>(null!)
function toneNow(): Tone {
  const { style, dataset } = document.documentElement, num = (name: string, or: number) => { const n = parseFloat(style.getPropertyValue(name)); return Number.isFinite(n) ? n : or }
  return { hue: num('--hue', 300), base: num('--th', 297), strong: num('--tc', 1), light: dataset.theme === 'light' }
}
/** Dark or light changes at once. While somebody pulls at a colour or the window, painting waits until they stop. */
function useScene() {
  const [now, set] = useState(() => ({ tone: toneNow(), size: `${innerWidth} ${innerHeight}` }))
  useLayoutEffect(() => {
    let timer = 0
    const take = () => { const next = { tone: toneNow(), size: `${innerWidth} ${innerHeight}` }; set(was => (JSON.stringify(was) === JSON.stringify(next) ? was : next)) }
    const soon = () => { clearTimeout(timer); timer = window.setTimeout(take, 180) }
    const watch = new MutationObserver(list => (list.some(m => m.attributeName === 'data-theme') ? take() : soon()))
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-tint', 'style'] })
    addEventListener('resize', soon); take()
    return () => { clearTimeout(timer); watch.disconnect(); removeEventListener('resize', soon) }
  }, [])
  return now
}

/** One layer after the other, with room in between for everything else the page has to do. */
const jobs: (() => void)[] = []
let busy = false
function inTurn(job: () => void) {
  const next = () => { const j = jobs.shift(); busy = !!j; if (j) { j(); setTimeout(next) } }
  jobs.push(job); if (!busy) { busy = true; setTimeout(next) }
  return () => { const i = jobs.indexOf(job); if (i >= 0) jobs.splice(i, 1) }
}
/** A part of a layer, from its left and top to its right and bottom (0 to 1). What's outside of it stays empty, and costs nothing when the layer moves. */
type Part = [x1: number, y1: number, x2: number, y2: number]
const WHOLE: Part = [0, 0, 1, 1]
/** One layer, as large as what it's in. Soft ones need few pixels. */
function Paint({ by, soft = 1, part = WHOLE }: { by: Painter; soft?: number; part?: Part }) {
  const ref = useRef<HTMLCanvasElement>(null), { tone, size } = useContext(Scene)
  useEffect(() => inTurn(() => {
    const el = ref.current!, { offsetWidth: w, offsetHeight: h } = el.parentElement!
    if (!w || !h) return
    const px = Math.min(Math.min(2, devicePixelRatio) * soft, Math.sqrt(5e6 / (w * h)))
    const x = Math.floor(w * part[0]), y = Math.floor(h * part[1]), wide = Math.ceil(w * part[2]) - x, tall = Math.ceil(h * part[3]) - y
    el.width = Math.ceil(wide * px); el.height = Math.ceil(tall * px); el.style.cssText = `left:${x}px;top:${y}px;width:${wide}px;height:${tall}px`
    const g = el.getContext('2d')!; g.scale(px, px); g.translate(-x, -y); by(g, w, h, tone)
  }), [by, tone, size, part])
  return <canvas ref={ref} />
}
/** How far a layer gives way when the camera moves, in pixels. It never leaves the picture. */
function Layer({ depth = 0, className, style, children }: { depth?: number; className?: string; style?: CSSProperties; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => (depth ? onCamera(() => { ref.current!.style.translate = `${(Math.tanh(camera.x / 2600) * depth).toFixed(1)}px ${(Math.tanh(camera.y / 2600) * depth * 0.4).toFixed(1)}px` }) : undefined), [depth])
  return <i ref={ref} className={className} style={style}>{children}</i>
}

const RANGES = [0, 1, 2, 3, 4].map(range), MISTS = [mist(4), mist(9), mist(15), mist(22)]
const RAYS = [rays(5), rays(23)], KELP = [kelp(false), kelp(true)]
/** Where each of them has something to show, with some room. */
const SKYLINES = [.3, .38, .5, .62, .76].map((y): Part => [0, y, 1, 1]), LEFT: Part = [0, .33, .42, 1], RIGHT: Part = [.58, .33, 1, 1], LIT: Part = [0, 0, 1, .93], BOUGHS: Part[] = [[.42, 0, 1, .66], [.17, 0, 1, .7], [.54, .28, 1, .87]]
const BRANCHES = [branch(12, [1.02, 0.02, 2.62], true), branch(7, [0.2, -0.03, 0.36]), branch(31, [1.02, 0.8, 3.75], false, 0.6)]
const Galaxy = () => <>
  <Layer className="sc-full"><Paint by={deepSpace} soft={0.3} /></Layer>
  <Layer depth={34} className="gx-place"><i className="gx-tip"><i className="gx-turn"><Paint by={disk} /></i></i><i className="gx-heart"><Paint by={bulge} soft={0.5} /></i></Layer>
</>
const Moonrise = () => <>
  <Layer className="sc-full"><Paint by={sky} /></Layer>
  <Layer depth={8} className="mr-moon"><Paint by={moon} /></Layer>
  {RANGES.map((by, k) => [<Layer key={k} depth={14 + k * 17} className="sc-wide"><Paint by={by} part={SKYLINES[k]} /></Layer>, k < 4 && <Layer key={`m${k}`} depth={20 + k * 17} className={`mr-mist m${k}`}><Paint by={MISTS[k]} soft={0.25} /></Layer>])}
</>
const JELLIES = ['near', 'mid', 'far', 'tiny']
const Jellyfish = () => <>
  <Layer className="sc-full"><Paint by={water} soft={0.3} /></Layer>
  {RAYS.map((by, k) => <i key={k} className={`jf-rays r${k}`}><Paint by={by} soft={0.4} part={LIT} /></i>)}
  {[...JELLIES].reverse().map(k => <Layer key={k} depth={{ tiny: 10, far: 18, mid: 34, near: 60 }[k]} className={`jf ${k}`}><i className="swim"><i className="arms"><Paint by={arms} /></i><i className="bell"><Paint by={bell} /></i></i></Layer>)}
  <Layer depth={44} className="sc-wide"><i className="jf-kelp"><Paint by={KELP[0]} soft={0.6} part={LEFT} /><Paint by={KELP[0]} soft={0.6} part={RIGHT} /></i></Layer>
  <Layer depth={80} className="sc-wide"><i className="jf-kelp k1"><Paint by={KELP[1]} part={LEFT} /><Paint by={KELP[1]} part={RIGHT} /></i></Layer>
</>
/** Where each falling petal is, how large, how fast, and where in its fall it starts. */
const PETALS = Array.from({ length: 16 }, (_, i) => { const r = (n: number) => ((Math.sin((i + 1) * n) * 43758.5453) % 1 + 1) % 1; return { left: `${(r(12.9) * 112 - 4).toFixed(1)}%`, '--y': `${(r(78.2) * 92).toFixed(1)}vh`, '--s': (0.55 + r(39.4) ** 2 * 1.1).toFixed(2), '--t': `${(19 + r(5.3) * 17).toFixed(1)}s`, '--d': `${(-r(91.7) * 36).toFixed(1)}s`, '--w': `${(4 + r(23.1) * 4).toFixed(1)}s`, '--a': `${Math.round(r(61.3) * 360)}deg` } as CSSProperties })
const Blossom = () => <>
  <Layer className="sc-full"><Paint by={evening} soft={0.5} /></Layer>
  <Layer depth={16} className="sc-wide"><i className="bl-sway b0"><Paint by={BRANCHES[0]} soft={0.3} part={BOUGHS[0]} /></i></Layer>
  <Layer depth={36} className="sc-wide"><i className="bl-sway b1"><Paint by={BRANCHES[1]} part={BOUGHS[1]} /></i></Layer>
  <Layer depth={52} className="sc-wide"><i className="bl-sway b2"><Paint by={BRANCHES[2]} part={BOUGHS[2]} /></i></Layer>
  {PETALS.map((p, i) => <i key={i} className="bl-fall" style={p}><i><i><Paint by={petal} /></i></i></i>)}
</>
const SCENES = { galaxy: Galaxy, moonrise: Moonrise, jellyfish: Jellyfish, blossom: Blossom }
export default function Scenery({ name }: { name: keyof typeof SCENES }) {
  const scene = useScene(), It = SCENES[name], ref = useRef<HTMLDivElement>(null)
  useSeen(ref, name)
  return <Scene value={scene}><div ref={ref} className={`backdrop scenery slow is-${name}`} aria-hidden><It /></div></Scene>
}
