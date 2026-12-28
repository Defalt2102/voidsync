import assert from 'node:assert/strict'
import test from 'node:test'
import { inside, seats, angle, around, beside, fitting, heightOf, inRows, missing, pull, zoomed } from '../web/src/lib/pinboard.ts'

const pic = (id: string, w: number, h: number, at?: any) => ({ id, w, h, at }), near = (a: number, b: number, e = 0.1) => assert.ok(Math.abs(a - b) < e, `${a} isn't ${b}`)
test('rows fill the width and keep every shape', () => {
  const pics = [pic('a', 200, 100), pic('b', 100, 100), pic('c', 100, 200), pic('d', 300, 100)], at = inRows(pics, 400, 140)
  near(at.b.x + at.b.w / 2, 400); near(heightOf(pics[0], at.a), heightOf(pics[1], at.b)); assert.ok(at.c.y > at.a.y)
  assert.deepEqual(new Set(Object.values(at).map(p => p.z)).size, 4)
  // One that's much wider than the block still fits.
  near(inRows([pic('w', 5000, 100)], 400, 140).w.w, 400)
})
test('pictures without a place go below the others', () => {
  const at = missing([pic('a', 100, 100, { x: 0, y: 0, w: 100, r: 0, z: 7 }), pic('b', 100, 100)])
  assert.deepEqual(Object.keys(at), ['b']); assert.ok(at.b.y - at.b.w / 2 >= 50); assert.equal(at.b.z, 8)
})
test('pulling a corner keeps the opposite one and the shape', () => {
  const p = { w: 200, h: 100 }
  assert.deepEqual(pull(p, { x: 100, y: 50, w: 200, r: 0, z: 1 }, 1, 1, { x: 400, y: 200 }), { x: 200, y: 100, w: 400, r: 0, z: 1 })
  assert.deepEqual(pull(p, { x: 100, y: 50, w: 200, r: 0, z: 1 }, -1, -1, { x: 100, y: 50 }), { x: 150, y: 75, w: 100, r: 0, z: 1 })
  // Turned by a quarter, the corner at the lower right is at the lower left.
  const t = pull(p, { x: 0, y: 0, w: 200, r: 90, z: 1 }, 1, 1, { x: -150, y: 300 }); near(t.w, 400); near(t.x, -50); near(t.y, 100)
  assert.ok(pull(p, { x: 0, y: 0, w: 200, r: 0, z: 1 }, 1, 1, { x: -900, y: -900 }).w >= 24)
})
test('turning, framing and zooming', () => {
  assert.equal(angle(2, false), 0); assert.equal(angle(50, true), 45); assert.equal(angle(270, false), -90); assert.equal(angle(10.04, false), 10)
  const box = around([{ p: { w: 1, h: 1 }, at: { x: 0, y: 0, w: 100, r: 45, z: 0 } }])!; near(box.w, 141.42)
  const e = fitting({ x: -500, y: -500, w: 1000, h: 1000 }, 528, 528); near(e.s, 0.5); near(e.x, 264)
  const z = zoomed(e, 100, 100, 2); near((100 - z.x) / z.s, (100 - e.x) / e.s)
  assert.equal(fitting(null, 100, 100).s, 1)
})
test('several new pictures stand around where they were dropped', () => {
  const all = [0, 1, 2, 3].map(i => beside({ x: 10, y: 20, tall: 100 }, i, 4, 1)); near(all.reduce((s, p) => s + p.x, 0) / 4, 10); near(all.reduce((s, p) => s + p.y, 0) / 4, 20)
  assert.equal(new Set(all.map(p => `${p.x} ${p.y}`)).size, 4)
})

test('rows fill the width, keep the order, and leave the last one as it is', () => {
  const { all, height } = seats([1, 1.5, 0.7, 2, 1, 3.2, 0.5], 400, 100)
  const rows = [...new Set(all.map(s => s.y))].map(y => all.filter(s => s.y === y))
  assert.equal(all.length, 7); assert.equal(height, rows.length * 106 - 6)
  for (const row of rows.slice(0, -1)) { const end = row.at(-1)!; assert.ok(Math.abs(end.x + end.w - 400) < 0.1) }
  for (const row of rows) for (const [i, s] of row.entries()) if (i) assert.ok(Math.abs(s.x - row[i - 1].x - row[i - 1].w - 6) < 0.05)
  assert.ok(rows.at(-1)!.at(-1)!.w <= 0.5 * 100 + 0.01)
  // One wider than the block is made to fit, and nothing takes no room.
  assert.equal(seats([5], 300, 100).all[0].w, 300); assert.equal(seats([], 300, 100).height, 0)
})
test('what reaches into a part of the board is there, also when turned', () => {
  const box = { x: 0, y: 0, w: 100, h: 100 }, p = { w: 2, h: 1 }
  assert.ok(inside(box, p, { x: 50, y: 50, w: 10, r: 0, z: 0 })); assert.ok(inside(box, p, { x: 140, y: 50, w: 100, r: 45, z: 0 })); assert.ok(!inside(box, p, { x: 300, y: 50, w: 100, r: 0, z: 0 }))
})
