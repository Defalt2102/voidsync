/** Application mode: which board belongs to what's open. A group shows the blocks of its own board, everything else those of the board one was on. */
import { knob } from '../../lib/knobs.ts'
import { useEffect, useRef } from 'react'
import type { Block, Conversation, Desk } from '../../../../shared/types.ts'
import { api, errorText } from '../../lib/api.ts'
import { useApp, open, type Place } from '../../state/app.ts'
import { membersOf } from '../../lib/mats.ts'
import { FRESH, parentOf, type Row } from '../../lib/rows.ts'
import { allBoards, change, removeAll, switchBoard, useBoard } from '../../state/board.ts'
import { deskId, desks, keyOf } from '../../state/desks.ts'
import { putOn, takeOff, together } from '../../state/groups.ts'
import { useSocial } from '../../state/social.ts'
import { toast, useUI } from '../../state/ui.ts'
import { orderOf } from '../Phone.tsx'

const groupOn = (board: string) => desks.use.getState().all[deskId(board) ?? 0]?.chat
const boardOfChat = (chat: number) => Object.values(desks.use.getState().all).find(d => d.chat === chat)
const chatOf = (id: number) => useSocial.getState().conversations.find(c => c.id === id)
/** The group whose side is shown. `null` stands for everything that's one's own. */
export function useGroup(): Conversation | null {
  const at = useApp(s => s.at), board = useBoard(s => s.board), chats = useSocial(s => s.conversations), all = desks.use(s => s.all)
  const id = at.kind === 'chat' ? at.id : at.kind === 'block' ? all[deskId(board) ?? 0]?.chat : undefined
  return chats.find(c => c.id === id && c.type === 'group') ?? null
}

/** Blocks as the sidebar lists them. Chats have a place of their own. `seat` is set by dragging, until then they go as they lie on the canvas. */
const bySeat = (a: Block, b: Block) => (a.config.seat ?? 1e4) - (b.config.seat ?? 1e4) || orderOf(a) - orderOf(b)
export const listed = (blocks: Record<string, Block>) => Object.values(blocks).filter(b => b.type !== 'chat' && b.type !== 'group').sort(bySeat)
/** The same as the list shows them: groups of the canvas with what's in them. */
export function rowsOf(blocks: Record<string, Block>): Row[] {
  const all = listed(blocks), mats = Object.values(blocks).filter(b => b.type === 'group' && all.some(x => x.group === b.id)), known = new Set(mats.map(m => m.id))
  return [...all.filter(b => !known.has(b.group ?? '')), ...mats].sort(bySeat).map(b => (b.type === 'group' ? { id: b.id, in: all.filter(x => x.group === b.id).map(x => x.id) } : { id: b.id }))
}
/** Makes the board like the list, after `id` was dropped. Groups are the ones of the canvas, so it's grouped there as well. */
export function arrange(rows: Row[], id: string) {
  const at = () => useBoard.getState().blocks, was = at()[id]?.group, now = parentOf(rows, id)
  if (!at()[id]) return
  let to = rows
  if (now === FRESH) {
    const pair = rows.find(r => r.id === FRESH)!.in!, mat = together(pair[0], pair[1])
    if (!mat) return
    to = rows.map(r => (r.id === FRESH ? { ...r, id: mat } : r))
  } else if (now !== was && at()[id].type !== 'group') { if (now) putOn(id, now); else takeOff(id) }
  // One block alone is no group.
  const left = was && now !== was ? at()[was] : undefined, on = left ? membersOf(at(), left.id) : []
  if (left && on.length < knob('group-min')) { to = to.flatMap(r => (r.id === left.id ? r.in!.map(x => ({ id: x })) : [r])); change(Object.fromEntries(on.map(b => [b.id, { group: undefined }]))); removeAll([left]) }
  const order = to.flatMap(r => [r.id, ...(r.in ?? [])])
  change(Object.fromEntries(order.flatMap((x, i) => (at()[x] && at()[x].config.seat !== i ? [[x, { config: { ...at()[x].config, seat: i } }]] : []))), true)
}

const key = (chat?: number) => (chat ? `g${chat}` : 'home')
export function openGroup(id: number) { const was = useApp.getState().last[key(id)], desk = boardOfChat(id); if (was?.kind === 'block' && desk) { switchBoard(keyOf(desk.id)); open(was) } else open({ kind: 'chat', id }) }
export function openHome() { const { last, home } = useApp.getState(); if (groupOn(useBoard.getState().board)) switchBoard(known(home)); open(last.home ?? { kind: 'friends' }) }
const known = (board: string) => (allBoards().some(b => b.id === board) && !groupOn(board) ? board : allBoards()[0].id)

/** The board of a group, made when someone first wants one. */
export async function boardFor(chat: number) {
  const had = boardOfChat(chat)
  if (had) return keyOf(had.id)
  const d = await api<Desk>('POST', `/conversations/${chat}/board`)
  desks.use.setState(s => ({ all: { ...s.all, [d.id]: d } }))
  return keyOf(d.id)
}
/** The block menu, for the board of the group that's open or one's own. */
export async function addHere(chat: number | null) {
  try { if (chat) switchBoard(await boardFor(chat)); useUI.setState({ voidOpen: true, spot: null }) } catch (e) { toast(errorText(e)) }
}

/** Keeps what's open and the board in step, whichever of them changed. */
export function useInStep() {
  const at = useApp(s => s.at), board = useBoard(s => s.board), blocks = useBoard(s => s.blocks), loaded = useBoard(s => s.loaded), chats = useSocial(s => s.loaded ? s.conversations : null), all = desks.use(s => s.all), was = useRef({ at, board })
  useEffect(() => {
    if (!loaded || !chats) return
    const before = was.current, group = groupOn(board), moved = before.board !== board
    was.current = { at, board }
    const fallback = (): Place => { const last = useApp.getState().last[key(group)], first = listed(blocks)[0]; return last?.kind === 'block' && blocks[last.id] ? last : group ? { kind: 'chat', id: group } : first ? { kind: 'block', id: first.id } : { kind: 'friends' } }
    if (!group && useApp.getState().home !== board) useApp.setState({ home: board })
    if (at.kind === 'block') { if (!blocks[at.id]) open(fallback()); else keep(group, at); return }
    // The board changed by itself, such as through a notification about it.
    if (moved && before.at === at && at.kind === 'chat' && at.id !== group && (group || chatOf(at.id)?.type === 'group')) return open(fallback())
    if (moved && before.at === at && group && at.kind !== 'chat') return open(fallback())
    if (at.kind === 'chat') {
      const chat = chats.find(c => c.id === at.id)
      if (!chat) return open({ kind: 'friends' })
      if (chat.type === 'group') { const desk = boardOfChat(chat.id); if (desk && deskId(board) !== desk.id) switchBoard(keyOf(desk.id)); else if (!desk && group) switchBoard(known(useApp.getState().home)); return keep(chat.id, at) }
    }
    if (group) switchBoard(known(useApp.getState().home))
    keep(undefined, at)
  }, [at, board, blocks, loaded, chats, all])
}
const keep = (chat: number | undefined, at: Place) => { const { last } = useApp.getState(), k = key(chat); if (at.kind !== 'new' && JSON.stringify(last[k]) !== JSON.stringify(at)) useApp.setState({ last: { ...last, [k]: at } }) }
