import assert from 'node:assert/strict'
import { test } from 'node:test'
import { changesOf, withChanges } from '../shared/own.ts'
import type { Block } from '../shared/types.ts'
import { arrowsOn, facing, PLAIN, retied, routes, toArrow, type Link } from '../web/src/lib/arrows.ts'

const block = (id: string, config: Block['config'] = {}): Block => ({ id, type: 'note', x: 0, y: 0, w: 100, h: 100, z: 1, config })
const link = (id: string, from: string, to: string, more: Partial<Link> = {}): Link => ({ ...PLAIN, id, from, to, ...more })
const r = (x: number, y: number) => ({ x, y, w: 100, h: 100 })

test('arrows are read with care, and only between blocks that are there', () => {
  assert.equal(toArrow('x'), null)
  assert.deepEqual(toArrow({ to: 'b', shape: 'url(#x)', width: 9, label: 'a'.repeat(200) }), { ...PLAIN, to: 'b', label: 'a'.repeat(60) })
  const on = arrowsOn({ a: block('a', { 'arrow:1': { to: 'b' }, 'arrow:2': { to: 'gone' }, 'arrow:3': { to: 'a' }, 'arrow:4': { to: 'p' }, text: 'x' }), b: block('b'), p: block('p', { pin: {} }) })
  assert.deepEqual(on.map(a => a.id), ['1'])
})
test('they leave from the sides that face each other', () => {
  assert.deepEqual(facing(r(0, 0), r(300, 20)), ['e', 'w']); assert.deepEqual(facing(r(0, 0), r(-300, 20)), ['w', 'e'])
  assert.deepEqual(facing(r(0, 0), r(20, 300)), ['s', 'n']); assert.deepEqual(facing(r(0, 0), r(20, -300)), ['n', 's'])
})
test('several at one side share it, without crossing', () => {
  const [low, high] = routes([link('1', 'a', 'low'), link('2', 'a', 'high')], { a: r(0, 0), low: r(300, 200), high: r(300, -200) })
  const y = (d: string) => +d.match(/^M\S+ (\S+?)C/)![1]
  assert.ok(y(high.d) < y(low.d)); assert.equal(y(high.d) + y(low.d), 100)
  const [there, back] = routes([link('1', 'a', 'b', { shape: 'straight' }), link('2', 'b', 'a', { shape: 'straight' })], { a: r(0, 0), b: r(300, 0) })
  assert.notEqual(there.mid.y, back.mid.y)
})
test('every shape has numbers in it, also in a tight spot', () => {
  for (const shape of ['curve', 'straight', 'angle'] as const) for (const ends of ['both', 'none'] as const) for (const b of [r(0, 0), r(110, 0), r(50, 50), r(400, 300)]) {
    const [it] = routes([link('1', 'a', 'b', { shape, ends })], { a: r(0, 0), b })
    assert.doesNotMatch(it.d + it.tips.join(), /NaN|Infinity/); assert.equal(it.tips.length, ends === 'both' ? 2 : 0)
  }
})
test('copies point at copies, and two people can add arrows to one block at once', () => {
  const config = { text: 'x', 'arrow:1': { to: 'b' }, 'arrow:2': { to: 'c' } }
  assert.deepEqual(retied(config), { text: 'x' }); assert.deepEqual(retied(config, new Map([['b', 'B']])), { text: 'x', 'arrow:1': { to: 'B' } })
  const base = block('a', { 'arrow:0': { to: 'b' } }), mine = block('a', { 'arrow:0': { to: 'b' }, 'arrow:1': { to: 'b' } }), theirs = block('a', { 'arrow:2': { to: 'c' } })
  assert.deepEqual(Object.keys(withChanges(withChanges(base, changesOf(base, mine)), changesOf(base, theirs)).config), ['arrow:1', 'arrow:2'])
})
