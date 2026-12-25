import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { MoneyItem } from '../shared/types.ts'
import { aside, cents, dues, guess, monthly, nextDue, perMonth, quick, subscribed, type Bill } from '../web/src/lib/money.ts'

test('amounts are read the German and the English way', () => {
  for (const [t, n] of [['12,99', 1299], ['12.99', 1299], ['1.234,50', 123450], ['1,234.50', 123450], ['1.000', 100000], ['0.500', 50], ['€ 7', 700], ['7,5', 750], ['1.234.567', 123456700]] as const) assert.equal(cents(t), n, t)
  for (const t of ['', 'abc', '0', '-']) assert.equal(cents(t), null, t)
  assert.deepEqual(quick('12.50 lunch with Mia'), { amount: 1250, name: 'lunch with Mia' })
  assert.deepEqual(quick('Coffee 3,20 €'), { amount: 320, name: 'Coffee' })
  assert.equal(quick('lunch'), null)
})
test('regular payments fall on the right days', () => {
  assert.deepEqual(dues({ day: '2026-01-31', every: 'month' }, '2026-02-01', '2026-04-30'), ['2026-02-28', '2026-03-31', '2026-04-30'])
  assert.deepEqual(dues({ day: '2026-01-05', every: 'week' }, '2026-03-20', '2026-04-10'), ['2026-03-23', '2026-03-30', '2026-04-06'])
  assert.deepEqual(dues({ day: '2026-11-15', every: 'quarter' }, '2026-01-01', '2026-12-31'), ['2026-02-15', '2026-05-15', '2026-08-15', '2026-11-15'])
  assert.deepEqual(dues({ day: '2024-02-29', every: 'year' }, '2026-01-01', '2027-12-31'), ['2026-02-28', '2027-02-28'])
  assert.equal(nextDue({ day: '2025-12-24', every: 'month' }, '2026-12-25'), '2027-01-24')
  assert.equal(nextDue({ day: '2025-12-25', every: 'year' }, '2026-12-25'), '2026-12-25')
  assert.equal(nextDue({ day: '2027-03-01', every: 'month' }, '2026-12-25'), '2027-03-01')
  assert.equal(perMonth({ amount: 12000, every: 'year' }), 1000)
})
test('a month adds up', () => {
  const all: MoneyItem[] = [
    { id: '1', kind: 'income', name: 'Pay', amount: 200000, every: 'month', day: '2026-12-01', since: '2026-12' },
    { id: '2', kind: 'bill', name: 'Rent', amount: 80000, every: 'month', day: '2027-01-01', since: '2026-12', group: 'home', remind: true },
    { id: '3', kind: 'bill', name: 'Old', amount: 999, every: 'month', day: '2026-12-01', since: '2026-12', group: 'subs', remind: false, paused: true },
    { id: '4', kind: 'spent', name: 'Lunch', amount: 1250, day: '2026-12-24', group: 'food' }, { id: '5', kind: 'spent', name: 'Lunch', amount: 1000, day: '2026-11-24', group: 'food' },
  ]
  const m = monthly(all, '2026-12')
  assert.deepEqual([m.income, m.bills, m.spent, m.left, m.groups.get('home'), m.groups.get('food')], [200000, 80000, 1250, 118750, 80000, 1250])
  assert.deepEqual([monthly(all, '2026-11').income, monthly(all, '2026-11').spent], [0, 1000])
  assert.equal(aside({ id: 'g', kind: 'goal', name: 'Trip', amount: 100000, saved: 40000, day: '2027-06-25' }, '2026-12-25'), 10000)
  assert.equal(guess('LUNCH', all.filter(i => i.kind === 'spent')), 'food'); assert.equal(guess('Train to Berlin', []), 'transport'); assert.equal(guess('Hm', []), 'other')
})
test('only the category Subscriptions counts as a subscription', () => {
  const bill = (more: object) => ({ id: 'x', kind: 'bill', name: 'x', amount: 1200, every: 'month', day: '2026-12-01', since: '2026-12', group: 'subs', remind: false, ...more }) as Bill
  // The mark some bills got in 1.78.0 says nothing anymore.
  assert.equal(subscribed([bill({ group: 'home', sub: true }), bill({ group: 'other' })]), 0)
  assert.equal(subscribed([bill({}), bill({ every: 'year' }), bill({ paused: true }), bill({ group: 'health' })]), 1300)
})
