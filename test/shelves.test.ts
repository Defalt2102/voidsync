import assert from 'node:assert/strict'
import { test } from 'node:test'
import { blockOrder, meta } from '../web/src/blocks/meta.ts'

test('every block stands on exactly one shelf of the menu', () => {
  assert.deepEqual([...blockOrder].sort(), Object.keys(meta).sort())
})
