/** What a character looks like: which traits there are, how they're told, and questions about them VoidSync can answer by itself. */
import type { Trait, Traits } from './types.ts'

export const TRAITS: [Trait, string][] = [['hair', 'Hair colour'], ['eyes', 'Eye colour'], ['length', 'Hair length'], ['style', 'Hairstyle'], ['features', 'Features'], ['clothes', 'Clothes']]
/** Questions about the looks each person has per round. */
export const ASKS = 3
export const COLOURS = ['black', 'brown', 'blonde', 'orange', 'red', 'pink', 'purple', 'blue', 'aqua', 'green', 'yellow', 'grey', 'white'] as const
export const LENGTHS = ['very short', 'short', 'medium', 'long', 'very long']
/** Our word, and others people use for it. The tag is the same word with `_`, unless looks.ts in sources/ says otherwise. */
export const STYLES: Record<string, string[]> = {
  twintails: ['twin tails', 'twintail', 'pigtails'], ponytail: ['pony tail'], braid: ['braids', 'braided hair', 'twin braids'], 'hair bun': ['bun', 'buns', 'hair buns', 'double bun'], 'bob cut': ['bob'], 'hime cut': [], ahoge: [], 'drill hair': ['drills', 'twin drills'],
  'spiked hair': ['spiky hair'], 'messy hair': [], 'curly hair': ['curls'], 'two side up': [], 'one side up': [], 'half updo': [],
}
export const FEATURES: Record<string, string[]> = {
  glasses: ['spectacles'], eyepatch: ['eye patch'], 'animal ears': [], 'cat ears': [], 'fox ears': [], 'rabbit ears': ['bunny ears'], 'dog ears': [], 'wolf ears': [], 'pointy ears': ['pointed ears', 'elf ears'], tail: [], horns: ['horn'], wings: [], halo: [], fangs: ['fang'],
  scar: ['scars'], 'facial hair': [], beard: [], mustache: ['moustache'], 'dark skin': [], tattoo: ['tattoos'], 'facial mark': [], freckles: [], 'beauty mark': ['mole'], hat: [], mask: [], crown: ['tiara'], hairband: ['headband'], 'hair ornament': ['hair ornaments', 'hairpin', 'hairclip'], 'hair ribbon': [], 'hair bow': [], headphones: [], heterochromia: ['different coloured eyes', 'different colored eyes'],
}
export const CLOTHES: Record<string, string[]> = {
  'school uniform': [], maid: ['maid outfit', 'maid uniform'], armor: ['armour'], kimono: [], 'japanese clothes': [], dress: [], suit: [], 'military uniform': [], hoodie: [], cape: ['cloak'], gloves: [], scarf: [], necktie: ['tie'], jacket: [], coat: [], skirt: [], shorts: [], apron: [], 'detached sleeves': [],
}

const ENDS = ['cat ears', 'fox ears', 'rabbit ears', 'dog ears', 'wolf ears'], cap = (s: string) => s[0].toUpperCase() + s.slice(1)
/** "Black and red" */
export function tell(t: Traits, k: Trait): string {
  let all = t[k] ?? []
  // The exact kind says it all.
  if (all.some(x => ENDS.includes(x))) all = all.filter(x => x !== 'animal ears')
  if (all.includes('beard') || all.includes('mustache')) all = all.filter(x => x !== 'facial hair')
  return all.length ? cap(all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)}` : all[0]) : ''
}
export const known = (t?: Traits | null) => (t ? TRAITS.map(([k]) => k).filter(k => t[k]?.length) : [])

const SAME: Record<string, string> = { blond: 'blonde', blondish: 'blonde', gray: 'grey', silver: 'grey', violet: 'purple', lavender: 'purple', ginger: 'orange', teal: 'aqua', cyan: 'aqua', turquoise: 'aqua', golden: 'yellow', gold: 'yellow', amber: 'yellow', brunette: 'brown', crimson: 'red' }
/** Colours people don't agree on where one ends and the other begins. */
const NEAR: Record<string, string[]> = { brown: ['orange', 'red', 'black', 'blonde'], orange: ['brown', 'red', 'blonde', 'yellow'], red: ['orange', 'pink', 'brown'], pink: ['red', 'purple'], purple: ['pink', 'blue'], blue: ['aqua', 'purple'], aqua: ['blue', 'green'], green: ['aqua'], grey: ['white', 'blue', 'black'], white: ['grey', 'blonde'], blonde: ['yellow', 'brown', 'white', 'orange'], yellow: ['orange', 'blonde', 'brown'], black: ['brown', 'grey', 'blue'] }
const FILL = new Set('is are does do did has have having got she he it they her his their hers the a an some any character person this that with and wear wears wearing also maybe perhaps kind of like so um uh hmm ok okay hair colour color'.split(' '))
type Answer = 'yes' | 'no' | 'partly'
const VOCAB = ([['style', STYLES], ['features', FEATURES], ['clothes', CLOTHES]] as const).flatMap(([k, all]) => Object.entries(all).flatMap(([own, more]) => [own, ...more].map(w => [w, own, k] as const))).sort((a, b) => b[0].length - a[0].length)

/** Answers "Does she have blue hair?", or null if that isn't all it asks, or nobody can be sure. Better no answer than a wrong one. */
export function answerTo(text: string, t: Traits | null | undefined, gender = ''): Answer | null {
  let s = ` ${text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `
  if (/^ (is|are) (it|she|he|they|this|the character|this character) (a )?(female|girl|woman|male|boy|man|guy) $/.test(s) && /^(Fem|M)ale$/.test(gender)) return /female|girl|woman/.test(s) === (gender === 'Female') ? 'yes' : 'no'
  if (!known(t).length || / (not|no|or|without|isn|doesn|don|never|what|which|how|t) /.test(s)) return null
  const said: (Answer | null)[] = [], unsure = new Set(t!.unsure)
  const take = (re: RegExp, on: (...m: string[]) => Answer | null) => { s = s.replace(re, (...m) => { said.push(on(...(m.slice(1) as string[]))); return ' ' }) }
  const colour = (word: string, k: 'hair' | 'eyes'): Answer | null => {
    let c = SAME[word] ?? word; const all = t![k]
    if (k === 'hair' && c === 'yellow') c = 'blonde'
    if (k === 'eyes' && c === 'blonde') return null
    if (!all?.length) return null
    return all.includes(c) ? 'yes' : unsure.has(`${c} ${k}`) || NEAR[c].some(n => all.includes(n)) ? 'partly' : 'no'
  }
  const long = (l: string): Answer | null => { const own = t!.length?.[0]; if (!own) return null; const d = Math.abs(LENGTHS.indexOf(own) - LENGTHS.indexOf(l)); return own === l || (!l.startsWith('very') && own === `very ${l}`) ? 'yes' : d === 1 ? 'partly' : 'no' }
  const C = `(${[...COLOURS, ...Object.keys(SAME)].join('|')})`, SHADE = '(?:(?:dark|light|bright|pale) )?'
  // "Long black hair" asks two things.
  s = s.replace(new RegExp(` ((?:very )?(?:short|medium|long)) (?=${SHADE}${C} hair(?:ed)? )`), ' $1 hair ')
  take(new RegExp(`(?<= )${SHADE}${C} hair(?:ed)?(?= )`, 'g'), c => colour(c, 'hair')); take(new RegExp(`(?<= )${SHADE}${C} eye[sd](?= )`, 'g'), c => colour(c, 'eyes'))
  take(new RegExp(`(?<= )(hair|eyes) (?:colou?r )?(?:is |are )?(?:her |his |their |it )?${SHADE}${C}(?= )`, 'g'), (k, c) => colour(c, k as 'hair' | 'eyes'))
  take(new RegExp(`(?<=^ (?:is|are) (?:it|she|he|they) (?:a )?)(blonde?|brunette|ginger)(?= $)`, 'g'), c => colour(c, 'hair'))
  take(/(?<= )((?:very )?(?:short|medium|long)) hair(?:ed)?(?= )/g, long); take(/(?<= )hair (?:is |are )?(?:her |his |their )?((?:very )?(?:short|medium|long))(?= )/g, long)
  for (const [w, own, k] of VOCAB) if (s.includes(` ${w} `)) take(new RegExp(`(?<= )${w}(?= )`, 'g'), () => (t![k]?.includes(own) ? 'yes' : unsure.has(own) ? null : 'no'))
  if (!said.length || s.trim().split(/\s+/).some(w => w && !FILL.has(w)) || said.includes(null)) return null
  return said.every(a => a === said[0]) ? said[0] : 'partly'
}
