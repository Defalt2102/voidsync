/** Whether a guess names the character. */
import type { Character } from './types.ts'

const fold = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
/** Words around a name in "Is it maybe Naruto?" */
const AROUND = new Set('is it its s a an the that this he she they him her hes shes maybe perhaps i think guess say'.split(' '))
const core = (s: string) => s.split(' ').filter(w => w && !AROUND.has(w))
const same = (a: string, b: string) => a === b || a.replace(/ /g, '') === b.replace(/ /g, '')
export function names(guess: string, c: Pick<Character, 'name' | 'first' | 'native' | 'others'> & Partial<Pick<Character, 'series' | 'alt'>>) {
  const whole = fold(guess), full = [c.name, c.native].map(fold).filter(Boolean)
  if (full.some(n => same(n, whole))) return true
  // What follows "from" is where they're from, not who they are.
  const said = core(whole.replace(/(^| )from( .*)?$/, '')), text = said.join(' '), own = fold(c.name).split(' ')
  if (!said.length) return false
  // The full name always counts, in any order, also without spaces, as in Japanese.
  if (full.some(n => same(n, text)) || (own.every(w => said.includes(w)) && said.every(w => own.includes(w)))) return true
  // Many series are named after someone. Part of such a title could mean the series, so it isn't enough.
  const titles = [c.series, c.alt].map(t => core(fold(t ?? ''))).filter(t => t.length)
  if (!titles.some(t => same(t.join(' '), text)) && titles.some(t => said.every(w => t.includes(w)))) return false
  if (c.others.map(fold).some(n => n && (same(n, whole) || same(core(n).join(' '), text)))) return true
  // Otherwise the first name is enough. The family name alone could be anyone's.
  const first = fold(c.first)
  return first.length > 1 && first.split(' ').every(w => said.includes(w)) && said.every(w => own.includes(w))
}
