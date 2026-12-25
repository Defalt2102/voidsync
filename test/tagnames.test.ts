import assert from 'node:assert/strict'
import { test } from 'node:test'
import { asTag, asWords, bare, pickHit, withoutSeason } from '../web/src/lib/tagwords.ts'

test('tags from one site to the other', () => {
  assert.equal(asTag(' Cat  Ears '), 'cat_ears'); assert.equal(asWords('miku_(vocaloid)'), 'miku'); assert.equal(bare('初音ミク1000users入り'), '初音ミク')
  const hits = [{ value: 'cat_ear_headphones', kind: 'tag', also: '猫耳ヘッドホン' }, { value: 'cat_ears', kind: 'tag', also: '猫耳' }]
  assert.equal(pickHit(hits, '猫耳')?.value, 'cat_ears'); assert.equal(pickHit(hits, '猫'), undefined); assert.equal(pickHit(hits, 'cat', 'series'), undefined)
  assert.equal(pickHit([{ value: 'frieren', kind: 'character' }, { value: 'sousou_no_frieren', kind: 'series' }], 'sousou_no', 'series')?.value, 'sousou_no_frieren')
})
test('a later season is tagged like the first', () => {
  for (const [a, b] of [['葬送のフリーレン 第2期', '葬送のフリーレン'], ['Oshi no Ko Season 3', 'Oshi no Ko'], ['Re:Zero 3rd Season Part 2', 'Re:Zero'], ['Mob Psycho 100 II', 'Mob Psycho 100'], ['86', '86'], ['Season 2', 'Season 2'], ['Mushoku Tensei: Final Season', 'Mushoku Tensei']]) assert.equal(withoutSeason(a), b)
})
