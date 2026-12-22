/** How VoidSync looks for someone, besides the theme and the accent colour. Saved with the account. */
export const BACKS = ['dots', 'grid', 'stars', 'plain'] as const
export interface Look {
  /** What's behind the blocks. */ back: (typeof BACKS)[number]
  /** How much of it shows through them, in percent. */ clear: number
  /** What the corners and the text are multiplied by. The build puts these into the CSS, see scales in vite.config.ts. */ round: number; text: number
  /** Fades instead of movement. */ calm: boolean
}
export const LOOK: Look = { back: 'dots', clear: 0, round: 1, text: 1, calm: false }
export const MAX_CLEAR = 70
/** From what was saved. Anything that's missing or makes no sense is as usual. */
export function toLook(it: unknown): Look {
  const l = (it && typeof it === 'object' ? it : {}) as Partial<Look>, within = (n: unknown, min: number, max: number, or: number) => (typeof n === 'number' && n >= min && n <= max ? n : or)
  return { back: BACKS.includes(l.back!) ? l.back! : LOOK.back, clear: within(l.clear, 0, MAX_CLEAR, LOOK.clear), round: within(l.round, 0.2, 2, LOOK.round), text: within(l.text, 0.8, 1.5, LOOK.text), calm: l.calm === true }
}
export const readLook = (json: string | null | undefined): Look => { try { return toLook(JSON.parse(json || '{}')) } catch { return LOOK } }
