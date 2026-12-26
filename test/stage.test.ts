import assert from 'node:assert/strict'
import { test } from 'node:test'
import { onStage, type Spot } from '../web/src/lib/stage.ts'

const apart = (a: Spot, b: Spot) => a.x + a.w <= b.x + 0.01 || b.x + b.w <= a.x + 0.01 || a.y + a.h <= b.y + 0.01 || b.y + b.h <= a.y + 0.01
test('a stage: nothing overlaps or sticks out, whatever the size', () => {
  for (const n of [1, 2, 3, 5, 9, 30]) for (const [w, h] of [[900, 500], [320, 600], [260, 180]]) for (const first of [false, true]) {
    const s = onStage(n, first, w, h), all = [...s.spots, s.rest].filter(x => !!x), at = `${n} ${w}x${h} ${first}`
    assert.equal(s.spots.length, n, at); assert.equal(s.spots.filter(x => !x).length, s.more, at)
    for (const [i, a] of all.entries()) { assert.ok(a.x >= -0.01 && a.x + a.w <= w + 0.01 && a.y >= -0.01 && a.y + a.h <= s.height + 0.01, at); for (const b of all.slice(i + 1)) assert.ok(apart(a, b), at) }
    if (first) assert.equal(s.height, h, at)
  }
})
test('a stage: one large, the strip can be hidden, the last row stands in the middle', () => {
  assert.deepEqual(onStage(3, true, 800, 500, true), { spots: [{ x: 0, y: 0, w: 800, h: 500 }, null, null], more: 0, height: 500 })
  const [a, , c] = onStage(3, false, 800, 500).spots
  assert.ok(a!.w > 380 && Math.abs(c!.x + c!.w / 2 - 400) < 0.01)
})
