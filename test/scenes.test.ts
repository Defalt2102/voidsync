import assert from 'node:assert/strict'
import test from 'node:test'
import { scenesOf } from '../web/src/lib/scenes.ts'

const hit = (id: number, similarity: number, more = {}) => ({ anilist: { id, title: { romaji: 'Show ' + id }, isAdult: false, ...more }, episode: 3, from: 125.4, similarity, image: 'https://api.trace.moe/image/x' })

test('scenes: one per show, sure ones only, nothing adult, three at most', () => {
  const r = scenesOf({ result: [hit(1, .97), hit(1, .96), hit(2, .95, { isAdult: true }), hit(3, .5), hit(4, .9, { title: { english: 'Four', romaji: 'Shi' } }), hit(5, .88), hit(6, .87)] })
  assert.deepEqual(r.map(s => s.id), [1, 4, 5])
  assert.deepEqual([r[0].episode, r[0].at, r[0].sure, r[1].title], ['3', 125, 97, 'Four'])
  assert.deepEqual([scenesOf(null), scenesOf({ error: 'too many' })], [[], []])
})
