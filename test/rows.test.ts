import assert from 'node:assert/strict'
import { test } from 'node:test'
import { aim, FRESH, put, type Row, type Spot, without } from '../web/src/lib/rows.ts'

/** a, group g with b and c, d. Rows are 40 high, the end of a group 8. */
const rows: Row[] = [{ id: 'a' }, { id: 'g', in: ['b', 'c'] }, { id: 'd' }]
const spots: Spot[] = [{ id: 'a', kind: 'block', top: 0, h: 40 }, { id: 'g', kind: 'head', top: 40, h: 40 }, { id: 'b', kind: 'block', group: 'g', top: 80, h: 40 }, { id: 'c', kind: 'block', group: 'g', top: 120, h: 40 }, { id: 'g', kind: 'tail', top: 160, h: 8 }, { id: 'd', kind: 'block', top: 168, h: 40 }]
const at = (y: number, id: string, group = false) => aim(spots, y, { id, group })
const ids = (r: Row[]) => r.map(x => (x.in ? `${x.id}(${x.in})` : x.id)).join(' ')

test('where a dragged block goes', () => {
  assert.deepEqual([at(5, 'd'), at(20, 'd'), at(38, 'd')], [{ before: 'a' }, { hold: 'a' }, { after: 'a' }])
  assert.deepEqual([at(45, 'd'), at(70, 'd'), at(100, 'd'), at(85, 'd')], [{ before: 'g' }, { into: 'g', at: 0 }, { after: 'b' }, { before: 'b' }])
  assert.deepEqual([at(162, 'a'), at(500, 'a'), at(-30, 'd'), at(180, 'd')], [{ after: 'g' }, { after: 'd' }, { before: 'a' }, null])
})
test('a group moves past others as a whole, and nothing goes into itself', () => {
  assert.deepEqual([at(10, 'g', true), at(30, 'g', true), at(100, 'g', true), at(200, 'g', true)], [{ before: 'a' }, { after: 'a' }, null, { after: 'd' }])
})
test('the list with it at its new place', () => {
  assert.equal(ids(put(rows, 'd', { before: 'a' })), 'd a g(b,c)'); assert.equal(ids(put(rows, 'd', { after: 'b' })), 'a g(b,d,c)')
  assert.equal(ids(put(rows, 'b', { after: 'd' })), 'a g(c) d b'); assert.equal(ids(put(rows, 'g', { after: 'd' })), 'a d g(b,c)')
  assert.equal(ids(put(rows, 'a', { into: 'g', at: 0 })), 'g(a,b,c) d'); assert.equal(ids(put(rows, 'c', { before: 'b' })), 'a g(c,b) d')
})
test('holding makes a group, which falls apart when it’s left again', () => {
  const made = put(rows, 'a', { hold: 'd' })
  assert.equal(ids(made), `g(b,c) ${FRESH}(d,a)`); assert.equal(ids(without(made, 'a')), 'g(b,c) d'); assert.equal(ids(put(made, 'a', { before: 'g' })), 'a g(b,c) d')
})
