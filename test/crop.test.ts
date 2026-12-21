import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fitCut, whole, zoomCut } from '../web/src/lib/crop.ts'

test('crop: the square always stays covered', () => {
  // A picture twice as wide as high has room to the sides only.
  assert.deepEqual(fitCut(200, 100, { ...whole, x: 9, y: 9 }), { ...whole, x: 0.5, y: 0 })
  assert.deepEqual(fitCut(200, 100, { ...whole, x: 9, y: 9, turn: 1 }), { ...whole, x: 0, y: 0.5, turn: 1 })
  assert.equal(fitCut(100, 100, { ...whole, zoom: 3, x: -9 }).x, -1)
  assert.equal(fitCut(100, 100, { ...whole, zoom: 0.2 }).zoom, 1)
})
test('crop: zooming holds the spot under the pointer', () => {
  const c = zoomCut({ ...whole, zoom: 2, x: 0.1 }, 4, 0.3, 0)
  assert.ok(Math.abs((0.3 - c.x) / 4 - (0.3 - 0.1) / 2) < 1e-9)
})
