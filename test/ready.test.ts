import assert from 'node:assert/strict'
import { test } from 'node:test'
import { FOR_ADMINS } from '../server/board.ts'
import { blockOrder, meta } from '../web/src/blocks/meta.ts'
import { around } from '../web/src/lib/mats.ts'
import { READY } from '../web/src/lib/ready.ts'

test('templates: together they use every block people can add', () => {
  const used = new Set(READY.flatMap(t => t.blocks.map(b => b.type)))
  assert.deepEqual([...used].sort(), blockOrder.filter(t => !FOR_ADMINS.includes(t)).sort())
})
test('templates: blocks have room, don’t overlap and lie on their group', () => {
  for (const { name, blocks } of READY) {
    assert.equal(new Set(blocks.map(b => b.id)).size, blocks.length, name)
    const flat = blocks.filter(b => b.type !== 'group')
    for (const [i, a] of flat.entries()) {
      assert.ok(a.w >= meta[a.type].minW && a.h >= meta[a.type].minH, `${name}: ${a.id} is too small`)
      for (const b of flat.slice(i + 1)) assert.ok(a.x + a.w + 24 <= b.x || b.x + b.w + 24 <= a.x || a.y + a.h + 24 <= b.y || b.y + b.h + 24 <= a.y, `${name}: ${a.id} and ${b.id}`)
    }
    for (const g of blocks.filter(b => b.type === 'group')) {
      const r = { x: g.x, y: g.y, w: g.w, h: g.h }, on = flat.filter(b => b.group === g.id)
      assert.ok(on.length > 1); assert.deepEqual(around(r, on), r)
    }
  }
})
