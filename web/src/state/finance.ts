/** The Finance Planner's entries, the same on all your devices. */
import { create } from 'zustand'
import type { MoneyGroup, MoneyItem } from '../../../shared/types.ts'
import { api, errorText, get } from '../lib/api.ts'
import { onLive, onReconnect } from '../lib/live.ts'
import { useSession } from './session.ts'
import { toast } from './ui.ts'

export const useFinance = create<{ items: Record<string, MoneyItem>; loaded: boolean }>(() => ({ items: {}, loaded: false }))
let asking = false
const load = async () => {
  if (asking) return
  asking = true
  try { useFinance.setState({ items: Object.fromEntries((await get<MoneyItem[]>('/finance')).map(i => [i.id, i])), loaded: true }) } catch { /* the next change tries again */ } finally { asking = false }
}
export const needFinance = () => { if (!useFinance.getState().loaded) void load() }
const set = (id: string, item: MoneyItem | null) => useFinance.setState(s => { const { [id]: _, ...items } = s.items; return { items: item ? { ...items, [id]: item } : items } })
export const entryId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`

/** Shown at once, and taken back if the server doesn't want it. */
export async function keep(item: MoneyItem): Promise<boolean> {
  const was = useFinance.getState().items[item.id] ?? null, { id, ...rest } = item
  set(id, item)
  try { await api('PUT', `/finance/${id}`, rest); return true } catch (e) { set(id, was); toast(errorText(e)); return false }
}
export function forget(item: MoneyItem, said: string) {
  set(item.id, null)
  api('DELETE', `/finance/${item.id}`).then(() => toast(said, { label: 'Undo', run: () => void keep(item) }), e => { set(item.id, item); toast(errorText(e)) })
}

const HOME: Record<string, string> = { US: 'USD', GB: 'GBP', CH: 'CHF', JP: 'JPY', PL: 'PLN', SE: 'SEK', NO: 'NOK', DK: 'DKK', CZ: 'CZK', CA: 'CAD', AU: 'AUD', BR: 'BRL', IN: 'INR', KR: 'KRW', TR: 'TRY', MX: 'MXN' }
export const CURRENCIES = ['EUR', ...Object.values(HOME)]
export const currencyOf = (items: Record<string, MoneyItem>) => { const s = items.setup; return s?.kind === 'setup' ? s.currency : HOME[navigator.language.split('-')[1]] ?? 'EUR' }
export const useMoney = () => { const c = useFinance(s => currencyOf(s.items)); return (n: number, whole = false) => show(n, c, whole) }
export const show = (n: number, currency: string, whole = false) => (n / 100).toLocaleString('en', { style: 'currency', currency, ...((whole && Math.abs(n) >= 100_000) || n % 100 === 0 ? { maximumFractionDigits: 0 } : {}) })

/** Names and colours of what money goes to. Their icons: blocks/finance/parts.tsx. */
export const GROUPS: Record<MoneyGroup, [string, number]> = { home: ['Home', 250], food: ['Food', 60], transport: ['Transport', 185], subs: ['Subscriptions', 300], fun: ['Fun', 335], health: ['Health', 150], shopping: ['Shopping', 12], other: ['Everything else', 90] }

onLive(e => { if (e.t === 'finance' && useFinance.getState().loaded) set(e.id, e.item) })
onReconnect(() => { if (useFinance.getState().loaded) void load() })
useSession.subscribe((s, p) => { if (!s.me && p.me) useFinance.setState({ items: {}, loaded: false }) })
