/**
 * Shared boards. Their blocks sit among all others in board.ts, marked with `desk:<id>` as their board. This keeps them in step
 * with the server, which gets only what changed, so two people can work on the same block. What's each person's own
 * (shared/own.ts) stays in this browser.
 */
import type { Block, BoardPatch, Desk } from '../../../shared/types.ts'
import { changesOf, OWN, withChanges } from '../../../shared/own.ts'
import { api, errorText, get } from '../lib/api.ts'
import { onLive } from '../lib/live.ts'
import { switchBoard, takeIn, useBoard } from './board.ts'
import { store } from './joints.ts'
import { useSession } from './session.ts'
import { toast } from './ui.ts'

export const keyOf = (id: number) => `desk:${id}`
export const deskId = (board?: string) => (board?.startsWith('desk:') ? Number(board.slice(5)) : null)
export const desks = { ...store<Desk>('desks', 'note', e => (e.t === 'desk' ? e.desk : e.t === 'desk-gone' ? e.id : undefined)), open: (id: number) => switchBoard(keyOf(id)) }

/** Each shared block as the server last had it. */
const known = new Map<string, Block>()

const place = () => `voidsync-own-${useSession.getState().me?.id}`
let own: Record<string, Record<string, unknown>> | null = null
const mine = () => { if (!own) try { own = JSON.parse(localStorage.getItem(place()) ?? '{}') } catch { own = {} } return own! }
function keepOwn(b: Block) {
  const it = Object.fromEntries(OWN.filter(k => b.config[k] !== undefined && b.config[k] !== null).map(k => [k, b.config[k]])), all = mine()
  if (JSON.stringify(it) === JSON.stringify(all[b.id] ?? {})) return
  if (Object.keys(it).length) all[b.id] = it; else delete all[b.id]
  try { localStorage.setItem(place(), JSON.stringify(all)) } catch { /* private mode */ }
}
/** Only what counts as own today: older versions kept more here. */
const withOwn = (b: Block): Block => ({ ...b, config: { ...b.config, ...Object.fromEntries(Object.entries(mine()[b.id] ?? {}).filter(([k]) => OWN.includes(k))) } })

/** Hands changes to the server. Everyone on it, this tab too, then hears how the blocks are. */
export async function pushDesk(id: number, upsert: Block[], remove: string[], leaving: boolean) {
  for (const x of remove) known.delete(x)
  const add: Block[] = [], change = []
  for (const b of upsert) {
    keepOwn(b)
    const was = known.get(b.id)
    if (!was || deskId(was.board) !== id) { add.push(b); continue }
    const c = changesOf(was, b)
    if (c) change.push(c)
  }
  if (add.length || change.length || remove.length) await api('PATCH', `/desks/${id}/blocks`, { add, change, remove }, leaving)
}
/** A block from the server, with what was changed here in the meantime and isn't there yet. */
export function arrived(b: Block, here?: Block): Block {
  const was = known.get(b.id)
  known.set(b.id, b)
  return here && was && here.board === b.board ? withChanges({ ...withOwn(b), config: { ...b.config, ...Object.fromEntries(OWN.filter(k => k in here.config).map(k => [k, here.config[k]])) } }, changesOf(was, here)) : withOwn(b)
}
export async function fetchDesks(): Promise<Block[]> {
  const all = await get<Record<string, Block[]>>('/desks/blocks')
  known.clear()
  return Object.values(all).flat().map(b => arrived(b))
}
/** How many changes of a board have come in. */
const heard = new Map<number, number>()
/** After a refused change: back to how it is for everyone. */
export async function reloadDesk(id: number): Promise<void> {
  const before = heard.get(id), blocks = await get<Block[]>(`/desks/${id}/blocks`).catch(() => null)
  if (!blocks) return
  // Something changed while the list was on its way, so it may be from before that.
  if (heard.get(id) !== before) return reloadDesk(id)
  for (const [k, b] of known) if (deskId(b.board) === id) known.delete(k)
  takeIn(keyOf(id), { upsert: blocks, remove: [] }, true)
}

onLive(e => {
  if (e.t !== 'desk-blocks') return
  heard.set(e.desk, (heard.get(e.desk) ?? 0) + 1)
  takeIn(keyOf(e.desk), e.patch as BoardPatch, false, e.by)
})
desks.use.subscribe((s, p) => {
  if (s.all === p.all || !s.loaded) return
  useBoard.getState().loaded && setDesks()
})
/** Tells the canvas which shared boards there are. */
export function setDesks(start = false) {
  const all = Object.values(desks.use.getState().all).map(d => ({ id: keyOf(d.id), name: d.name })), { desks: before, board } = useBoard.getState()
  if (JSON.stringify(all) === JSON.stringify(before)) return
  useBoard.setState({ desks: all })
  // Just joined. What's on it isn't here yet.
  if (!start) for (const d of all) if (!before.some(x => x.id === d.id)) void reloadDesk(deskId(d.id)!)
  for (const d of before) if (!all.some(x => x.id === d.id)) { takeIn(d.id, { upsert: [], remove: [] }, true); if (board === d.id) toast(`You’re not on ${d.name} anymore.`) }
}
useSession.subscribe((s, p) => { if (s.me?.id !== p.me?.id) { own = null; known.clear() } })
export const deskCall = (method: string, path: string, body?: unknown) => api(method, `/desks/${path}`, body).then(() => true, e => { toast(errorText(e)); return false })
