/** What every profile effect draws with. */
import { dice } from '../../lib/flair.ts'

export interface Stage {
  c: CanvasRenderingContext2D; w: number; h: number; /** Size of things, 1 on a large profile. */ u: number
  main: string; light: string; deep: string
  glow: (x: number, y: number, r: number, a: number, light?: boolean) => void
  /** A soft upright ray, `y` is its bright lower end. */ ray: (x: number, y: number, wide: number, tall: number, a: number) => void
  /** Rays drawn in here go through a picture of half the size. They're soft anyway, and many that overlap take a quarter of the time. */ haze: (draw: () => void) => void
}
/** `p` runs from 0 to 1 while one plays, `t` is the time in seconds, `rest` how much of the quiet part is there: 1 between two plays. */
export interface Show { /** How long it plays, in ms. */ long: number; draw: (s: Stage, p: number, t: number, rest: number) => void }

export const TAU = Math.PI * 2, cut = (n: number) => Math.min(1, Math.max(0, n)), ease = (n: number) => { const x = cut(n); return x * x * (3 - 2 * x) }, part = (p: number, from: number, to: number) => cut((p - from) / (to - from))
/** `n` things with four numbers each that never change. */
export const many = (n: number, seed: number) => { const rnd = dice(seed); return Array.from({ length: n }, () => [rnd(), rnd(), rnd(), rnd()] as const) }
/** The same colour, see-through. */
export const thin = (color: string, a: number) => color.replace(')', ` / ${a})`)
export const INK = '#0a0414'
