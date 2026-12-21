import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Block } from '../shared/types.ts'
import { around, matAt, spread } from '../web/src/lib/mats.ts'

const items = (n: number, w = 400, h = 500, min = 200) => Array.from({ length: n }, (_, i) => ({ id: `${i}`, w, h, minW: min, minH: min }))
test('groups: blocks share the screen evenly, without overlapping', () => {
  for (let n = 1; n <= 14; n++) {
    const { rects, scale } = spread(items(n), 1800, 900, 16), all = Object.values(rects)
    assert.equal(all.length, n)
    // Everything is covered but the gaps.
    const area = all.reduce((s, r) => s + r.w * r.h, 0) * scale * scale
    assert.ok(area > 1800 * 900 * 0.85, `${n}: ${area}`)
    for (const [i, a] of all.entries()) {
      assert.ok(a.x >= 0 && a.y >= 0 && (a.x + a.w) * scale <= 1800.01 && (a.y + a.h) * scale <= 900.01)
      for (const b of all.slice(i + 1)) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y)
    }
  }
  assert.equal(new Set(Object.values(spread(items(3), 1800, 900, 16).rects).map(r => r.y)).size, 1)
  assert.equal(new Set(Object.values(spread(items(3, 1200, 300), 900, 1200, 16).rects).map(r => r.x)).size, 1)
})
test('groups: too many blocks are shown smaller instead of squeezed', () => {
  const { rects, scale } = spread(items(12, 400, 500, 300), 1000, 600, 16)
  assert.ok(scale < 1 && Object.values(rects).every(r => r.w >= 299.9 && r.h >= 299.9))
})
test('groups: a mat grows around its blocks, and the smallest one under a point counts', () => {
  assert.deepEqual(around({ x: 0, y: 0, w: 240, h: 240 }, [{ x: 0, y: 96, w: 480, h: 240 }]), { x: -24, y: 0, w: 528, h: 360 })
  const mat = (id: string, w: number): Block => ({ id, type: 'group', x: 0, y: 0, w, h: w, z: 0, config: {} })
  const blocks = { a: mat('a', 900), b: mat('b', 300), c: { ...mat('c', 50), type: 'note' as const } }
  assert.equal(matAt(blocks, { x: 20, y: 20 })?.id, 'b')
  assert.equal(matAt(blocks, { x: 2000, y: 0 }, { x: 500, y: 20 })?.id, 'a')
  assert.equal(matAt(blocks, { x: 2000, y: 0 }), undefined)
})
