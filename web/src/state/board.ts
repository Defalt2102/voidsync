/** The canvas: blocks, camera, and syncing both with everything else. */
import { PHONE } from '../lib/phone.ts'
import { inApp, open as goTo } from './app.ts'
import { onBoard, WIDGET } from '../lib/widget.ts'
import { withLine } from '../../../shared/merge.ts'
import { calm } from '../lib/calm.ts'
import { create } from 'zustand'
import type { Art, TagSite, Block, BoardInfo, BoardPatch, BlockType } from '../../../shared/types.ts'
import { api, clientId, errorText, get } from '../lib/api.ts'
import { retied } from '../lib/arrows.ts'
import { around, byPlace, looseIn, matAt, membersOf } from '../lib/mats.ts'
import { playBack } from '../lib/motions.ts'
import { onLive, onReconnect } from '../lib/live.ts'
import { blockOrder, meta } from '../blocks/meta.ts'
import { arrived, deskId, desks, fetchDesks, pushDesk, reloadDesk, setDesks } from './desks.ts'
import { record, undoLast, type Before } from './history.ts'
import { useSession } from './session.ts'
import { toast, useUI } from './ui.ts'

export const GRID = 24
export const snap = (n: number) => Math.round(n / GRID) * GRID
export interface Rect { x: number; y: number; w: number; h: number }
export interface Camera { x: number; y: number; s: number }

interface Board { /** On the board that's shown, and chats pinned to the screen. */ blocks: Record<string, Block>; /** On the other boards. */ elsewhere: Record<string, Block>
  boards: BoardInfo[]; /** Shared ones, as `desk:5`. See desks.ts. */ desks: BoardInfo[]; board: string; order: string[]; loaded: boolean; spawned: Set<string>; settings: string | null
  /** The group whose name is being typed. */
  naming: string | null
  /** The group everything else makes room for, and where it and its blocks are shown. See groups.ts. */
  focus: { id: string; scale: number; rects: Record<string, Rect> } | null }
const shown = () => { try { return localStorage.getItem('voidsync-board') ?? 'main' } catch { return 'main' } }
const blank: Board = { blocks: {}, elsewhere: {}, boards: [{ id: 'main', name: 'Home' }], desks: [], board: shown(), order: [], loaded: false, spawned: new Set(), settings: null, naming: null, focus: null }
export const useBoard = create<Board>(() => blank)

/* ---------- Sync ---------- */

const dirty = new Set<string>()
const removed = new Set<string>()
/** Where the server keeps each block: `mine`, or a shared board. */
const home = new Map<string, string>()
/** Blocks just moved off a shared board, until it confirms that. */
const left = new Map<string, string>()
const placeOf = (b: Block) => (deskId(b.board) ? b.board! : 'mine')
let timer = 0

function schedule(now = false) {
  clearTimeout(timer)
  timer = window.setTimeout(() => void flush(), now ? 0 : 250)
}
async function flush(leaving = false) {
  clearTimeout(timer)
  if (!dirty.size && !removed.size) return
  const blocks = everything()
  const ids = [...dirty], gone = [...removed]
  const patches = new Map<string, BoardPatch>()
  const at = (place: string) => patches.get(place) ?? patches.set(place, { upsert: [], remove: [] }).get(place)!
  for (const id of ids) {
    const b = blocks[id]
    if (!b) continue
    const to = placeOf(b), from = home.get(id)
    if (from && from !== to) { at(from).remove.push(id); if (from !== 'mine') left.set(id, from) }
    if (left.get(id) === to) left.delete(id)
    at(to).upsert.push(b); home.set(id, to)
  }
  for (const id of gone) { at(home.get(id) ?? 'mine').remove.push(id); home.delete(id) }
  dirty.clear(); removed.clear()
  await Promise.all([...patches].map(async ([place, patch]) => {
    const desk = deskId(place)
    try { await (desk ? pushDesk(desk, patch.upsert, patch.remove, leaving) : api('PATCH', '/board', patch, leaving)) } catch (e: any) {
      // A refused change won't pass later either. Anything else is retried.
      if (e.status >= 400 && e.status < 500 && e.status !== 429) { toast(errorText(e)); if (desk) void reloadDesk(desk); return }
      for (const { id } of patch.upsert) if (everything()[id]) dirty.add(id)
      for (const id of patch.remove) if (!everything()[id]) { removed.add(id); home.set(id, place) } else home.set(id, place)
      clearTimeout(timer)
      timer = window.setTimeout(() => void flush(), 3000)
    }
  }))
}
window.addEventListener('pagehide', () => void flush(true))

function commit(blocks: Record<string, Block>) {
  const { order } = useBoard.getState()
  const ids = Object.keys(blocks)
  // Order only matters for DOM stability, so existing blocks keep their place.
  const next = [...order.filter(id => blocks[id]), ...ids.filter(id => !order.includes(id))]
  useBoard.setState({ blocks, order: next })
}
export const everything = () => ({ ...useBoard.getState().elsewhere, ...useBoard.getState().blocks })
/** Your own boards, then the shared ones. */
export const allBoards = () => { const { boards, desks } = useBoard.getState(); return [...boards, ...desks] }
/** Where groups wait that were put away. No board of its own: the block menu brings them back. */
export const AWAY = 'away'
/** Blocks of a board that's gone are on the first one. */
export const boardOf = (b: Block) => (b.board === AWAY ? AWAY : b.board && allBoards().some(x => x.id === b.board) ? b.board : 'main')
/** Sorts all blocks into the board that's shown and the others. */
function spreadOut(all: Record<string, Block>) {
  const { board } = useBoard.getState(), here: Record<string, Block> = {}, elsewhere: Record<string, Block> = {}
  for (const b of Object.values(all)) (b.config.pin || boardOf(b) === board ? here : elsewhere)[b.id] = b
  useBoard.setState({ elsewhere })
  commit(here)
}
function setBoards(boards: BoardInfo[]) {
  const all = everything()
  useBoard.setState({ boards })
  if (!allBoards().some(b => b.id === useBoard.getState().board)) return switchBoard('main')
  spreadOut(all)
}
/** What the server says about a shared board. With `whole`, that's all there is on it. */
export function takeIn(board: string, patch: BoardPatch, whole = false, by?: number) {
  const all = everything(), there = new Set(patch.upsert.map(b => b.id))
  for (const b of patch.upsert) {
    // Taken away here, or moved elsewhere. The server hears about it in a moment.
    if (!meta[b.type] || removed.has(b.id) || left.get(b.id) === board || (dirty.has(b.id) && all[b.id] && placeOf(all[b.id]) !== board)) continue
    all[b.id] = arrived(b, whole ? undefined : all[b.id]); home.set(b.id, board)
    if (whole) dirty.delete(b.id)
  }
  for (const id of whole ? Object.values(all).filter(b => home.get(b.id) === board && !there.has(b.id)).map(b => b.id) : patch.remove) if (left.get(id) === board) left.delete(id); else if (home.get(id) === board) { delete all[id]; home.delete(id); dirty.delete(id) }
  if (!allBoards().some(b => b.id === useBoard.getState().board)) { useBoard.setState({ elsewhere: all, blocks: {} }); return switchBoard('main') }
  const { board: here, blocks } = useBoard.getState()
  if (!whole && here === board) playBack(deskId(board)!, by, patch.upsert.flatMap(b => (all[b.id]?.board === board && all[b.id] !== blocks[b.id] ? all[b.id] : [])), patch.remove.filter(id => blocks[id] && !all[id]))
  spreadOut(all)
}
export async function loadBoard() {
  await flush()
  const [list, boards, shared] = await Promise.all([get<Block[]>('/board'), get<BoardInfo[]>('/boards'), fetchDesks(), desks.load()])
  useBoard.setState({ boards }); setDesks(true)
  if (!allBoards().some(b => b.id === useBoard.getState().board)) useBoard.setState({ board: 'main' })
  home.clear(); left.clear()
  const all = [...list, ...shared].filter(b => meta[b.type])
  for (const b of all) home.set(b.id, placeOf(b))
  spreadOut(Object.fromEntries(all.map(b => [b.id, b])))
  if (WIDGET) showBoardOf(WIDGET)
  useBoard.setState({ loaded: true })
}
/** A window with one block works on the board of that block, without changing which one is open elsewhere. */
export function showBoardOf(id: string) {
  const all = everything()
  if (all[id]) { useBoard.setState({ board: boardOf(all[id]) }); spreadOut(all) }
}
onLive(e => {
  if (e.t === 'boards') return setBoards(e.boards)
  if (e.t === 'note-line') {
    const all = everything(), b = all[e.block]
    if (!b) return
    const text = withLine(String(b.config.text ?? ''), e.line)
    all[b.id] = { ...b, config: { ...b.config, text } }
    // Something typed here isn't there yet, or is on its way without the line.
    if (text !== e.text) { dirty.add(b.id); schedule() }
    return spreadOut(all)
  }
  if (e.t !== 'board' || e.origin === clientId) return
  const blocks = everything()
  for (const b of e.patch.upsert) if (!dirty.has(b.id) && meta[b.type]) { blocks[b.id] = b; home.set(b.id, 'mine') }
  for (const id of e.patch.remove) if ((home.get(id) ?? 'mine') === 'mine') { delete blocks[id]; home.delete(id) }
  spreadOut(blocks)
})
onReconnect(() => void loadBoard().catch(() => {}))
useSession.subscribe((s, p) => { if (!s.me && p.me) { dirty.clear(); removed.clear(); home.clear(); left.clear(); useBoard.setState({ ...blank, board: shown() }) } })

/* ---------- Editing ---------- */

/** Several at once, so they move together everywhere. */
const placing = ['x', 'y', 'w', 'h', 'group', 'board'] as const
export function change(patches: Record<string, Partial<Block>>, now = false) {
  const blocks = { ...useBoard.getState().blocks }
  const moved = Object.entries(patches).filter(([id, p]) => blocks[id] && placing.some(k => k in p && p[k] !== blocks[id][k]))
  if (moved.length) record(Object.fromEntries(moved.map(([id]) => [id, blocks[id]])))
  for (const [id, p] of Object.entries(patches)) if (blocks[id]) { blocks[id] = { ...blocks[id], ...p }; dirty.add(id) }
  if (moved.some(([, p]) => 'board' in p)) spreadOut({ ...useBoard.getState().elsewhere, ...blocks }); else commit(blocks)
  schedule(now)
}
export const updateBlock = (id: string, p: Partial<Block>, now = false) => change({ [id]: p }, now)
export const updateConfig = (id: string, config: Record<string, unknown>) =>
  updateBlock(id, { config: { ...useBoard.getState().blocks[id]?.config, ...config } })

/** Also reaches blocks on other boards. */
export function updateAnywhere(id: string, config: Record<string, unknown>) {
  if (useBoard.getState().blocks[id]) return updateConfig(id, config)
  const all = everything(), b = all[id]
  if (!b) return
  all[id] = { ...b, config: { ...b.config, ...config } }
  dirty.add(id); spreadOut(all); schedule()
}

/** Blocks that can be added here. The Discord bot is for admins, on their own boards. So is Stable Diffusion, which they can share. */
export const offered = () => { const shared = !!deskId(useBoard.getState().board), admin = !!useSession.getState().me?.admin; return blockOrder.filter(t => (t !== 'bot' || (admin && !shared)) && (t !== 'diffusion' || admin)) }
const topZ = () => Math.max(0, ...Object.values(useBoard.getState().blocks).map(b => b.z))
export function raise(id: string) {
  // Nothing lies on top of each other there.
  if (isStacked()) return
  const b = useBoard.getState().blocks[id]
  if (b && b.z < topZ()) updateBlock(id, { z: topZ() + 1 })
}

export function insert(given: Block[]) {
  const list = given.map(b => ({ ...b, board: b.board ?? useBoard.getState().board }))
  record(Object.fromEntries(list.map(b => [b.id, null])))
  useBoard.setState(s => ({ spawned: new Set([...s.spawned, ...list.map(b => b.id)]) }))
  commit({ ...useBoard.getState().blocks, ...Object.fromEntries(list.map(b => [b.id, b])) })
  for (const b of list) { dirty.add(b.id); removed.delete(b.id) }
  schedule(true)
}
export function removeAll(list: Block[]) {
  const blocks = { ...useBoard.getState().blocks }
  record(Object.fromEntries(list.map(b => [b.id, b])))
  for (const { id } of list) { delete blocks[id]; dirty.delete(id); removed.add(id) }
  commit(blocks)
  schedule(true)
}
export function removeBlock(id: string) {
  const gone = useBoard.getState().blocks[id]
  if (!gone) return
  removeAll([gone])
  toast(`${gone.title || meta[gone.type].name} fell into the void.`, { label: 'Undo', run: undoLast() })
}
/** Puts blocks back to how they were, and returns how they are now, for the way back. */
export function restore(before: Before): Before {
  const all = everything(), inverse: Before = {}, back: string[] = []
  for (const [id, b] of Object.entries(before)) {
    const now = all[id] ?? null
    inverse[id] = now
    if (!b) { delete all[id]; dirty.delete(id); removed.add(id); continue }
    // What's in it may have changed since. That stays.
    all[id] = now ? { ...now, x: b.x, y: b.y, w: b.w, h: b.h, group: b.group, board: b.board } : b
    dirty.add(id); removed.delete(id)
    if (!now) back.push(id)
  }
  useBoard.setState(s => ({ spawned: new Set([...s.spawned, ...back]) }))
  spreadOut(all)
  schedule(true)
  // Shows what came back, or where something went.
  const one = Object.keys(before).map(id => all[id]).find(b => b && !b.config.pin)
  if (one && boardOf(one) === AWAY) return inverse
  if (one && boardOf(one) !== useBoard.getState().board) switchBoard(boardOf(one))
  const v = viewRect()
  if (one && (one.x + one.w < v.x || one.y + one.h < v.y || one.x > v.x + v.w || one.y > v.y + v.h)) setTimeout(() => flyTo(one), 60)
  return inverse
}

/* ---------- Boards ---------- */

export function switchBoard(id: string) {
  const { board, focus } = useBoard.getState()
  if (id === board) return
  if (WIDGET) return onBoard(`board:${id}`)
  const all = everything()
  clearTimeout(saveCamera); cancelAnimationFrame(flight)
  if (!focus) keepCamera(board)
  useBoard.setState({ board: id, settings: null, naming: null, focus: null })
  try { localStorage.setItem('voidsync-board', id) } catch { /* private mode */ }
  spreadOut(all)
  const c = savedCamera(id)
  if (c) setCamera(c, true); else { setCamera({ x: 0, y: 0, s: 1 }, true); if (useBoard.getState().order.length) fit() }
  if (!calm()) document.querySelector('.world')?.animate({ opacity: [0, 1] }, { duration: 260, easing: 'ease-out' })
}
const boardCall = (method: string, id: string, body?: unknown) => api(method, `/boards/${id}`, body).catch(async e => { toast(errorText(e)); await loadBoard().catch(() => {}) })
export function addBoard() {
  const { boards } = useBoard.getState()
  if (boards.length >= 12) return void toast('You can have up to 12 boards. Delete one first.')
  let n = boards.length + 1
  while (boards.some(b => b.name === `Board ${n}`)) n++
  const b = { id: newId(), name: `Board ${n}` }
  setBoards([...boards, b])
  switchBoard(b.id)
  void boardCall('PUT', b.id, { name: b.name })
  return b.id
}
export function renameBoard(id: string, name: string) {
  const { boards } = useBoard.getState()
  if (boards.find(b => b.id === id)?.name === name) return
  setBoards(boards.map(b => (b.id === id ? { ...b, name } : b)))
  void boardCall('PUT', id, { name })
}
export async function removeBoard(id: string) {
  const board = useBoard.getState().boards.find(b => b.id === id), gone = Object.values(everything()).filter(b => boardOf(b) === id && !b.config.pin)
  if (!board) return
  await flush()
  if (useBoard.getState().board === id) switchBoard('main')
  await boardCall('DELETE', id)
  toast(`${board.name} is deleted.`, { label: 'Undo', run: async () => { await boardCall('PUT', id, { name: board.name }); if (!useBoard.getState().boards.some(b => b.id === id)) setBoards([...useBoard.getState().boards, board]); if (gone.length) insert(gone); switchBoard(id) } })
}
/** Moves a block, or a group with what's on it, to another board. It keeps its place there if that's free. */
export function moveToBoard(id: string, to: string) {
  const { blocks, elsewhere } = useBoard.getState(), b = blocks[id]
  if (!b || boardOf(b) === to) return
  const there = Object.values(elsewhere).filter(o => boardOf(o) === to), on = b.type === 'group' ? membersOf(blocks, id) : []
  if (deskId(to) && [b, ...on].some(m => m.type === 'bot')) return toast('A Discord bot connection stays on your own boards.')
  if (there.length + on.length + 1 > 60) return toast('A board holds up to 60 blocks.')
  let dx = 0
  while (there.some(o => hits({ ...b, x: b.x + dx }, o))) dx += GRID * 2
  change({ [id]: { x: b.x + dx, board: to, ...(b.type !== 'group' && { group: undefined }) }, ...Object.fromEntries(on.map(m => [m.id, { x: m.x + dx, board: to }])) }, true)
  toast(`Moved to ${allBoards().find(x => x.id === to)?.name}.${deskId(to) ? ' Everyone there can use it now.' : ''}`, { label: 'Go there', run: () => switchBoard(to) })
}
/** Closes a group with what's on it, without losing anything. */
export function putAway(id: string) {
  const { blocks } = useBoard.getState(), mat = blocks[id]
  if (!mat) return
  const on = membersOf(blocks, id)
  // A chat pinned to the screen stays there.
  change({ [id]: { board: AWAY }, ...Object.fromEntries(on.map(b => [b.id, b.config.pin ? { group: undefined } : { board: AWAY }])) }, true)
  toast(`${mat.title || meta.group.name} is put away. You’ll find it in the block menu.`, { label: 'Undo', run: undoLast() })
}
export const awayGroups = (elsewhere: Record<string, Block>) => Object.values(elsewhere).filter(b => b.type === 'group' && b.board === AWAY).map(mat => ({ mat, on: membersOf(elsewhere, mat.id) }))
/** Brings a group back that was put away, by its id or that of a block on it: onto this board, or onto one's own first one instead of a shared one. */
export function takeBack(id: string) {
  const it = awayGroups(useBoard.getState().elsewhere).find(g => g.mat.id === id || g.on.some(b => b.id === id))
  if (!it) return
  if (deskId(useBoard.getState().board)) switchBoard('main')
  const { mat, on } = it, { board } = useBoard.getState()
  if (!roomFor(on.length + 1)) return
  const at = freeSpot(mat.w, mat.h), dx = at.x - mat.x, dy = at.y - mat.y, all = everything(), list = [mat, ...on]
  record(Object.fromEntries(list.map(b => [b.id, b])))
  useBoard.setState(s => ({ spawned: new Set([...s.spawned, ...list.map(b => b.id)]) }))
  for (const b of list) { all[b.id] = { ...b, x: b.x + dx, y: b.y + dy, board }; dirty.add(b.id) }
  spreadOut(all); schedule(true)
  setTimeout(() => flyTo(all[id]), 60)
}
/** Deletes one that was put away. */
export function dropAway(id: string) {
  const it = awayGroups(useBoard.getState().elsewhere).find(g => g.mat.id === id)
  if (!it) return
  const all = everything(), list = [it.mat, ...it.on]
  record(Object.fromEntries(list.map(b => [b.id, b])))
  for (const b of list) { delete all[b.id]; dirty.delete(b.id); removed.add(b.id) }
  spreadOut(all); schedule(true)
  toast(`${it.mat.title || meta.group.name} fell into the void.`, { label: 'Undo', run: undoLast() })
}
/** The block that fits best, on this board or else on another, which is then shown. */
export function seek(fits: (b: Block) => boolean) {
  const { blocks, elsewhere } = useBoard.getState(), here = Object.values(blocks).find(fits), there = here ? undefined : Object.values(elsewhere).find(fits)
  if (there) { if (boardOf(there) === AWAY) takeBack(there.id); else switchBoard(boardOf(there)) }
  return here ?? (there && useBoard.getState().blocks[there.id])
}

const GAP = GRID
export const hits = (a: Rect, b: Rect) => a.x < b.x + b.w + GAP && a.x + a.w + GAP > b.x && a.y < b.y + b.h + GAP && a.y + a.h + GAP > b.y

/** The free spot closest to the middle of the screen, or of `v`. The block `but` doesn't count. */
export function freeSpot(w: number, h: number, v = viewRect(), but?: string): Rect {
  const all = Object.values(useBoard.getState().blocks).filter(b => b.id !== but)
  const cx = snap(v.x + v.w / 2 - w / 2), cy = snap(v.y + v.h / 2 - h / 2)
  for (let ring = 0; ring < 90; ring++) {
    for (let i = -ring; i <= ring; i++) for (const [dx, dy] of [[i, -ring], [i, ring], [-ring, i], [ring, i]]) {
      const r = { x: cx + dx * GRID * 2, y: cy + dy * GRID * 2, w, h }
      if (!all.some(b => hits(r, b))) return r
    }
  }
  return { x: cx, y: cy, w, h }
}

export const spotAt = (type: BlockType, at: { x: number; y: number }, { w, h }: { w: number; h: number } = meta[type]): Rect =>
  ({ x: snap(at.x - w / 2), y: snap(at.y - h / 2), w, h })

export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(9)), b => b.toString(36)).join('')
/** Whether that many more fit. Says so if not. */
export function roomFor(n: number) {
  if (Object.keys(useBoard.getState().blocks).length + n <= 60) return true
  toast('A board holds up to 60 blocks. Drop one into the void first.')
  return false
}
/** A new mat. Blocks lying there that aren't in a group yet go onto it, or only those in `take`. */
export function addGroup(r: Rect, take?: string[]) {
  if (!roomFor(1)) return null
  const { blocks } = useBoard.getState(), on = take ? take.map(id => blocks[id]) : looseIn(blocks, r)
  const mat: Block = { id: newId(), type: 'group', ...around(r, on), z: 0, config: {} }
  insert([mat])
  change(Object.fromEntries(on.map(b => [b.id, { group: mat.id }])))
  useBoard.setState({ naming: mat.id })
  return mat
}
/** `at` is the middle of the new block, in canvas coordinates. Without it, the nearest free spot is used. */
export function addBlock(type: BlockType, config: Record<string, unknown> = {}, at?: { x: number; y: number } | null, size?: { w: number; h: number }) {
  const m = meta[type]
  if (type !== 'group' && !roomFor(1)) return null
  // Placed on a mat, it belongs there.
  const mat = at ? matAt(useBoard.getState().blocks, at) : undefined
  const place = at ? spotAt(type, at, size) : freeSpot(size?.w ?? m.w, size?.h ?? m.h)
  const b: Block | null = type === 'group' ? addGroup(place) : { id: newId(), type, ...place, z: topZ() + 1, ...(mat && { group: mat.id }), config: { ...structuredClone(m.config), ...config } }
  if (!b) return null
  if (type !== 'group') insert([b])
  if (mat && type !== 'group') change({ [mat.id]: around(mat, [b]) }, true)
  const v = viewRect()
  if (at) return b.id
  if (isStacked()) setTimeout(() => flyTo(b), 60)
  else if (b.x < v.x || b.y < v.y || b.x + b.w > v.x + v.w || b.y + b.h > v.y + v.h) setTimeout(() => flyTo(b), 60)
  return b.id
}
/** A second one, right beside the first. */
export function duplicateBlock(id: string) {
  const { blocks } = useBoard.getState(), b = blocks[id]
  if (!b) return
  if (!roomFor(1)) return
  const mat = blocks[b.group ?? '']
  let x = b.x + b.w + GAP
  while (Object.values(blocks).some(o => o !== mat && hits({ x, y: b.y, w: b.w, h: b.h }, o))) x += GRID
  const copy: Block = { ...structuredClone(b), id: newId(), x, z: topZ() + 1 }
  copy.config = retied(copy.config)
  delete copy.config.lock
  if (copy.config.pin) copy.config.pin = null
  insert([copy])
  if (mat) change({ [mat.id]: around(mat, [copy]) }, true)
  setTimeout(() => flyTo(copy), 60)
}
/** Sends a link to the player closest to hand (a watchroom for only you), or makes one. */
export function playVideo(url: string) {
  const player = Object.values(useBoard.getState().blocks).filter(b => b.type === 'room' && b.config.solo).sort((a, b) => b.z - a.z)[0], { or } = meta.room
  if (!player) return void addBlock('room', { ...or!.config, film: url, play: true }, null, or)
  updateConfig(player.id, { film: url, play: true })
  flyTo(player)
}
/** Shows an artist's works in a block of the site they're from. Its own settings stay, for when the person goes back. */
export function showArtist({ source, artistKey, artist }: Art) { if (source !== 'own' && source !== 'pinterest') showWorks(source, { key: artistKey, name: source === 'pixiv' ? artist : artistKey.replace(/_/g, ' ') }) }
/** The same for everything with a tag. */
export const showTag = (source: TagSite, tag: string) => showWorks(source, { key: tag, name: source === 'pixiv' ? tag : tag.replace(/_/g, ' '), tag: true })
/** Set by state/wires.ts: a block now shows everything with a tag, so blocks it's connected to may follow. */
export const tagShown = { then: (_block: Block, _tag: string) => {} }
/** In the block used last, unless one shows it already. */
function showWorks(source: TagSite, by: { key: string; name: string; tag?: true }) {
  const all = Object.values(useBoard.getState().blocks).filter(b => b.type === source).sort((a, b) => b.z - a.z)
  const block = all.find(b => b.config.artist?.key === by.key && !b.config.artist.tag === !by.tag) ?? all[0]
  if (!block) return void addBlock(source, { artist: by })
  updateConfig(block.id, { artist: by })
  flyTo(block)
  if (by.tag) tagShown.then(block, by.key)
}
/** With `open`, that conversation is shown in it. */
export function showChat(open?: number) {
  if (WIDGET) return onBoard(open ? `chat:${open}` : 'chats')
  if (inApp()) { useUI.setState({ voidOpen: false, panel: null, friends: false }); return goTo(open ? { kind: 'chat', id: open } : { kind: 'friends' }) }
  // On a phone it's one tap away, over whatever is there.
  if (isStacked()) return useUI.setState(s => ({ chat: { open: open ?? s.chat?.open ?? null }, voidOpen: false, panel: null }))
  const all = Object.values(useBoard.getState().blocks).filter(b => b.type === 'chat')
  const chat = (open ? seek(b => b.type === 'chat' && b.config.open === open) : undefined) ?? all[0] ?? seek(b => b.type === 'chat')
  if (!chat) return void addBlock('chat', open ? { open } : {})
  if (open && chat.config.open !== open) updateConfig(chat.id, { open })
  flyTo(chat)
}

/** Lays rectangles out without gaps, starting at 0, 0, and around those in `held`. */
export function pack(list: { w: number; h: number }[], held: Rect[] = []): Rect[] {
  const area = list.reduce((n, b) => n + (b.w + GAP) * (b.h + GAP), 0)
  const width = Math.max(snap(Math.sqrt(area * 1.25 * innerWidth / innerHeight)), ...list.map(b => b.w))
  const placed: Rect[] = []
  for (const b of list) {
    let best: Rect | null = null
    const there = [...placed, ...held], from = (all: number[]) => [0, ...all.filter(n => n >= 0)]
    const xs = from(there.map(p => p.x + p.w + GAP)).filter(x => x === 0 || x + b.w <= width)
    for (const x of xs) for (const y of from(there.map(p => p.y + p.h + GAP))) {
      if (best && (y > best.y || (y === best.y && x >= best.x))) continue
      const r: Rect = { x, y, w: b.w, h: b.h }
      if (!there.some(p => hits(r, p))) best = r
    }
    placed.push(best!)
  }
  return placed
}
/** Packs everything into a gapless layout, keeping the rough reading order. A group moves as a whole. */
export function tidy() {
  const { blocks } = useBoard.getState()
  const list = Object.values(blocks).filter(b => (b.type === 'group' || !blocks[b.group ?? '']) && !b.config.pin && !b.config.lock).sort(byPlace)
  if (!list.length) return
  const patches: Record<string, Partial<Block>> = {}
  pack(list, Object.values(blocks).filter(b => b.config.lock && !b.config.pin && !blocks[b.group ?? ''])).forEach((r, i) => {
    const b = list[i], dx = r.x - b.x, dy = r.y - b.y
    for (const m of [b, ...(b.type === 'group' ? membersOf(blocks, b.id) : [])]) patches[m.id] = { x: m.x + dx, y: m.y + dy }
  })
  const moved = Object.entries(patches).some(([id, p]) => p.x !== blocks[id].x || p.y !== blocks[id].y), board = shown(), view = { ...camera }
  change(patches, true)
  fit()
  if (!moved) return
  const back = undoLast()
  // Also looks at it from where you were.
  toast('Tidied up.', { label: 'Undo', run: () => { back(); if (shown() === board) fly(view) } }, 10_000)
}

/* ---------- Camera. Kept outside React: it moves every frame. ---------- */

const cameraKey = (board: string) => (board === 'main' ? 'voidsync-camera' : `voidsync-camera-${board}`)
function savedCamera(board: string): Camera | null {
  try { const c = JSON.parse(localStorage.getItem(cameraKey(board)) ?? ''); if (Number.isFinite(c.x + c.y + c.s) && c.s > 0) return c } catch { /* first visit */ }
  return null
}
const keepCamera = (board: string) => { if (WIDGET) return; try { localStorage.setItem(cameraKey(board), JSON.stringify(camera)) } catch { /* private mode */ } }
export const camera: Camera = savedCamera(shown()) ?? { x: 0, y: 0, s: 1 }
const cameraListeners = new Set<() => void>()
export const onCamera = (fn: () => void) => { cameraListeners.add(fn); fn(); return () => { cameraListeners.delete(fn) } }
/** Hears when the person moves the view themselves. */
const steering = new Set<() => void>()
export const onSteer = (fn: () => void) => { steering.add(fn); return () => { steering.delete(fn) } }
let saveCamera = 0
let flight = 0

/** `sure` is for flights and the like. Otherwise the view holds still while a group is in focus. */
export function setCamera(c: Partial<Camera>, sure = false) {
  const { focus } = useBoard.getState()
  if (!sure && focus) return
  if (!sure) { cancelAnimationFrame(flight); if (Object.keys(c).length) steering.forEach(f => f()) }
  Object.assign(camera, c)
  cameraListeners.forEach(f => f())
  clearTimeout(saveCamera)
  if (focus) return
  saveCamera = window.setTimeout(() => keepCamera(useBoard.getState().board), 400)
}
export const viewRect = (): Rect => ({ x: -camera.x / camera.s, y: -camera.y / camera.s, w: innerWidth / camera.s, h: innerHeight / camera.s })
export const toWorld = (px: number, py: number) => ({ x: (px - camera.x) / camera.s, y: (py - camera.y) / camera.s })
/** Near the rim of the screen, the canvas moves along with a drag. */
export function edgePan(p: { x: number; y: number }) {
  const push = (at: number, max: number, rim: number) => (at < rim ? 1 : at > max - rim ? -1 : 0) * 9
  const x = push(p.x, innerWidth, 28), y = push(p.y, innerHeight, 14)
  if (x || y) setCamera({ x: camera.x + x, y: camera.y + y })
}
export function zoomAt(px: number, py: number, factor: number) {
  const s = Math.min(2, Math.max(0.2, camera.s * factor))
  setCamera({ s, x: px - ((px - camera.x) * s) / camera.s, y: py - ((py - camera.y) * s) / camera.s })
}
export function fly(to: Camera) {
  cancelAnimationFrame(flight)
  if (calm()) return setCamera(to, true)
  const from = { ...camera }, t0 = performance.now(), ms = 620
  const step = (t: number) => {
    const k = 1 - (1 - Math.min(1, (t - t0) / ms)) ** 4
    // Interpolating scale geometrically and position around it keeps the path straight.
    const s = from.s * (to.s / from.s) ** k
    const p = Math.abs(to.s - from.s) < 1e-4 ? k : (s - from.s) / (to.s - from.s)
    setCamera({ s, x: from.x + (to.x - from.x) * p, y: from.y + (to.y - from.y) * p }, true)
    if (k < 1) flight = requestAnimationFrame(step)
  }
  flight = requestAnimationFrame(step)
}
function frame(r: Rect, maxScale: number) {
  const top = 72, bottom = 120, side = 32
  const s = Math.min(maxScale, Math.max(0.2, Math.min((innerWidth - side * 2) / r.w, (innerHeight - top - bottom) / r.h)))
  fly({ s, x: innerWidth / 2 - (r.x + r.w / 2) * s, y: top + (innerHeight - top - bottom) / 2 - (r.y + r.h / 2) * s })
}
export { PHONE } from '../lib/phone.ts'
/** One block at a time: on phones, in a window with one block, and in Application mode. There's no canvas to fly over. */
export const isStacked = () => !!WIDGET || inApp() || matchMedia(PHONE).matches
export function flyTo(b: Block) {
  if (inApp()) return b.type === 'chat' ? showChat(b.config.open ?? undefined) : b.type === 'group' ? undefined : goTo({ kind: 'block', id: b.id })
  if (b.config.pin && !isStacked()) return void document.querySelector(`[data-block="${b.id}"] .shell`)?.animate({ scale: [1, 1.05, 1] }, { duration: 380, easing: 'ease-out' })
  const { focus } = useBoard.getState()
  if (focus?.rects[b.id]) return
  if (focus) useBoard.setState({ focus: null })
  if (isStacked()) document.querySelector(`[data-block="${b.id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' })
  else frame(b, Math.max(1, camera.s))
}
export function fit() {
  useBoard.setState({ focus: null })
  const all = Object.values(useBoard.getState().blocks).filter(b => !b.config.pin)
  if (!all.length) return fly({ x: 0, y: 0, s: 1 })
  const x = Math.min(...all.map(b => b.x)), y = Math.min(...all.map(b => b.y))
  frame({ x, y, w: Math.max(...all.map(b => b.x + b.w)) - x, h: Math.max(...all.map(b => b.y + b.h)) - y }, 1)
}
