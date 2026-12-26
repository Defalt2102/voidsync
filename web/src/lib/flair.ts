/** What decorations, effects, frames and name styles share: their colours, and holding still while out of sight. */
import { useEffect, type RefObject } from 'react'
import { fromHex, toLch } from './colour.ts'

/** The chosen colour in parts, so the CSS can make lighter and darker ones of it. Black and white stay visible. */
export function tones(color: string) {
  const { l, c, h } = toLch(color)
  return { '--fl': Math.min(.86, Math.max(.52, l)).toFixed(3), '--fc': Math.min(.24, c).toFixed(3), '--fh': h.toFixed(1) } as object
}
export const isHex = (s: string) => /^#[0-9a-f]{6}$/i.test(s) && fromHex(s).every(Number.isFinite)

// One for all of them. Endless animations far down a chat would cost as much as those in view.
let seer: IntersectionObserver | undefined
const watch = () => (seer ??= new IntersectionObserver(all => { for (const e of all) e.target.classList.toggle('unseen', !e.isIntersecting) }, { rootMargin: '40px' }))
export function useSeen(ref: RefObject<Element | null>) { useEffect(() => { const e = ref.current!; watch().observe(e); return () => watch().unobserve(e) }, []) }

/** Always the same numbers for the same seed. */
export function dice(seed: number) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
