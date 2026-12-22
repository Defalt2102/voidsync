/** What the characters of the guessing game look like. Looked up on Danbooru by the host's browser, once per character. */
import type { Character, Traits } from '../../../shared/types.ts'
import { looksOf } from './feeds.ts'

export interface Look { hair: string[]; eyes: string[]; /** Each of these has to be there. */ has: string[] }
export const NOTHING: Look = { hair: [], eyes: [], has: [] }
export const picky = (l: Look) => l.hair.length + l.eyes.length + l.has.length > 0
/** What the filter offers besides colours. */
export const WITH = ['short hair', 'long hair', 'twintails', 'ponytail', 'braid', 'glasses', 'animal ears', 'pointy ears', 'horns', 'tail', 'hat', 'scar', 'facial hair', 'dark skin', 'school uniform', 'maid', 'armor', 'suit']

const found = new Map<number, Promise<Traits | null>>()
/** Null if Danbooru doesn't know them well enough. Fails if it can't be asked. */
export function traitsOf(c: Character): Promise<Traits | null> {
  let it = found.get(c.id)
  if (!it) {
    found.set(c.id, it = looksOf({ name: c.name, first: c.first, others: c.others.slice(0, 5), series: [c.series, c.alt ?? ''].filter(Boolean) }))
    it.catch(() => found.delete(c.id))
  }
  return it
}
export function suits(t: Traits | null, l: Look) {
  if (!t) return false
  const any = (own: string[] | undefined, want: string[]) => !want.length || want.some(w => own?.includes(w))
  const all = [...(t.length ?? []).flatMap(x => [`${x} hair`, `${x.replace('very ', '')} hair`]), ...(t.style ?? []), ...(t.features ?? []), ...(t.clothes ?? [])]
  return any(t.hair, l.hair) && any(t.eyes, l.eyes) && l.has.every(w => all.includes(w))
}
