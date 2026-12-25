/** Finance Planner: what comes in, what's due, what's left. Arithmetic: lib/money.ts, entries: state/finance.ts, small pieces: finance/parts.tsx. */
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { BellRing, ChevronLeft, ChevronRight, Eye, EyeOff, Pause, Play, Plus, Wallet } from 'lucide-react'
import { MONEY_GROUPS, type MoneyGroup } from '../../../shared/types.ts'
import { IconButton, Segmented, spring } from '../components/ui.tsx'
import { addMonths, aside, cents, dateOf, dayOf, daysTo, guess, lastOf, monthly, monthOf, nextDue, perMonth, quick, subscribed, type Bill, type Goal, type Income, type Spent } from '../lib/money.ts'
import { useNow } from '../lib/time.ts'
import { CURRENCIES, currencyOf, entryId, forget, GROUPS, keep, needFinance, useFinance, useMoney } from '../state/finance.ts'
import { toast } from '../state/ui.ts'
import { Entry, EVERY, Mark, Meter, Sum, today } from './finance/parts.tsx'
import type { BlockProps } from './registry.ts'
import './finance.css'

type Tab = 'month' | 'bills' | 'spending' | 'goals'
const useItems = () => { const items = useFinance(s => s.items); return useMemo(() => { const all = Object.values(items), of = <T,>(k: string) => all.filter(i => i.kind === k) as T[]; return { all, bills: of<Bill>('bill'), income: of<Income>('income'), spent: of<Spent>('spent'), goals: of<Goal>('goal') } }, [items]) }
const nice = (day: string) => dateOf(day).toLocaleDateString('en', { weekday: 'short', month: 'short', day: 'numeric' })
const away = (n: number) => (n <= 0 ? 'Today' : n === 1 ? 'Tomorrow' : `In ${n} days`)
const move = { layout: 'position' as const, transition: spring, initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, scale: 0.95 } }

export function Head({ config, setConfig }: BlockProps) {
  return <IconButton label={config.quiet ? 'Show the amounts' : 'Hide the amounts'} aria-pressed={!!config.quiet} onClick={() => setConfig({ quiet: !config.quiet })}>{config.quiet ? <EyeOff size={16} /> : <Eye size={16} />}</IconButton>
}
export function View({ config, setConfig }: BlockProps) {
  const loaded = useFinance(s => s.loaded), tab = (config.tab ?? 'month') as Tab
  // The day changes while it's open.
  useNow()
  useEffect(needFinance, [])
  if (!loaded) return null
  return (
    <div className={`finance ${config.quiet ? 'hush' : ''}`}>
      <Segmented<Tab> label="Page" value={tab} onChange={tab => setConfig({ tab })} options={[['month', 'Month'], ['bills', 'Bills'], ['spending', 'Spending'], ['goals', 'Goals']]} />
      <div className="page scroll" key={tab}>{tab === 'month' ? <MonthPage /> : tab === 'bills' ? <BillsPage /> : tab === 'spending' ? <SpendingPage /> : <GoalsPage />}</div>
    </div>
  )
}

/** "12.50 lunch", Enter. */
function Quick() {
  const { spent } = useItems(), money = useMoney(), [line, setLine] = useState(''), it = quick(line), group = it && guess(it.name, spent)
  function add(e: FormEvent) {
    e.preventDefault()
    if (!it) return void (line.trim() && toast('Write an amount and what it was for, such as “12.50 lunch”.'))
    void keep({ id: entryId(), kind: 'spent', name: it.name, amount: it.amount, day: today(), group: group! })
    setLine('')
  }
  return <form className="jot" onSubmit={add}><input value={line} maxLength={100} placeholder="12.50 lunch" aria-label="Write down an expense" onChange={e => setLine(e.target.value)} />
    <AnimatePresence>{it && <motion.span key="h" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>{money(it.amount)}, {GROUPS[group!][0].toLowerCase()}</motion.span>}</AnimatePresence>
    <button className="btn primary" aria-label="Add the expense"><Plus size={16} /></button></form>
}

function MonthPage() {
  const { all, bills, income } = useItems(), money = useMoney(), now = today(), [month, setMonth] = useState(monthOf(now)), [adding, add] = useState(false), current = month === monthOf(now)
  const m = useMemo(() => monthly(all, month), [all, month]), out = m.bills + m.spent, most = Math.max(m.income, out, 1), days = daysTo(now, lastOf(month)) + 1
  const soon = bills.filter(b => !b.paused).map(b => ({ b, day: nextDue(b, now) })).filter(x => x.day && daysTo(now, x.day) <= 31).sort((a, b) => a.day.localeCompare(b.day))
  return <>
    <div className="months"><IconButton label="Month before" onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft size={17} /></IconButton><h3>{dateOf(`${month}-01`).toLocaleDateString('en', { month: 'long', year: 'numeric' })}</h3><IconButton label="Next month" onClick={() => setMonth(addMonths(month, 1))}><ChevronRight size={17} /></IconButton></div>
    <div className={`total ${m.left < 0 ? 'minus' : ''}`}><small>{!m.income ? 'Spent' : m.left < 0 ? 'Over by' : 'Left'}</small><Sum>{money(m.income ? Math.abs(m.left) : out)}</Sum>
      {current && m.income > 0 && m.left > 0 && <small><Sum>{money(Math.floor(m.left / days / 100) * 100)}</Sum> a day until the end of the month</small>}</div>
    <div className="flow" role="img" aria-label={`Bills ${money(m.bills)}, spent ${money(m.spent)}, income ${money(m.income)}`}><i className="b" style={{ flexGrow: m.bills / most }} /><i className="s" style={{ flexGrow: m.spent / most }} /><i className="l" style={{ flexGrow: Math.max(0, m.left) / most }} /></div>
    <dl className="legend"><div className="b"><dt>Bills</dt><dd><Sum>{money(m.bills)}</Sum></dd></div><div className="s"><dt>Spent</dt><dd><Sum>{money(m.spent)}</Sum></dd></div><div className="l"><dt>Income</dt><dd><Sum>{money(m.income)}</Sum></dd></div></dl>
    {!income.length && (adding ? <Entry kind="income" onDone={() => add(false)} /> : <button className="hintline" onClick={() => add(true)}><Wallet size={16} />Add your income to see what’s left each month</button>)}
    {current && <Quick />}
    {current && !!soon.length && <section><h4>Due next</h4><ul>{soon.slice(0, 5).map(({ b, day }) => { const n = daysTo(now, day); return <li key={b.id} className={n < 4 ? 'near' : ''}><Mark g={b.group} /><span><b>{b.name}</b><small>{away(n)}{n > 1 && `, ${nice(day)}`}</small></span><Sum>{money(b.amount)}</Sum></li> })}</ul></section>}
    <Budgets month={month} />
  </>
}
function Budgets({ month }: { month: string }) {
  const { all } = useItems(), items = useFinance(s => s.items), money = useMoney(), { groups } = useMemo(() => monthly(all, month), [all, month]), [open, setOpen] = useState<MoneyGroup | null>(null), [text, setText] = useState('')
  const limit = (g: MoneyGroup) => { const b = items[`budget-${g}`]; return b?.kind === 'budget' ? b.amount : 0 }
  const list = MONEY_GROUPS.filter(g => groups.get(g) || limit(g)).sort((a, b) => (groups.get(b) ?? 0) - (groups.get(a) ?? 0)), most = Math.max(1, ...groups.values())
  if (!list.length) return null
  function save(e: FormEvent) {
    e.preventDefault()
    const n = cents(text), id = `budget-${open}`
    if (n) void keep({ id, kind: 'budget', group: open!, amount: n }); else if (items[id]) forget(items[id], 'Budget removed.')
    setOpen(null)
  }
  return <section><h4>Where it goes</h4><ul className="budgets">{list.map(g => {
    const used = groups.get(g) ?? 0, max = limit(g)
    return <li key={g}><Mark g={g} /><div><button className="line" aria-expanded={open === g} onClick={() => { setText(max ? String(max / 100) : ''); setOpen(open === g ? null : g) }}><b>{GROUPS[g][0]}</b><small>{max ? used > max ? <><Sum>{money(used - max)}</Sum> over budget</> : <><Sum>{money(max - used)}</Sum> left</> : 'Set a budget'}</small><Sum>{money(used)}</Sum></button>
      <Meter part={used / (max || most)} hue={GROUPS[g][1]} over={!!max && used > max} />
      {open === g && <form className="limit" onSubmit={save}><input autoFocus inputMode="decimal" value={text} placeholder="A month, such as 200" aria-label={`Monthly budget for ${GROUPS[g][0]}`} onChange={e => setText(e.target.value)} /><button className="btn primary">{cents(text) || !max ? 'Save' : 'Remove'}</button></form>}</div></li>
  })}</ul></section>
}

function BillsPage() {
  const { bills, income } = useItems(), money = useMoney(), now = today(), [open, setOpen] = useState<string | null>(null)
  const on = bills.filter(b => !b.paused), each = on.reduce((n, b) => n + perMonth(b), 0), subs = subscribed(bills)
  const order = [...bills].sort((a, b) => Number(!!a.paused) - Number(!!b.paused) || nextDue(a, now).localeCompare(nextDue(b, now)))
  const row = (b: Bill | Income) => open === b.id ? <motion.li key={b.id} className="open" {...move}><Entry kind={b.kind} item={b} onDone={() => setOpen(null)} /></motion.li> : (
    <motion.li key={b.id} className={b.paused ? 'paused' : ''} {...move}><Mark g={b.kind === 'bill' ? b.group : 'other'} icon={b.kind === 'income' ? Wallet : undefined} />
      <button className="line" onClick={() => setOpen(b.id)}><b>{b.name}{b.kind === 'bill' && b.remind && <BellRing size={12} aria-label="Reminds you" />}</b><small>{b.paused ? 'Paused' : `${EVERY[b.every]}, next ${nice(nextDue(b, now))}`}{b.kind === 'bill' && b.sub && ', subscription'}</small></button><Sum>{money(b.amount)}</Sum>
      <IconButton label={b.paused ? 'Goes on' : 'Pause it'} onClick={() => { const { paused, ...rest } = b; void keep(paused ? rest : { ...rest, paused: true }) }}>{b.paused ? <Play size={14} /> : <Pause size={14} />}</IconButton></motion.li>)
  return <>
    <div className="total"><small>Every month, on average</small><Sum>{money(Math.round(each))}</Sum><small><Sum>{money(Math.round(each * 12), true)}</Sum> a year{subs > 0 && <>, {subs < each ? <Sum>{money(Math.round(subs * 12), true)}</Sum> : 'all'} of it for subscriptions</>}</small></div>
    <section><h4>Bills and subscriptions</h4><ul><AnimatePresence initial={false}>{order.map(row)}</AnimatePresence></ul>{open === 'bill' ? <Entry kind="bill" onDone={() => setOpen(null)} /> : <button className="hintline" onClick={() => setOpen('bill')}><Plus size={16} />Add a subscription or bill</button>}</section>
    <section><h4>Income</h4><ul><AnimatePresence initial={false}>{income.map(row)}</AnimatePresence></ul>{open === 'income' ? <Entry kind="income" onDone={() => setOpen(null)} /> : <button className="hintline" onClick={() => setOpen('income')}><Plus size={16} />Add income</button>}</section>
  </>
}

const PAGE = 60
function SpendingPage() {
  const { spent } = useItems(), money = useMoney(), [open, setOpen] = useState<string | null>(null), [n, more] = useState(PAGE), now = today(), before = dayOf(new Date(Date.now() - 86_400_000))
  const list = useMemo(() => [...spent].sort((a, b) => b.day.localeCompare(a.day) || b.id.localeCompare(a.id)), [spent]), days = new Map<string, Spent[]>()
  for (const s of list.slice(0, n)) days.set(s.day, [...(days.get(s.day) ?? []), s])
  return <>
    <Quick />
    {!list.length && <p className="nothing dim">Write an amount and what it was for, then press Enter.</p>}
    {[...days].map(([day, all]) => <section key={day}><h4>{day === now ? 'Today' : day === before ? 'Yesterday' : nice(day)}<Sum>{money(all.reduce((n, s) => n + s.amount, 0))}</Sum></h4><ul><AnimatePresence initial={false}>{all.map(s => open === s.id ? <motion.li key={s.id} className="open" {...move}><Entry kind="spent" item={s} onDone={() => setOpen(null)} /></motion.li>
      : <motion.li key={s.id} {...move}><Mark g={s.group} /><button className="line" onClick={() => setOpen(s.id)}><b>{s.name || GROUPS[s.group][0]}</b><small>{GROUPS[s.group][0]}</small></button><Sum>{money(s.amount)}</Sum></motion.li>)}</AnimatePresence></ul></section>)}
    {list.length > n && <button className="hintline" onClick={() => more(n + PAGE)}>Show older ones</button>}
  </>
}

function GoalsPage() {
  const { goals } = useItems(), money = useMoney(), now = today(), [open, setOpen] = useState<string | null>(null), [put, setPut] = useState<{ id: string; text: string } | null>(null)
  return <>
    <ul className="goals"><AnimatePresence initial={false}>{goals.map(g => { const done = g.saved >= g.amount, each = aside(g, now); return open === g.id ? <motion.li key={g.id} className="open" {...move}><Entry kind="goal" item={g} onDone={() => setOpen(null)} /></motion.li> : (
      <motion.li key={g.id} className={done ? 'done' : ''} {...move}><button className="line" onClick={() => setOpen(g.id)}><b>{g.name}</b><small>{done ? 'You made it!' : each ? <><Sum>{money(each)}</Sum> a month until {dateOf(g.day!).toLocaleDateString('en', { month: 'long', year: 'numeric' })}</> : <><Sum>{money(g.amount - g.saved)}</Sum> to go</>}</small></button>
        <Meter part={g.saved / g.amount} />
        <div className="of"><span><Sum>{money(g.saved)}</Sum> of <Sum>{money(g.amount)}</Sum></span>{put?.id === g.id ? <form onSubmit={e => { e.preventDefault(); const n = cents(put.text); if (n) void keep({ ...g, saved: g.saved + n }); setPut(null) }}><input autoFocus inputMode="decimal" placeholder="50" aria-label="How much you put aside" value={put.text} onChange={e => setPut({ id: g.id, text: e.target.value })} onBlur={() => { if (!put.text) setPut(null) }} /><button className="btn primary">Add</button></form>
          : !done && <button className="btn" onClick={() => setPut({ id: g.id, text: '' })}><Plus size={14} />Put aside</button>}</div></motion.li>) })}</AnimatePresence></ul>
    {open === 'goal' ? <Entry kind="goal" onDone={() => setOpen(null)} /> : <button className="hintline" onClick={() => setOpen('goal')}><Plus size={16} />{goals.length ? 'Add a goal' : 'What are you saving for?'}</button>}
  </>
}

export function Settings({ config, setConfig }: BlockProps) {
  const currency = useFinance(s => currencyOf(s.items))
  useEffect(needFinance, [])
  return <>
    <label className="field"><span className="label">Currency</span><select value={currency} onChange={e => void keep({ id: 'setup', kind: 'setup', currency: e.target.value })}>{CURRENCIES.map(c => <option key={c} value={c}>{c}, {new Intl.DisplayNames('en', { type: 'currency' }).of(c)}</option>)}</select></label>
    <p className="dim">Amounts aren’t converted when you change it.</p>
    <p className="dim">Only you see your entries, also when this block is on a shared board: everyone there sees their own. They’re kept on this server with your account.</p>
    <button className="btn" onClick={() => setConfig({ quiet: !config.quiet })}>{config.quiet ? 'Show the amounts' : 'Hide the amounts'}</button>
  </>
}
