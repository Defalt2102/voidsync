/** Checklists. Changes show at once, and the server's version settles what several people did together. */
import { renew } from '../lib/renew.ts'
import { create } from 'zustand'
import type { Checklist, ListItem } from '../../../shared/types.ts'
import { api, ApiError, errorText, get } from '../lib/api.ts'
import { onLive, onReconnect } from '../lib/live.ts'
import { addBlock, flyTo, seek } from './board.ts'
import { useSession } from './session.ts'
import { toast } from './ui.ts'

export const useLists = create<{ lists: Record<number, Checklist>; loaded: boolean }>(() => ({ lists: {}, loaded: false }))

/** Entries with changes still on their way. What arrives meanwhile waits in `got`. */
interface Hold { n: number; base: ListItem | null; got?: ListItem | null; line: Promise<unknown> }
const holds = new Map<string, Hold>()
const order = (a: ListItem, b: ListItem) => a.pos - b.pos || (a.id < b.id ? -1 : 1)
const keyOf = (list: number, id: string) => `${list}/${id}`
const newest = (a: ListItem | null | undefined, b: ListItem | null) => (a === null || b === null ? null : a && a.rev > b.rev ? a : b)
const find = (list: number, id: string) => useLists.getState().lists[list]?.items.find(i => i.id === id) ?? null

function put(list: number, id: string, item: ListItem | null) {
  useLists.setState(s => {
    const l = s.lists[list]
    if (!l) return s
    const rest = l.items.filter(i => i.id !== id)
    return { lists: { ...s.lists, [list]: { ...l, items: item ? [...rest, item].sort(order) : rest } } }
  })
}
/** A whole list from the server. Entries being changed right now keep what the person sees. */
function take(l: Checklist): Checklist {
  const here = useLists.getState().lists[l.id]?.items ?? []
  const busy = (i: ListItem) => holds.has(keyOf(l.id, i.id))
  for (const i of l.items) { const h = holds.get(keyOf(l.id, i.id)); if (h) h.got = newest(h.got, i) }
  return { ...l, items: [...l.items.filter(i => !busy(i)), ...here.filter(busy)].sort(order) }
}

/** Shows `next` now, sends it in order, and ends on what the server has. */
async function change(list: number, id: string, next: ListItem | null, job: () => Promise<ListItem | null>): Promise<boolean> {
  const key = keyOf(list, id)
  let h = holds.get(key)
  if (!h) holds.set(key, (h = { n: 0, base: find(list, id), line: Promise.resolve() }))
  const hold = h
  hold.n++
  put(list, id, next)
  const mine = hold.line.then(job)
  hold.line = mine.catch(() => {})
  try {
    hold.got = newest(hold.got, await mine)
    return true
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) hold.got = null
    else if (hold.got === undefined) hold.got = hold.base
    toast(errorText(e))
    return false
  } finally {
    if (!--hold.n) { holds.delete(key); if (hold.got !== undefined) put(list, id, hold.got) }
  }
}
export function addItem(list: number, text: string) {
  const id = Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('')
  // Two people adding at once still get different places, so there's always room in between.
  const pos = Math.floor(Math.max(0, ...(useLists.getState().lists[list]?.items ?? []).map(i => i.pos))) + 1 + Math.random() / 2
  return change(list, id, { id, text, done: false, by: null, pos, rev: 0 }, () => api('POST', `/lists/${list}/items`, { id, text, pos }))
}
export function editItem(list: number, id: string, p: Partial<Pick<ListItem, 'text' | 'done' | 'pos'>>) {
  const i = find(list, id)
  if (!i) return
  void change(list, id, { ...i, ...p, by: p.done ? useSession.getState().me!.id : p.done === false ? null : i.by }, () => api('PATCH', `/lists/${list}/items/${id}`, p))
}
export const removeItem = (list: number, id: string) => void change(list, id, null, () => api('DELETE', `/lists/${list}/items/${id}`).then(() => null))

/** Something about the list itself. The new version arrives as an event. */
export async function listCall(method: string, path: string, body?: unknown) { try { await api(method, `/lists/${path}`, body) } catch (e) { toast(errorText(e)) } }

const keep = (l: Checklist) => useLists.setState(s => ({ lists: { ...s.lists, [l.id]: take(l) } }))
export async function createList(name: string) { const l = await api<Checklist>('POST', '/lists', { name }); keep(l); return l.id }
export async function joinList(code: string) { const l = await api<Checklist>('POST', '/lists/join', { code }); keep(l); return l.id }

let loading: Promise<void> | null = null, again = false
async function load() {
  do {
    again = false
    const all = await get<Checklist[]>('/lists')
    useLists.setState({ lists: Object.fromEntries(all.map(l => [l.id, take(l)])), loaded: true })
  } while (again)
}
const reload = () => { if (loading) again = true; else loading = load().catch(() => {}).finally(() => { loading = null }) }
/** Lists load once something on screen needs them. */
export function needLists() { if (!useLists.getState().loaded && !loading) reload() }

/** Goes to the block showing this list, or adds one. */
export function openList(id: number) {
  const b = seek(b => b.type === 'checklist' && b.config.list === id)
  if (b) flyTo(b)
  else addBlock('checklist', { list: id })
}

onLive(e => {
  if (e.t === 'social' && e.only) return
  if (e.t === 'social' && e.user) { if (loading) again = true; return useLists.setState(s => ({ lists: renew(s.lists, e.user!) })) }
  if (e.t !== 'list' && e.t !== 'list-gone' && e.t !== 'list-item' && e.t !== 'social') return
  // An answer that is on its way may be older than this.
  if (loading) again = true
  if (!useLists.getState().loaded) return
  if (e.t === 'social') reload()
  if (e.t === 'list') keep(e.list)
  if (e.t === 'list-gone') useLists.setState(s => { const { [e.id]: _, ...lists } = s.lists; return { lists } })
  if (e.t === 'list-item') {
    const h = holds.get(keyOf(e.list, e.id)), now = find(e.list, e.id)
    if (h) h.got = newest(h.got, e.item)
    else if (!e.item || !now || now.rev <= e.item.rev) put(e.list, e.id, e.item)
  }
})
onReconnect(() => { if (useLists.getState().loaded) reload() })
useSession.subscribe((s, p) => { if (!s.me && p.me) { holds.clear(); useLists.setState({ lists: {}, loaded: false }) } })
