/** Tier lists: which ones you're on, and sorting. Shown at once, then sent. */
import type { TierItem, TierList } from '../../../shared/types.ts'
import { api, errorText } from '../lib/api.ts'
import { store } from './joints.ts'
import { toast } from './ui.ts'

const order = (a: TierItem, b: TierItem) => a.pos - b.pos || (a.id < b.id ? -1 : 1)
const withItems = (t: TierList, items: TierItem[], gone: string[] = []): TierList => { const out = new Set([...gone, ...items.map(i => i.id)]); return { ...t, items: [...t.items.filter(i => !out.has(i.id)), ...items].sort(order) } }
const here = (id: number): TierList | undefined => tiers.use.getState().all[id]
export const tiers = store<TierList>('tiers', 'tiers', (e): TierList | number | null | undefined => {
  if (e.t === 'tier') return e.tier
  if (e.t === 'tier-gone') return e.id
  if (e.t !== 'tier-items') return undefined
  const t = here(e.tier)
  return t ? withItems(t, e.items, e.gone) : null
})
const put = (id: number, items: TierItem[], gone?: string[]) => tiers.use.setState(s => (s.all[id] ? { all: { ...s.all, [id]: withItems(s.all[id], items, gone) } } : s))
const failed = (e: unknown) => { toast(errorText(e)); void tiers.load() }

/** Between which positions something goes in a row: before another, or at the end. */
function between(t: TierList, row: string | null, before: string | null, but?: string) {
  const inRow = t.items.filter(i => i.row === row && i.id !== but), at = before ? inRow.findIndex(i => i.id === before) : -1
  const b = at < 0 ? undefined : inRow[at].pos, a = at < 0 ? inRow.at(-1)?.pos : inRow[at - 1]?.pos
  return [a ?? (b ?? 1) - 1, b ?? (a ?? 0) + 1] as const
}
export function moveItem(id: number, item: string, row: string | null, before: string | null = null) {
  const t = here(id), it = t?.items.find(i => i.id === item)
  if (!t || !it || before === item) return
  const [a, b] = between(t, row, before, item), pos = (a + b) / 2
  put(id, [{ ...it, row, pos }])
  api('PATCH', `/tiers/${id}/items/${item}`, { row, pos }).catch(failed)
}
/** The same artwork or character isn't put on a list twice. */
export const sameAs = (i: Pick<TierItem, 'art' | 'link'>) => i.art?.key ?? i.link
export type NewItem = Pick<TierItem, 'title' | 'sub' | 'src' | 'link' | 'art' | 'explicit'>
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(9)), b => b.toString(16).padStart(2, '0')).join('')
export async function addItems(id: number, given: NewItem[], row: string | null = null, before: string | null = null) {
  const t = here(id)
  if (!t) return
  const had = new Set(t.items.map(sameAs)), list = given.filter(g => !had.has(sameAs(g)))
  if (!list.length) return void toast(given.length > 1 ? 'All of these are on the list already.' : 'That’s on the list already.')
  const [a, b] = between(t, row, before), step = (b - a) / (list.length + 1)
  try { for (let i = 0; i < list.length; i += 40) await api('POST', `/tiers/${id}/items`, { items: list.slice(i, i + 40).map((g, k) => ({ ...g, id: newId(), row, pos: a + step * (i + k + 1) })) }) } catch (e) { toast(errorText(e)) }
}
export function dropItem(id: number, item: TierItem) {
  put(id, [], [item.id])
  const { by: _, ...back } = item
  api('DELETE', `/tiers/${id}/items/${item.id}`).then(() => toast('Taken off the list.', { label: 'Undo', run: () => void api('POST', `/tiers/${id}/items`, { items: [back] }).catch(failed) }), failed)
}
