import test from 'node:test'
import assert from 'node:assert/strict'
import { moment } from '../web/src/lib/fall.ts'

const steps = Array.from({ length: 201 }, (_, i) => i / 200)
test('switching starts and ends exactly on the two pages', () => {
  for (const way of [1, -1]) {
    const a = moment(0, way, .085, 1), b = moment(1, way, .085, 1)
    assert.deepEqual([a.old.scale, Math.abs(a.old.turn), a.old.opacity, a.sky.opacity, a.hole.opacity, a.fresh.opacity], [1, 0, 1, 0, 0, 0])
    assert.deepEqual([b.near, Math.abs(b.fresh.turn), b.fresh.opacity, b.old.opacity], [1, 0, 1, 0])
  }
})
test('nothing jumps, and the hole only grows', () => {
  const all = steps.map(t => moment(t, 1, .085, 1))
  for (let i = 1; i < all.length; i++) {
    const [p, n] = [all[i - 1], all[i]]
    assert.ok(n.near >= p.near - 1e-9 && n.near - p.near < .03)
    for (const k of ['old', 'sky', 'hole', 'fresh'] as const) assert.ok(Math.abs(n[k].opacity - p[k].opacity) < .13 && Math.abs(n[k].turn - p[k].turn) < .02, `${k} at ${i}`)
  }
})
test('the old page covers the screen for as long as it’s seen', () => {
  for (const t of steps) for (const wide of [16 / 9, 21 / 9, 9 / 16]) {
    const { old } = moment(t, 1, .085, 1), a = Math.abs(old.turn) * 2 * Math.PI, k = Math.max(wide, 1 / wide)
    if (old.opacity > .02) assert.ok(old.scale >= Math.cos(a) + k * Math.sin(a) - .012, `${t} ${wide}`)
  }
})
