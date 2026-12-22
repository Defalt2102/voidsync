/** Whether a guess names the character. */
import type { Character } from './types.ts'

const fold = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
/** Words around a name in "Is it maybe Naruto?" */
const AROUND = new Set('is it its s a an the that this he she they him her hes shes maybe perhaps i think guess say from'.split(' '))
export function names(guess: string, c: Pick<Character, 'name' | 'first' | 'native' | 'others'>) {
  const whole = fold(guess), said = whole.split(' ').filter(w => !AROUND.has(w)), text = said.join(' ')
  const all = [c.name, c.native, ...c.others].map(fold).filter(Boolean), first = fold(c.first)
  // Written as it is, also without spaces, as in Japanese.
  if (all.some(n => n === whole || n === text || n.replace(/ /g, '') === text.replace(/ /g, ''))) return true
  // The first name is enough, in any order with the rest. The family name alone could be anyone's.
  const known = new Set(fold(c.name).split(' ')), own = first.split(' ')
  return said.length > 0 && first.length > 1 && own.every(w => said.includes(w)) && said.every(w => known.has(w))
}
