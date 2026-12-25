/** Small pieces every page of the Finance Planner uses, and the form for all kinds of entries. */
import { useState, type FormEvent, type ReactNode } from 'react'
import { Bus, CircleEllipsis, Gamepad2, HeartPulse, House, Repeat, ShoppingBag, Utensils, type LucideIcon } from 'lucide-react'
import { MONEY_GROUPS, type Every, type MoneyGroup, type MoneyItem } from '../../../../shared/types.ts'
import { Toggle } from '../../components/ui.tsx'
import { cents, dayOf, monthOf } from '../../lib/money.ts'
import { askToRemind } from '../../lib/reminders.ts'
import { currencyOf, entryId, forget, GROUPS, keep, useFinance } from '../../state/finance.ts'

const ICONS: Record<MoneyGroup, LucideIcon> = { home: House, food: Utensils, transport: Bus, subs: Repeat, fun: Gamepad2, health: HeartPulse, shopping: ShoppingBag, other: CircleEllipsis }
export const Mark = ({ g, icon }: { g: MoneyGroup; icon?: LucideIcon }) => { const Icon = icon ?? ICONS[g]; return <i className="mark" style={{ '--h': GROUPS[g][1] } as any}><Icon size={16} /></i> }
/** An amount. Blurred while they're hidden. */
export const Sum = ({ children, className = '' }: { children: ReactNode; className?: string }) => <b className={`sum ${className}`}>{children}</b>
export const Meter = ({ part, hue, over }: { part: number; hue?: number; over?: boolean }) => <div className={`meter ${over ? 'over' : ''}`} style={{ '--p': Math.max(0, Math.min(1, part || 0)), ...(hue !== undefined && { '--h': hue }) } as any}><i /></div>
export const EVERY: Record<Every, string> = { week: 'Every week', month: 'Every month', quarter: 'Every 3 months', year: 'Every year' }
export const today = () => dayOf(new Date())
const plain = (n?: number) => (n ? (n / 100).toFixed(2).replace(/\.00$/, '') : '')

type Kind = 'bill' | 'income' | 'spent' | 'goal'
const TITLES: Record<Kind, [string, string]> = { bill: ['Subscription or bill', 'Netflix, rent, phone…'], income: ['Income', 'Salary, allowance…'], spent: ['Expense', 'What was it for?'], goal: ['Savings goal', 'A trip, a new PC…'] }
/** Adds an entry, or changes `item`. */
export function Entry({ kind, item, onDone }: { kind: Kind; item?: MoneyItem; onDone: () => void }) {
  const was = item as any, [name, setName] = useState<string>(was?.name ?? ''), [amount, setAmount] = useState(plain(was?.amount)), [every, setEvery] = useState<Every>(was?.every ?? 'month'), [day, setDay] = useState<string>(was?.day ?? (kind === 'goal' ? '' : today()))
  const [group, setGroup] = useState<MoneyGroup>(was?.group ?? 'other'), [sub, setSub] = useState<boolean>(!!was?.sub), [remind, setRemind] = useState<boolean>(was?.remind ?? false), [saved, setSaved] = useState(plain(was?.saved)), [wrong, setWrong] = useState('')
  const currency = useFinance(s => currencyOf(s.items)), regular = kind === 'bill' || kind === 'income'
  function save(e: FormEvent) {
    e.preventDefault()
    const n = cents(amount), id = item?.id ?? entryId(), title = name.trim()
    if (!n) return setWrong('Write an amount, such as 12.99.')
    if (!title && kind !== 'spent') return setWrong('Give it a name.')
    const often = { name: title, amount: n, every, day, since: was?.since ?? monthOf(today()), ...(was?.paused && { paused: true }) }
    void keep(kind === 'bill' ? { id, kind, ...often, group, remind, ...(sub && { sub }) } : kind === 'income' ? { id, kind, ...often } : kind === 'spent' ? { id, kind, name: title, amount: n, day, group } : { id, kind, name: title, amount: n, saved: cents(saved) ?? 0, day: day || null })
    onDone()
  }
  return (
    <form className="entry" onSubmit={save} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onDone() } }}>
      <h3>{TITLES[kind][0]}</h3>
      <input autoFocus value={name} maxLength={80} placeholder={TITLES[kind][1]} aria-label="Name" onChange={e => setName(e.target.value)} />
      <div className="two">
        <label><span>{kind === 'goal' ? 'How much' : 'Amount'} in {currency}</span><input inputMode="decimal" value={amount} placeholder="0.00" onChange={e => { setAmount(e.target.value); setWrong('') }} /></label>
        {regular && <label><span>How often</span><select value={every} onChange={e => setEvery(e.target.value as Every)}>{Object.entries(EVERY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>}
        {kind === 'goal' && <label><span>Saved so far</span><input inputMode="decimal" value={saved} placeholder="0.00" onChange={e => setSaved(e.target.value)} /></label>}
        <label><span>{kind === 'bill' ? 'Next payment' : kind === 'income' ? 'Next time' : kind === 'goal' ? 'Until (optional)' : 'Day'}</span><input type="date" required={kind !== 'goal'} max="9999-12-31" value={day} onChange={e => setDay(e.target.value)} /></label>
        {(kind === 'bill' || kind === 'spent') && <label><span>Kind</span><select value={group} onChange={e => { setGroup(e.target.value as MoneyGroup); if (e.target.value === 'subs') setSub(true) }}>{MONEY_GROUPS.map(g => <option key={g} value={g}>{GROUPS[g][0]}</option>)}</select></label>}
      </div>
      {kind === 'bill' && <Toggle label="This is a subscription" hint="Counts towards what your subscriptions cost." on={sub} onChange={on => { setSub(on); if (on && group === 'other') setGroup('subs') }} />}
      {kind === 'bill' && <Toggle label="Remind me the day before" hint="In time to cancel it." on={remind} onChange={on => { if (on) askToRemind(); setRemind(on) }} />}
      {wrong && <p className="error" role="alert">{wrong}</p>}
      <div className="row"><button className="btn primary">{item ? 'Save' : 'Add'}</button><button type="button" className="btn" onClick={onDone}>Cancel</button>
        {item && <button type="button" className="btn danger" onClick={() => { forget(item, 'Deleted.'); onDone() }}>Delete</button>}</div>
    </form>
  )
}
