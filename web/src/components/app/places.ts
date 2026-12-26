/** Application mode: which board belongs to what's open. A group shows the blocks of its own board, everything else those of the board one was on. */
import { useEffect, useRef } from 'react'
import type { Block, Conversation, Desk } from '../../../../shared/types.ts'
import { api, errorText } from '../../lib/api.ts'
import { useApp, open, type Place } from '../../state/app.ts'
import { allBoards, change, switchBoard, useBoard } from '../../state/board.ts'
import { deskId, desks, keyOf } from '../../state/desks.ts'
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
export const listed = (blocks: Record<string, Block>) => Object.values(blocks).filter(b => b.type !== 'chat' && b.type !== 'group').sort((a, b) => (a.config.seat ?? 1e4) - (b.config.seat ?? 1e4) || orderOf(a) - orderOf(b))
/** Puts a block before another, or at the end of a part of the list. */
export function seat(id: string, before: string | null, group: string | undefined) {
  const { blocks } = useBoard.getState(), all = listed(blocks).filter(b => b.id !== id), it = blocks[id]
  if (!it || before === id) return
  const at = before ? all.findIndex(b => b.id === before) : all.length
  all.splice(at, 0, it)
  change(Object.fromEntries(all.map((b, i) => [b.id, { config: { ...b.config, seat: i }, ...(b.id === id && b.group !== group && !group && { group: undefined }) }])), true)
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
