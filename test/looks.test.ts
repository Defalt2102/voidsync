import assert from 'node:assert/strict'
import { test } from 'node:test'
import { answerTo, tell } from '../shared/looks.ts'
import { count } from '../sources/looks.ts'
import type { Traits } from '../shared/types.ts'

const yor: Traits = { hair: ['black'], eyes: ['red'], length: ['long'], style: ['hair bun'], features: ['hairband'], clothes: ['dress'], unsure: ['gloves', 'grey hair'] }
test('questions about looks answer themselves, but only when it’s certain', () => {
  const is = (q: string, a: string | null, t: Traits | null = yor) => assert.equal(answerTo(q, t, 'Female'), a, q)
  is('Does she have black hair?', 'yes'); is('black hair', 'yes'); is('Blue hair?', 'no'); is('is her hair blue?', 'no'); is('Are her eyes red?', 'yes'); is('red-eyed?', 'yes'); is('is she blonde', 'no')
  is('does she have dark brown hair', 'partly'); is('silver hair?', 'partly'); is('Hair colour black?', 'yes')
  is('long black hair?', 'yes'); is('long hair', 'yes'); is('short hair?', 'no'); is('medium hair?', 'partly'); is('Does she have long blue hair?', 'partly')
  is('does she wear glasses?', 'no'); is('Has she got a bun?', 'yes'); is('is she wearing a dress?', 'yes'); is('does she wear gloves?', null); is('black hair and red eyes', 'yes'); is('black hair and glasses?', 'partly')
  // More than looks, the other way round, or something else entirely.
  for (const q of ['does she have blue hair and a sword?', 'is she without glasses?', 'does she not have black hair?', 'blue or black hair?', 'what hair colour?', 'is she wearing a blue dress?', 'does her brother have black hair?', 'Is it Black Rock Shooter?', 'is she from Red Eyes?', 'hair?', 'Is she tall?', '']) is(q, null)
  is('is she a girl?', 'yes'); is('is it male?', 'no'); is('black hair?', null, null); is('is she a woman?', 'yes', null)
  is('cat ears?', 'yes', { features: ['animal ears', 'cat ears'], unsure: [] }); is('animal ears?', 'yes', { features: ['animal ears', 'cat ears'], unsure: [] }); is('very long hair?', 'partly'); is('long hair?', 'yes', { length: ['very long'], unsure: [] })
})
test('looks are told in plain words', () => {
  assert.equal(tell({ features: ['animal ears', 'cat ears', 'tail'], unsure: [] }, 'features'), 'Cat ears and tail')
  assert.equal(tell(yor, 'hair'), 'Black'); assert.equal(tell({ unsure: [] }, 'eyes'), '')
})
test('looks are counted from what most pictures show', () => {
  const p = (t: string, n: number) => Array.from({ length: n }, () => ({ tag_string_general: t }))
  const t = count([...p('black_hair red_eyes very_long_hair long_hair side_ponytail', 8), ...p('black_hair glasses long_hair', 1), ...p('white_hair red_eyes hat', 1), ...p('solo smile', 2)])!
  assert.deepEqual([t.hair, t.eyes, t.length, t.style, t.features], [['black'], ['red'], ['very long'], ['ponytail'], []])
  assert.ok(t.unsure.includes('glasses') && t.unsure.includes('hat')); assert.equal(count(p('black_hair', 3)), null)
})
