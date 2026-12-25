import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dayBegan, dayEnds, energy, GAMES, isDone, open, resetAt, weekBegan, weekEnds, type Mine } from '../web/src/lib/gacha.ts'

const at = (s: string) => Date.parse(s), iso = (n: number) => new Date(n).toISOString().slice(0, 16)
test('days and weeks begin when the server says', () => {
  const asia: Mine = { id: 'genshin', server: 'Asia' }, us: Mine = { id: 'genshin', server: 'America' }, friday = at('2026-12-25T10:00Z')
  assert.equal(iso(dayBegan(asia, friday)), '2026-12-24T20:00'); assert.equal(iso(dayEnds(us, friday)), '2026-12-26T09:00')
  // Monday, 4 in the morning in Asia, is still Sunday in UTC.
  assert.equal(iso(weekBegan(asia, friday)), '2026-12-20T20:00'); assert.equal(iso(weekEnds(us, friday)), '2026-12-28T09:00')
  assert.equal(iso(weekBegan({ id: 'limbus', server: 'Global' }, friday)), '2026-12-23T21:00')
  assert.equal(resetAt({ id: 'bluearchive', server: '' }), 19 * 60); assert.equal(resetAt({ ...asia, at: 90 }), 90)
})
test('what was ticked off comes back with the next day or week', () => {
  const now = at('2026-12-25T10:00Z'), m: Mine = { id: 'genshin', server: 'Europe', done: { 'daily:Commissions': now, 'weekly:Reputation': now } }
  assert.ok(isDone(m, 'daily', 'Commissions', now + 3600_000)); assert.deepEqual(open(m, now), ['Spend resin'])
  assert.ok(!isDone(m, 'daily', 'Commissions', at('2026-12-26T03:00Z'))); assert.ok(isDone(m, 'weekly', 'Reputation', at('2026-12-26T03:00Z'))); assert.ok(!isDone(m, 'weekly', 'Reputation', at('2026-12-28T03:00Z')))
})
test('energy fills up and stops', () => {
  const m: Mine = { id: 'genshin', server: 'Europe', energy: { v: 40, at: 0 } }
  assert.deepEqual(energy(m, 80 * 60_000), { v: 50, full: 160 * 8 * 60_000 }); assert.equal(energy(m, -9000)!.v, 40); assert.equal(energy(m, 1e10)!.v, 200); assert.equal(energy({ ...m, id: 'fgo' }, 0), null)
})
test('every game has all it needs', () => { for (const g of Object.values(GAMES)) { assert.ok(g.daily.length && g.weekly.length && Object.keys(g.servers).length); assert.equal(new Set([...g.daily]).size, g.daily.length) } })
