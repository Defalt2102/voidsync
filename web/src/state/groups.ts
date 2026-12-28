/** Groups: mats that carry blocks. And focusing on one of them, or on a single block. */
import type { Block } from '../../../shared/types.ts'
import { meta } from '../blocks/meta.ts'
import { ghost } from '../lib/ghost.ts'
import { around, byPlace, HEAD, looseIn, matAt, membersOf, middle, PAD, spread } from '../lib/mats.ts'
import { addGroup, camera, change, fly, freeSpot, GRID, hits, isStacked, pack, removeAll, roomFor, setCamera, snap, toWorld, useBoard, type Camera, type Rect } from './board.ts'
import { undoLast } from './history.ts'
import { toast, useUI } from './ui.ts'

const all = () => useBoard.getState().blocks
export const nameOf = (mat: Block) => mat.title || meta.group.name

/** A block landed somewhere, or changed its size. It belongs to the mat it lies on, which grows to hold it. */
export function settle(id: string, p: Partial<Rect>, pointer?: { x: number; y: number }) {
  const blocks = all(), b = blocks[id] && { ...blocks[id], ...p }
  if (!b) return
  const resized = p.x === undefined && p.y === undefined
  const mat = resized ? blocks[b.group ?? ''] : matAt(blocks, middle(b), ...(pointer ? [pointer] : []))
  change({ [id]: { ...p, group: mat?.id }, ...(mat && { [mat.id]: around(mat, [...membersOf(blocks, mat.id).filter(m => m.id !== id), b]) }) }, true)
}
/** A new group around one block. They move over if something is in the way. */
export function wrap(id: string) {
  if (!roomFor(1)) return
  const b = all()[id], r = { x: b.x - PAD, y: b.y - HEAD, w: b.w + PAD * 2, h: b.h + HEAD + PAD }, at = freeSpot(r.w, r.h, r, id)
  change({ [id]: { x: at.x + PAD, y: at.y + HEAD } })
  addGroup(at, [id])
}
/** A new group of two blocks, where the first one lies. Gives its id. */
export function together(a: string, b: string): string | null {
  const one = all()[a], two = all()[b]
  if (!one || !two || !roomFor(1)) return null
  const w = one.w + GRID + two.w + PAD * 2, h = Math.max(one.h, two.h) + HEAD + PAD, at = freeSpot(w, h, { x: one.x - PAD, y: one.y - HEAD, w, h }, a)
  change({ [a]: { x: at.x + PAD, y: at.y + HEAD }, [b]: { x: at.x + PAD + one.w + GRID, y: at.y + HEAD } })
  return addGroup({ x: at.x, y: at.y, w, h }, [a, b])?.id ?? null
}
export function putOn(id: string, matId: string) {
  const blocks = all(), b = blocks[id], mat = blocks[matId]
  if (!b || !mat) return
  const on = membersOf(blocks, matId).filter(m => m.id !== id)
  const at = { x: mat.x + PAD, y: on.length ? Math.max(...on.map(m => m.y + m.h)) + GRID : mat.y + HEAD }
  change({ [id]: { ...at, group: matId }, [matId]: around(mat, [...on, { ...b, ...at }]) }, true)
}
export function takeOff(id: string) {
  const blocks = all(), b = blocks[id], mat = blocks[b?.group ?? '']
  if (!mat) return
  let x = mat.x + mat.w + GRID
  while (Object.values(blocks).some(o => o.id !== id && hits({ ...b, x }, o))) x += GRID
  change({ [id]: { x, group: undefined } }, true)
}

export function moveGroup(id: string, dx: number, dy: number) {
  const blocks = all()
  change(Object.fromEntries([blocks[id], ...membersOf(blocks, id)].map(b => [b.id, { x: b.x + dx, y: b.y + dy }])), true)
}
/** Never smaller than what's on it. */
export function groupSize(id: string, w: number, h: number) {
  const mat = all()[id], need = around({ x: mat.x, y: mat.y, w: meta.group.minW, h: meta.group.minH }, membersOf(all(), id))
  return { w: Math.max(need.w, snap(w)), h: Math.max(need.h, snap(h)) }
}
/** `exact` sizes line up with something and aren't put on the grid. */
export function resizeGroup(id: string, w: number, h: number, exact = false) {
  const old = all()[id], mat = { ...old, ...(exact ? { w, h } : groupSize(id, w, h)) }
  // Blocks it now reaches go onto it.
  const had = looseIn(all(), old), on = looseIn(all(), mat).filter(b => !had.includes(b))
  change({ [id]: around(mat, on), ...Object.fromEntries(on.map(b => [b.id, { group: id }])) }, true)
}
export function tidyGroup(id: string) {
  const mat = all()[id], every = membersOf(all(), id), on = every.filter(b => !b.config.lock).sort(byPlace)
  if (!on.length) return
  // Around the locked ones.
  const held = every.filter(b => b.config.lock).map(b => ({ x: b.x - mat.x - PAD, y: b.y - mat.y - HEAD, w: b.w, h: b.h })), at = pack(on, held), whole = [...at, ...held]
  change({
    [id]: { w: Math.max(meta.group.minW, ...whole.map(r => r.x + r.w + PAD * 2)), h: Math.max(...whole.map(r => r.y + r.h)) + HEAD + PAD },
    ...Object.fromEntries(on.map((b, i) => [b.id, { x: mat.x + PAD + at[i].x, y: mat.y + HEAD + at[i].y }])),
  }, true)
  toast(`${nameOf(mat)} is tidy.`, { label: 'Undo', run: undoLast() }, 10_000)
}
/** Without `blocks`, they stay where they are. They keep its name, so undoing puts them back on. */
export function removeGroup(id: string, blocks: boolean) {
  const mat = all()[id], gone = [mat, ...(blocks ? membersOf(all(), id).filter(b => !b.config.lock) : [])]
  removeAll(gone)
  toast(blocks ? `${nameOf(mat)} fell into the void.` : `${nameOf(mat)} is ungrouped.`, { label: 'Undo', run: undoLast() })
}

/** Lights up the mat a dragged block would land on. */
let invited: string | undefined
export function invite(id?: string) {
  if (id === invited) return
  for (const [m, on] of [[invited, false], [id, true]] as const) if (m) document.querySelector(`[data-mat="${m}"]`)?.classList.toggle('inviting', on)
  invited = id
}

/** Shift and dragging across the empty canvas draws a mat. */
export function drawGroup(e: PointerEvent) {
  const from = toWorld(e.clientX, e.clientY)
  let r: Rect | null = null
  const move = (ev: PointerEvent) => {
    const to = toWorld(ev.clientX, ev.clientY), x = snap(Math.min(from.x, to.x)), y = snap(Math.min(from.y, to.y))
    r = { x, y, w: snap(Math.max(from.x, to.x)) - x, h: snap(Math.max(from.y, to.y)) - y }
    ghost(r)
  }
  const end = (ev: PointerEvent) => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end)
    document.body.classList.remove('moving'); ghost(null)
    if (r && ev.type === 'pointerup' && r.w >= 96 && r.h >= 96) addGroup({ ...r, w: Math.max(r.w, meta.group.minW), h: Math.max(r.h, meta.group.minH) })
  }
  document.body.classList.add('moving')
  addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end)
}

/* ---------- Focus. Nothing is saved: the blocks are only shown elsewhere for a while. ---------- */

let before: Camera | null = null
/** Pinned chats aren't on the mat for now. */
const present = (blocks: Record<string, Block>, id: string) => membersOf(blocks, id).filter(b => !b.config.pin)
function arrange(id: string): Camera {
  const blocks = all(), mat = blocks[id]
  const side = innerWidth < 1000 ? 12 : 24, top = 76, gap = 16, w = innerWidth - side * 2, h = innerHeight - top - side, m = middle(mat)
  if (mat.type !== 'group') {
    const r = { x: m.x - w / 2, y: m.y - h / 2, w, h }
    useBoard.setState({ focus: { id, scale: 1, rects: { [id]: r } } })
    return { s: 1, x: side - r.x, y: top - r.y }
  }
  const list = present(blocks, id).sort(byPlace).map(b => ({ id: b.id, w: b.w, h: b.h, minW: meta[b.type].minW, minH: meta[b.type].minH }))
  const { scale, rects } = spread(list, w - gap * 2, h - HEAD - gap, gap)
  const W = w / scale, H = h / scale, x = m.x - W / 2, y = m.y - H / 2
  // The name keeps its height when everything else shrinks.
  const inner = { x: x + gap / scale, y: y + HEAD / scale }
  useBoard.setState({ focus: { id, scale, rects: { [id]: { x, y, w: W, h: H }, ...Object.fromEntries(Object.entries(rects).map(([k, r]) => [k, { ...r, x: r.x + inner.x, y: r.y + inner.y }])) } } })
  return { s: scale, x: side - x * scale, y: top - y * scale }
}
export function focusOn(id: string) {
  if (isStacked()) return
  if (all()[id].type === 'group' && !present(all(), id).length) return void toast('Drag some blocks onto this group first.')
  before ??= { ...camera }
  useUI.setState({ voidOpen: false })
  fly(arrange(id))
}
export function leaveFocus() {
  const back = before
  useBoard.setState({ focus: null })
  if (back) fly(back)
}
useBoard.subscribe((s, p) => {
  if (s.focus !== p.focus) { document.body.classList.toggle('focusing', !!s.focus); if (!s.focus) before = null }
  if (!s.focus || s.blocks === p.blocks) return
  // Blocks came or went, here or in another tab.
  const { id, rects } = s.focus, on = present(s.blocks, id)
  if (!s.blocks[id]) leaveFocus()
  else if (s.blocks[id].type !== 'group') return
  else if (!on.length) leaveFocus()
  else if (on.length !== Object.keys(rects).length - 1 || on.some(b => !rects[b.id])) fly(arrange(id))
})
addEventListener('resize', () => {
  const { focus } = useBoard.getState()
  if (focus) isStacked() ? leaveFocus() : setCamera(arrange(focus.id), true)
})
// Heard first, before what's open closes itself with the same key.
addEventListener('keydown', e => {
  if (e.key !== 'Escape' || !useBoard.getState().focus || useUI.getState().panel || useUI.getState().voidOpen) return
  if ((e.target as Element).closest?.('input, textarea, [contenteditable=true]') || document.querySelector('dialog[open], dialog:popover-open, .menu, .gifs')) return
  if (useBoard.getState().settings) return useBoard.setState({ settings: null })
  leaveFocus()
}, true)
