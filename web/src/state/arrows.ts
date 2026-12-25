/** Drawing arrows from block to block, changing them, and taking that back. What they are is in lib/arrows.ts. */
import { create } from 'zustand'
import type { PointerEvent } from 'react'
import type { Block } from '../../../shared/types.ts'
import { arrowsFrom, facing, keyOf, MAX_ARROWS, PLAIN, sideAt, toArrow, type Arrow, type Link, type Side, type Sides, type Style } from '../lib/arrows.ts'
import { matAt } from '../lib/mats.ts'
import { nodeOf } from '../lib/motions.ts'
import { wiresFor, type Wire } from '../../../shared/wires.ts'
import { folderOf } from './bots.ts'
import { deskId } from './desks.ts'
import { chatFor } from './wires.ts'
import { boardOf, edgePan, everything, newId, switchBoard, toWorld, updateConfig, useBoard } from './board.ts'
import { recordStep, Step } from './history.ts'
import { toast } from './ui.ts'

/** The arrow whose settings are open, and where. */
export const useArrows = create<{ open: { from: string; id: string; x: number; y: number } | null }>(() => ({ open: null }))
/** The one being drawn. `to` is null over the empty canvas. */
export const draft: { now: { from: string; to: string | null; sides: Sides; at: { x: number; y: number } } | null } = { now: null }
/** Arrows seen while they were drawn here. They needn't draw themselves again. */
export const drawn = new Set<string>()
/** Set by the component that shows them. */
export const redraw = { run: () => {} }
/** New ones look like the last. */
let last: Style = PLAIN
export const lastStyle = () => last

export const readArrow = (from: string, id: string): Arrow | null => toArrow(everything()[from]?.config[keyOf(id)])
export function writeArrow(from: string, id: string, a: Arrow | null) {
  const b = everything()[from]
  if (!b) return
  if (!useBoard.getState().blocks[from]) switchBoard(boardOf(b))
  updateConfig(from, { [keyOf(id)]: a ?? undefined })
  if (a) { const { to: _, label: __, out: ___, in: ____, folder: _____, does: ______, chat: _______, ...style } = a; last = style }
}
/** Makes what became of an arrow since `before` something that can be undone. */
export const keepStep = (from: string, id: string, before: Arrow | null) => recordStep(() => swap(from, id, before))
function swap(from: string, id: string, to: Arrow | null): Step {
  const was = readArrow(from, id)
  writeArrow(from, id, to)
  return new Step(() => swap(from, id, was))
}
export function removeArrow(from: string, id: string) {
  const was = readArrow(from, id)
  if (!was) return
  useArrows.setState({ open: null })
  writeArrow(from, id, null)
  keepStep(from, id, was)
}
/** Without `sides`, it gets those that face each other now, and keeps them. */
export function connect(from: string, to: string, spot: { x: number; y: number }, sides?: Sides, seen = false, does?: string) {
  const all = everything(), b = all[from]
  if (!b || !all[to]) return
  // Between a radio and a note, say, only one way makes sense, whichever it was drawn.
  const shared = !!deskId(b.board), able = wiresFor(b.type, all[to].type, shared), wire = able[0]
  if (!wire && wiresFor(all[to].type, b.type, shared).length) return connect(to, from, spot, sides && { out: sides.in, in: sides.out }, seen, does)
  const folder = b.type === 'saved' && all[to].type === 'bot' ? folderOf(b) : undefined
  const now = arrowsFrom(b)
  // Those to blocks that are gone for good make room.
  for (const a of now) if (!all[a.to]) updateConfig(from, { [keyOf(a.id)]: undefined })
  if (now.filter(a => all[a.to]).length >= MAX_ARROWS) return void toast(`Up to ${MAX_ARROWS} arrows can start at one block.`)
  const id = newId(), [out, into] = facing(b, all[to])
  if (seen) drawn.add(id)
  writeArrow(from, id, { ...last, to, out: sides?.out ?? out, in: sides?.in ?? into, ...(folder && { folder }), ...doingNew(able.find(w => w.id === does) ?? wire, b, all[to]) }); keepStep(from, id, null)
  useArrows.setState({ open: { from, id, ...spot } })
}
/** A new arrow does what it can right away. Those from before that was possible are asked in their settings. */
const doingNew = (w: Wire | undefined, a: Block, b: Block): Partial<Arrow> => (!w || w.always ? {} : { does: w.id, ...(w.chat && { chat: chatFor(a, b) }) })
/** A group and what's on it are one already. */
const apart = (a: Block, b: Block) => a.id !== b.id && a.group !== b.id && b.group !== a.id && !b.config.pin
export const targetsOf = (b: Block) => { const far = (o: Block) => Math.hypot(o.x + o.w / 2 - b.x - b.w / 2, o.y + o.h / 2 - b.y - b.h / 2); return Object.values(useBoard.getState().blocks).filter(o => apart(b, o)).sort((x, y) => far(x) - far(y)) }
function under(from: Block, p: { x: number; y: number }) {
  // Far enough to take in the dots outside of a block.
  const { blocks } = useBoard.getState(), reach = 24, off = (b: Block) => Math.max(b.x - p.x, p.x - b.x - b.w, b.y - p.y, p.y - b.y - b.h, 0)
  const top = Object.values(blocks).filter(b => b.type !== 'group' && !b.config.pin && apart(from, b) && off(b) < reach).sort((a, b) => off(a) - off(b) || b.z - a.z)[0]
  // Its own block is in the way only where the pointer is really on it.
  if (from.type !== 'group' && !off(from) && (!top || off(top) || top.z < from.z)) return null
  const it = top ?? matAt(blocks, p)
  return it && apart(from, it) ? it : null
}
/** The link shown while drawing goes to the block under the pointer, or to the pointer. */
export const DRAFT = 'draft'
export const draftLink = (): Link | null => (draft.now ? { ...last, ...draft.now.sides, id: DRAFT, from: draft.now.from, to: draft.now.to ?? DRAFT } : null)

export function pullArrow(e: PointerEvent, from: string, out: Side) {
  if (e.button || useBoard.getState().focus) return
  e.preventDefault(); e.stopPropagation()
  const start = { x: e.clientX, y: e.clientY }, pointer = { ...start }
  let raf = 0, lit: HTMLElement | null = null
  /** Shows which block it would go to, and which side of it. */
  const light = (id: string | null, side?: Side) => {
    const node = id ? nodeOf(id) : null
    if (node !== lit) { lit?.removeAttribute('data-tied'); lit = node }
    if (side) node?.setAttribute('data-tied', side)
  }
  const tick = () => {
    raf = requestAnimationFrame(tick)
    const b = useBoard.getState().blocks[from]
    // Someone else may remove it meanwhile.
    if (!b) return end()
    edgePan(pointer)
    const at = toWorld(pointer.x, pointer.y), to = under(b, at), side = to ? sideAt(to, at) : undefined
    light(to?.id ?? null, side)
    draft.now = { from, to: to?.id ?? null, sides: { out, in: side }, at }
    redraw.run()
  }
  const move = (ev: globalThis.PointerEvent) => {
    if (ev.pointerId !== e.pointerId) return
    pointer.x = ev.clientX; pointer.y = ev.clientY
    if (raf || Math.hypot(pointer.x - start.x, pointer.y - start.y) < 5) return
    document.body.classList.add('moving', 'tying')
    // Where it would do something, and what.
    const b = useBoard.getState().blocks[from], shared = !!deskId(b?.board)
    if (b) for (const o of targetsOf(b)) { const w = wiresFor(b.type, o.type, shared)[0] ?? wiresFor(o.type, b.type, shared)[0]; if (w) nodeOf(o.id)?.setAttribute('data-wire', w.name) }
    tick()
  }
  const end = (ev?: globalThis.PointerEvent) => {
    if (ev && ev.pointerId !== e.pointerId) return
    cancelAnimationFrame(raf)
    removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', cancel); removeEventListener('keydown', keys, true)
    document.body.classList.remove('moving', 'tying')
    light(null)
    for (const n of document.querySelectorAll('[data-wire]')) n.removeAttribute('data-wire')
    const to = ev && draft.now?.to, sides = draft.now?.sides
    draft.now = null
    if (to) connect(from, to, pointer, sides, true)
    redraw.run()
  }
  const cancel = () => end()
  const keys = (k: KeyboardEvent) => { if (k.key === 'Escape') { k.preventDefault(); k.stopPropagation(); end() } }
  addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', cancel); addEventListener('keydown', keys, true)
}
