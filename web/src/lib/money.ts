/** The Finance Planner's arithmetic. Amounts are whole cents, days are written like 2026-03-09, and nothing here knows about the screen. */
import type { Every, MoneyGroup, MoneyItem } from '../../../shared/types.ts'

export type Bill = Extract<MoneyItem, { kind: 'bill' }>
export type Income = Extract<MoneyItem, { kind: 'income' }>
export type Spent = Extract<MoneyItem, { kind: 'spent' }>
export type Goal = Extract<MoneyItem, { kind: 'goal' }>

/** "12,99", "1.234,50", "1,234.50" and "12" in cents, or null. */
export function cents(text: string): number | null {
  let s = text.replace(/[^\d.,]/g, '')
  if (!/\d/.test(s)) return null
  const at = Math.max(s.lastIndexOf('.'), s.lastIndexOf(','))
  // The last sign is the decimal one, unless it groups thousands: "1.000".
  if (at >= 0) {
    const after = s.length - at - 1, one = !/[.,]/.test(s.slice(0, at))
    s = after === 3 && (!one || !/^0/.test(s)) ? s.replace(/[.,]/g, '') : `${s.slice(0, at).replace(/[.,]/g, '')}.${s.slice(at + 1)}`
  }
  const n = Math.round(Number(s) * 100)
  return Number.isFinite(n) && n > 0 && n <= 1e12 ? n : null
}
/** One line such as "12.50 lunch" or "lunch 12,50". */
export function quick(line: string): { amount: number; name: string } | null {
  const m = line.match(/(?:^|\s)[€$£¥]?(\d[\d.,]*)\s?(?:[€$£¥]|eur|usd|gbp)?(?=\s|$)/i), amount = m && cents(m[1])
  return m && amount ? { amount, name: `${line.slice(0, m.index)} ${line.slice(m.index! + m[0].length)}`.replace(/\s+/g, ' ').trim() } : null
}

const pad = (n: number) => String(n).padStart(2, '0')
export const dayOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const dateOf = (day: string) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d) }
export const monthOf = (day: string) => day.slice(0, 7)
export const addMonths = (month: string, n: number) => { const [y, m] = month.split('-').map(Number), all = y * 12 + m - 1 + n; return `${Math.floor(all / 12)}-${pad((all % 12) + 1)}` }
export const lastOf = (month: string) => { const [y, m] = month.split('-').map(Number); return `${month}-${pad(new Date(y, m, 0).getDate())}` }
/** Whole days from one to the other, also across a change of the clocks. */
export const daysTo = (from: string, to: string) => Math.round((dateOf(to).getTime() - dateOf(from).getTime()) / 86_400_000)

const STEP: Record<Exclude<Every, 'week'>, number> = { month: 1, quarter: 3, year: 12 }
/** Every day it's due between two days, both included. Someone who pays on the 31st pays on the last day of shorter months. */
export function dues(it: { day: string; every: Every }, from: string, to: string): string[] {
  const out: string[] = []
  if (it.every === 'week') {
    const start = dateOf(from), ahead = (((daysTo(it.day, from) % 7) + 7) % 7), d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + (ahead ? 7 - ahead : 0))
    for (; dayOf(d) <= to; d.setDate(d.getDate() + 7)) out.push(dayOf(d))
    return out
  }
  const step = STEP[it.every], date = it.day.slice(8), first = monthOf(it.day)
  for (let m = monthOf(from); m <= monthOf(to); m = addMonths(m, 1)) {
    const apart = (Number(m.slice(0, 4)) - Number(first.slice(0, 4))) * 12 + Number(m.slice(5)) - Number(first.slice(5))
    if (apart % step) continue
    const last = lastOf(m), day = `${m}-${date}` > last ? last : `${m}-${date}`
    if (day >= from && day <= to) out.push(day)
  }
  return out
}
export const nextDue = (it: { day: string; every: Every }, today: string) => (it.day > today ? it.day : dues(it, today, lastOf(addMonths(monthOf(today), 12)))[0])
/** What it comes to in an average month. */
export const perMonth = (it: { amount: number; every: Every }) => (it.every === 'week' ? it.amount * 52 / 12 : it.amount / STEP[it.every])

/** What subscriptions come to in an average month. Only bills someone marked as one count, whatever kind they are. */
export const subscribed = (bills: Bill[]) => bills.reduce((n, b) => n + (b.sub && !b.paused ? perMonth(b) : 0), 0)

/** What a regular payment comes to in one month. Months before it was written down stay as they were. */
const inMonth = (it: Bill | Income, month: string) => (it.paused || month < it.since ? 0 : dues(it, `${month}-01`, lastOf(month)).length * it.amount)
export interface Month { income: number; bills: number; spent: number; left: number; groups: Map<MoneyGroup, number> }
export function monthly(items: Iterable<MoneyItem>, month: string): Month {
  const m: Month = { income: 0, bills: 0, spent: 0, left: 0, groups: new Map() }, put = (g: MoneyGroup, n: number) => { if (n) m.groups.set(g, (m.groups.get(g) ?? 0) + n) }
  for (const it of items) {
    if (it.kind === 'income') m.income += inMonth(it, month)
    if (it.kind === 'bill') { const n = inMonth(it, month); m.bills += n; put(it.group, n) }
    if (it.kind === 'spent' && monthOf(it.day) === month) { m.spent += it.amount; put(it.group, it.amount) }
  }
  m.left = m.income - m.bills - m.spent
  return m
}
/** What to put aside each month to reach a goal in time. */
export function aside(g: Goal, today: string) {
  const missing = g.amount - g.saved
  return missing <= 0 || !g.day || g.day <= today ? null : Math.ceil(missing / Math.max(1, Math.round(daysTo(today, g.day) / 30.44)))
}

const WORDS: [MoneyGroup, RegExp][] = [
  ['food', /lunch|dinner|breakfast|coffee|grocer|food|pizza|sushi|ramen|kebab|bakery|restaurant|snack|supermarket|aldi|lidl|rewe|edeka/i],
  ['transport', /bus|train|taxi|uber|fuel|gas station|petrol|ticket|parking|flight|metro/i], ['home', /rent|power|electric|water|internet|heating|furniture/i],
  ['health', /doctor|pharmacy|medicine|gym|dentist|insurance/i], ['shopping', /clothes|shoes|amazon|gift|present|book/i], ['fun', /cinema|movie|game|steam|concert|bar|party|figure|manga|gacha/i],
]
/** The kind of thing it was: as last time, or else by its words. */
export const guess = (name: string, before: Iterable<Spent>): MoneyGroup => {
  const same = [...before].filter(s => s.name.toLowerCase() === name.toLowerCase()).sort((a, b) => b.day.localeCompare(a.day))[0]
  return same?.group ?? WORDS.find(([, w]) => w.test(name))?.[0] ?? 'other'
}
