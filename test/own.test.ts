import assert from 'node:assert/strict'
import { test } from 'node:test'
import { bare, changesOf, common, jointOf, withChanges } from '../shared/own.ts'
import type { Block } from '../shared/types.ts'

const b = (config: Record<string, unknown> = {}, more = {}): Block => ({ id: 'a', type: 'danbooru', x: 0, y: 0, w: 400, h: 400, z: 1, config, ...more })
test('shared boards: only what changed is sent, and two changes to one block both stay', () => {
  const was = b({ tags: ['cat'], size: 'l' }, { title: 'Cats' }), moved = { ...was, x: 24 }, tagged = { ...was, config: { ...was.config, tags: ['dog'] } }
  const c = changesOf(was, moved)!
  assert.deepEqual(c, { id: 'a', top: { x: 24 }, config: {} })
  assert.deepEqual(withChanges(tagged, c), { ...tagged, x: 24 })
  assert.deepEqual(changesOf(was, { ...was, title: undefined })!.top, { title: null })
  assert.ok(!('title' in withChanges(was, { id: 'a', top: { title: null }, config: {} })))
  assert.equal(changesOf(was, { ...was, config: { ...was.config, explicit: true, open: 4 } }), null)
})
test('what is each person’s own stays out of shared boards and templates', () => {
  assert.deepEqual(common(b({ tags: [], explicit: true, sensitive: true, open: 3, pin: {} })).config, { tags: [] })
  assert.deepEqual(bare(b({ list: 4 }, { type: 'checklist', board: 'x' })), b({}, { type: 'checklist' }))
  assert.equal(bare(b({ text: 'secret' }, { type: 'note' })).config.text, '')
  assert.equal(bare(b({ text: 'hello' }, { type: 'note' }), true).config.text, 'hello')
  assert.deepEqual(jointOf(b({ room: 4 }, { type: 'radio' })), ['room', 4])
  assert.equal(jointOf(b({ list: 'x' }, { type: 'checklist' })), null)
})
