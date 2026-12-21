/** The canvas: blocks, camera, and syncing both with everything else. */
import { create } from 'zustand'
import type { Block, BoardPatch, BlockType } from '../../../shared/types.ts'
import { api, clientId, errorText, get } from '../lib/api.ts'
import { onLive, onReconnect } from '../lib/live.ts'
import { meta } from '../blocks/meta.ts'
import { useSession } from './session.ts'
import { toast } from './ui.ts'

export const GRID = 24
export const snap = (n: number) => Math.round(n / GRID) * GRID
export interface Rect { x: number; y: number; w: number; h: number }
export interface Camera { x: number; y: number; s: number }

interface Board { blocks: Record<string, Block>; order: string[]; loaded: boolean; spawned: Set<string>; settings: string | null }
const blank: Board = { blocks: {}, order: [], loaded: false, spawned: new Set(), settings: null }
export const useBoard = create<Board>(() => blank)

/* ---------- Sync ---------- */

const dirty = new Set<string>()
const removed = new Set<string>()
let timer = 0

function schedule(now = false) {
  clearTimeout(timer)
  timer = window.setTimeout(() => void flush(), now ? 0 : 250)
}
async function flush(leaving = false) {
  clearTimeout(timer)
  if (!dirty.size && !removed.size) return
  const { blocks } = useBoard.getState()
  const ids = [...dirty], gone = [...removed]
  const patch: BoardPatch = { upsert: ids.flatMap(id => blocks[id] ?? []), remove: gone }
  dirty.clear(); removed.clear()
  try { await api('PATCH', '/board', patch, leaving) } catch (e: any) {
    // A refused change won't pass later either. Anything else is retried.
    if (e.status >= 400 && e.status < 500 && e.status !== 429) return toast(errorText(e))
    for (const id of ids) if (useBoard.getState().blocks[id]) dirty.add(id)
    for (const id of gone) if (!useBoard.getState().blocks[id]) removed.add(id)
    clearTimeout(timer)
    timer = window.setTimeout(() => void flush(), 3000)
  }
}
window.addEventListener('pagehide', () => void flush(true))

function commit(blocks: Record<string, Block>) {
  const { order } = useBoard.getState()
  const ids = Object.keys(blocks)
  // Order only matters for DOM stability, so existing blocks keep their place.
  const next = [...order.filter(id => blocks[id]), ...ids.filter(id => !order.includes(id))]
  useBoard.setState({ blocks, order: next })
}
export async function loadBoard() {
  await flush()
  const list = await get<Block[]>('/board')
  commit(Object.fromEntries(list.filter(b => meta[b.type]).map(b => [b.id, b])))
  useBoard.setState({ loaded: true })
}
onLive(e => {
  if (e.t !== 'board' || e.origin === clientId) return
  const blocks = { ...useBoard.getState().blocks }
  for (const b of e.patch.upsert) if (!dirty.has(b.id) && meta[b.type]) blocks[b.id] = b
  for (const id of e.patch.remove) delete blocks[id]
  commit(blocks)
})
onReconnect(() => void loadBoard().catch(() => {}))
useSession.subscribe((s, p) => { if (!s.me && p.me) { dirty.clear(); removed.clear(); useBoard.setState(blank) } })

/* ---------- Editing ---------- */

export function updateBlock(id: string, p: Partial<Block>, now = false) {
  const { blocks } = useBoard.getState()
  if (!blocks[id]) return
  commit({ ...blocks, [id]: { ...blocks[id], ...p } })
  dirty.add(id)
  schedule(now)
}
export const updateConfig = (id: string, config: Record<string, unknown>) =>
  updateBlock(id, { config: { ...useBoard.getState().blocks[id]?.config, ...config } })

const topZ = () => Math.max(0, ...Object.values(useBoard.getState().blocks).map(b => b.z))
export function raise(id: string) {
  const b = useBoard.getState().blocks[id]
  if (b && b.z < topZ()) updateBlock(id, { z: topZ() + 1 })
}

function insert(list: Block[]) {
  useBoard.setState(s => ({ spawned: new Set([...s.spawned, ...list.map(b => b.id)]) }))
  commit({ ...useBoard.getState().blocks, ...Object.fromEntries(list.map(b => [b.id, b])) })
  for (const b of list) { dirty.add(b.id); removed.delete(b.id) }
  schedule(true)
}
export function removeBlock(id: string) {
  const { [id]: gone, ...rest } = useBoard.getState().blocks
  if (!gone) return
  commit(rest)
  dirty.delete(id); removed.add(id)
  schedule(true)
  toast(`${gone.title || meta[gone.type].name} fell into the void.`, { label: 'Undo', run: () => insert([gone]) })
}

const GAP = GRID
const hits = (a: Rect, b: Rect) => a.x < b.x + b.w + GAP && a.x + a.w + GAP > b.x && a.y < b.y + b.h + GAP && a.y + a.h + GAP > b.y

/** The free spot closest to the middle of the screen. */
function freeSpot(w: number, h: number): Rect {
  const all = Object.values(useBoard.getState().blocks)
  const v = viewRect()
  const cx = snap(v.x + v.w / 2 - w / 2), cy = snap(v.y + v.h / 2 - h / 2)
  for (let ring = 0; ring < 90; ring++) {
    for (let i = -ring; i <= ring; i++) for (const [dx, dy] of [[i, -ring], [i, ring], [-ring, i], [ring, i]]) {
      const r = { x: cx + dx * GRID * 2, y: cy + dy * GRID * 2, w, h }
      if (!all.some(b => hits(r, b))) return r
    }
  }
  return { x: cx, y: cy, w, h }
}

export const spotAt = (type: BlockType, at: { x: number; y: number }): Rect =>
  ({ x: snap(at.x - meta[type].w / 2), y: snap(at.y - meta[type].h / 2), w: meta[type].w, h: meta[type].h })

const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(9)), b => b.toString(36)).join('')
/** `at` is the middle of the new block, in canvas coordinates. Without it, the nearest free spot is used. */
export function addBlock(type: BlockType, config: Record<string, unknown> = {}, at?: { x: number; y: number } | null) {
  const m = meta[type]
  if (Object.keys(useBoard.getState().blocks).length >= 60) { toast('A canvas holds up to 60 blocks. Drop one into the void first.'); return null }
  const b: Block = { id: newId(), type, ...(at ? spotAt(type, at) : freeSpot(m.w, m.h)), z: topZ() + 1, config: { ...structuredClone(m.config), ...config } }
  insert([b])
  const v = viewRect()
  if (at) return b.id
  if (b.x < v.x || b.y < v.y || b.x + b.w > v.x + v.w || b.y + b.h > v.y + v.h) setTimeout(() => flyTo(b), 60)
  return b.id
}
/** A second one, right beside the first. */
export function duplicateBlock(id: string) {
  const { blocks } = useBoard.getState(), b = blocks[id]
  if (!b) return
  if (Object.keys(blocks).length >= 60) return void toast('A canvas holds up to 60 blocks. Drop one into the void first.')
  let x = b.x + b.w + GAP
  while (Object.values(blocks).some(o => hits({ x, y: b.y, w: b.w, h: b.h }, o))) x += GRID
  const copy: Block = { ...structuredClone(b), id: newId(), x, z: topZ() + 1 }
  insert([copy])
  setTimeout(() => flyTo(copy), 60)
}
export function addStarter() {
  const g = GRID
  const at = (type: BlockType, x: number, y: number, w: number, h: number): Block =>
    ({ id: newId(), type, x: x * g, y: y * g, w: w * g, h: h * g, z: 1, config: structuredClone(meta[type].config) })
  insert([
    at('danbooru', 0, 0, 23, 32), at('streams', 24, 0, 18, 18), at('news', 24, 19, 18, 13),
    at('pixiv', 43, 0, 19, 20), at('chat', 43, 21, 19, 11),
  ])
  setTimeout(fit, 60)
}
/** Sends a link to the player closest to hand, or makes one. */
export function playVideo(url: string) {
  const player = Object.values(useBoard.getState().blocks).filter(b => b.type === 'video').sort((a, b) => b.z - a.z)[0]
  if (!player) return void addBlock('video', { url, play: true })
  updateConfig(player.id, { url, play: true })
  flyTo(player)
}
export function showChat() {
  const chat = Object.values(useBoard.getState().blocks).find(b => b.type === 'chat')
  if (chat) flyTo(chat)
  else addBlock('chat')
}

/** Packs every block into a gapless layout, keeping the rough reading order. */
export function tidy() {
  const list = Object.values(useBoard.getState().blocks).sort((a, b) => Math.round((a.y - b.y) / 240) || a.x - b.x)
  if (!list.length) return
  const area = list.reduce((n, b) => n + (b.w + GAP) * (b.h + GAP), 0)
  const width = Math.max(snap(Math.sqrt(area * 1.25 * innerWidth / innerHeight)), ...list.map(b => b.w))
  const placed: Rect[] = []
  const blocks = { ...useBoard.getState().blocks }
  for (const b of list) {
    let best: Rect | null = null
    const xs = [0, ...placed.map(p => p.x + p.w + GAP)].filter(x => x + b.w <= width)
    for (const x of xs) for (const y of [0, ...placed.map(p => p.y + p.h + GAP)]) {
      if (best && (y > best.y || (y === best.y && x >= best.x))) continue
      const r: Rect = { x, y, w: b.w, h: b.h }
      if (!placed.some(p => hits(r, p))) best = r
    }
    placed.push(best!)
    blocks[b.id] = { ...b, x: best!.x, y: best!.y }
    dirty.add(b.id)
  }
  commit(blocks)
  schedule(true)
  fit()
}

/* ---------- Camera. Kept outside React: it moves every frame. ---------- */

export const camera: Camera = (() => {
  try { const c = JSON.parse(localStorage.getItem('voidsync-camera') ?? ''); if (Number.isFinite(c.x + c.y + c.s) && c.s > 0) return c } catch { /* first visit */ }
  return { x: 0, y: 0, s: 1 }
})()
const cameraListeners = new Set<() => void>()
export const onCamera = (fn: () => void) => { cameraListeners.add(fn); fn(); return () => { cameraListeners.delete(fn) } }
let saveCamera = 0
let flight = 0

export function setCamera(c: Partial<Camera>, fromFlight = false) {
  if (!fromFlight) cancelAnimationFrame(flight)
  Object.assign(camera, c)
  cameraListeners.forEach(f => f())
  clearTimeout(saveCamera)
  saveCamera = window.setTimeout(() => { try { localStorage.setItem('voidsync-camera', JSON.stringify(camera)) } catch { /* private mode */ } }, 400)
}
export const viewRect = (): Rect => ({ x: -camera.x / camera.s, y: -camera.y / camera.s, w: innerWidth / camera.s, h: innerHeight / camera.s })
export const toWorld = (px: number, py: number) => ({ x: (px - camera.x) / camera.s, y: (py - camera.y) / camera.s })
export function zoomAt(px: number, py: number, factor: number) {
  const s = Math.min(2, Math.max(0.2, camera.s * factor))
  setCamera({ s, x: px - ((px - camera.x) * s) / camera.s, y: py - ((py - camera.y) * s) / camera.s })
}
export function fly(to: Camera) {
  cancelAnimationFrame(flight)
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return setCamera(to)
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
export const isStacked = () => matchMedia('(max-width: 720px)').matches
export function flyTo(b: Block) {
  if (isStacked()) document.querySelector(`[data-block="${b.id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  else frame(b, Math.max(1, camera.s))
}
export function fit() {
  const all = Object.values(useBoard.getState().blocks)
  if (!all.length) return fly({ x: 0, y: 0, s: 1 })
  const x = Math.min(...all.map(b => b.x)), y = Math.min(...all.map(b => b.y))
  frame({ x, y, w: Math.max(...all.map(b => b.x + b.w)) - x, h: Math.max(...all.map(b => b.y + b.h)) - y }, 1)
}
