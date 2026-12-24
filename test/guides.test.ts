import assert from 'node:assert/strict'
import test from 'node:test'
import { align } from '../web/src/lib/guides.ts'

const r = (x: number, y: number, w = 100, h = 100) => ({ x, y, w, h })
test('blocks click to sides, middles and the usual gap, and only when near', () => {
  assert.equal(align(r(4, 500), [r(0, 0)], 8, 24).x, 0)
  assert.equal(align(r(12, 500), [r(0, 0)], 8, 24).x, undefined)
  // Middle to middle, with different widths.
  assert.equal(align(r(53, 500, 100), [r(0, 0, 200)], 8, 24).x, 50)
  // Beside another one, with the gap between them.
  assert.equal(align(r(128, 40), [r(0, 0)], 8, 24).x, 124)
  // Not beside it, so there's no gap to keep.
  assert.equal(align(r(128, 400), [r(0, 0)], 8, 24).x, undefined)
  // The nearest wins, and nothing moves without a reason.
  assert.equal(align(r(3, 500), [r(0, 0), r(5, 0)], 8, 24).x, 5)
  assert.deepEqual(align(r(500, 500), [r(0, 0)], 8, 24), { lines: [] })
  // Resizing moves the right and lower side only.
  assert.deepEqual([align(r(0, 200, 196, 50), [r(0, 0, 200)], 8, 24, { x: 1, y: 0 })].map(a => [a.x, a.w, a.h]), [[undefined, 200, undefined]])
  const [line] = align(r(4, 500), [r(0, 0, 300)], 8, 24).lines
  assert.deepEqual(line, { up: true, at: 0, from: 0, to: 600 })
})
