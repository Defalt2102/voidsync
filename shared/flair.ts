/** What people wear on their profile: a decoration around the picture, an effect, a frame and a style for the name, each in a colour of its own. */
export const FLAIR = {
  deco: { horizon: 'Event horizon', moons: 'Three moons', flames: 'Void flames', shards: 'Shards', voidling: 'Voidling', bloom: 'Night bloom', seraph: 'Seraph', astrolabe: 'Astrolabe', tide: 'Night tide' },
  effect: { collapse: 'Collapse', rift: 'Rift', meteors: 'Meteor shower', warp: 'Warp', tendrils: 'From the deep', aurora: 'Northern lights', koi: 'Koi', clock: 'Star clock', bloom: 'Night bloom' },
  frame: { comet: 'Comets', plasma: 'Accretion', constellation: 'Constellation', crystal: 'Crystal corners', static: 'Static', silk: 'Silk', ouroboros: 'Ouroboros', astrolabe: 'Astrolabe', nightbloom: 'Nightbloom' },
  name: { nebula: 'Nebula', eclipse: 'Eclipse', neon: 'Glow', stardust: 'Stardust', echo: 'Echo', mercury: 'Quicksilver', gem: 'Cut gem', ink: 'Brushstroke', orbit: 'Orbit' },
} as const
export type Slot = keyof typeof FLAIR
export const SLOTS = Object.keys(FLAIR) as Slot[]
export type Kind<S extends Slot> = keyof (typeof FLAIR)[S] & string
/** `color` is written as #rrggbb. */
export type Flair = { [S in Slot]?: { kind: Kind<S>; color: string } }

/** Kept and sent as one short text, such as `deco:moons:8b5cf6,name:nebula:ff77aa`. Whatever isn't known is left out. */
export function readFlair(text: string | null | undefined): Flair {
  const out: Flair = {}
  for (const part of (text || '').split(',')) {
    const [slot, kind, color] = part.split(':')
    if (Object.hasOwn(FLAIR, slot) && Object.hasOwn(FLAIR[slot as Slot], kind ?? '') && /^[0-9a-f]{6}$/.test(color ?? '')) out[slot as Slot] = { kind, color: `#${color}` } as any
  }
  return out
}
export const writeFlair = (f: Flair) => SLOTS.flatMap(s => (f[s] ? [`${s}:${f[s].kind}:${f[s].color.slice(1).toLowerCase()}`] : [])).join(',')
