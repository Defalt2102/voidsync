/** How VoidSync looks for someone, besides the theme and the accent colour. Saved with the account. */
export const BACKS = ['dots', 'grid', 'stars', 'plain', 'nebula', 'aurora', 'retro', 'paper', 'galaxy', 'moonrise', 'jellyfish', 'blossom', 'picture'] as const
/** What blocks are made of. Everyone chooses one for all blocks, and any block can have its own (`skin` in its config). How they look is in web/src/styles/skins.css. */
export const SKINS = ['plain', 'glass', 'neon', 'polaroid', 'crt', 'paper', 'bare'] as const
export type Skin = (typeof SKINS)[number]
export const isSkin = (s: unknown): s is Skin => SKINS.includes(s as Skin)
/** One upload, or artworks from the collection that take turns every few minutes (`folder` as in lib/pool.tsx). `blur` is in pixels, `dim` in percent. */
export interface BackPic { file: string | null; folder: number | string | null; every: number; blur: number; dim: number }
export const MAX_BLUR = 40, MAX_DIM = 90
export const PIC: BackPic = { file: null, folder: null, every: 10, blur: 0, dim: 30 }
export interface Look {
  /** What's behind the blocks. */ back: (typeof BACKS)[number]
  /** How much of it shows through them, in percent. */ clear: number
  /** What the corners and the text are multiplied by. The build puts these into the CSS, see scales in vite.config.ts. */ round: number; text: number
  /** Fades instead of movement. */ calm: boolean
  /** Of every block without its own. */ skin: Skin
  /** Their own picture as the background. It stays while another background is chosen. */ pic: BackPic | null
  /** The colour in the background and the blocks, if not the usual violet: its hue, and how strong it is (1 is as strong as usual). */ tint: [number, number] | null
}
export const LOOK: Look = { back: 'dots', clear: 0, round: 1, text: 1, calm: false, skin: 'plain', tint: null, pic: null }
export const MAX_CLEAR = 70
function toPic(it: unknown): BackPic | null {
  if (!it || typeof it !== 'object') return null
  const p = it as Partial<BackPic>, within = (n: unknown, min: number, max: number, or: number) => (typeof n === 'number' && n >= min && n <= max ? n : or)
  const file = typeof p.file === 'string' && /^[0-9a-f]{32}$/.test(p.file) ? p.file : null, folder = p.folder === 'all' || (typeof p.folder === 'number' && p.folder > 0) || (typeof p.folder === 'string' && /^a\d{1,12}$/.test(p.folder)) ? p.folder : null
  return { file, folder, every: within(p.every, 1, 1440, PIC.every), blur: within(p.blur, 0, MAX_BLUR, PIC.blur), dim: within(p.dim, 0, MAX_DIM, PIC.dim) }
}
/** From what was saved. Anything that's missing or makes no sense is as usual. */
export function toLook(it: unknown): Look {
  const l = (it && typeof it === 'object' ? it : {}) as Partial<Look>, within = (n: unknown, min: number, max: number, or: number) => (typeof n === 'number' && n >= min && n <= max ? n : or)
  return { back: BACKS.includes(l.back!) ? l.back! : LOOK.back, clear: within(l.clear, 0, MAX_CLEAR, LOOK.clear), round: within(l.round, 0.2, 2, LOOK.round), text: within(l.text, 0.8, 1.5, LOOK.text), calm: l.calm === true, skin: isSkin(l.skin) ? l.skin : LOOK.skin, tint: Array.isArray(l.tint) && l.tint.length === 2 ? [within(l.tint[0], 0, 360, 297), within(l.tint[1], 0, 2, 1)] : null, pic: toPic(l.pic) }
}
export const readLook = (json: string | null | undefined): Look => { try { return toLook(JSON.parse(json || '{}')) } catch { return LOOK } }
