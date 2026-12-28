/**
 * Chats pinned to the screen. A pinned block leaves the canvas and floats in the browser's top layer,
 * where it stays above everything, videos in fullscreen included.
 */
import { knob } from './knobs.ts'
import { calm } from './calm.ts'
import { useLayoutEffect, useSyncExternalStore, type PointerEvent as Press, type RefObject } from 'react'
import type { Block } from '../../../shared/types.ts'
import { camera, isStacked, toWorld, updateBlock, updateConfig, useBoard, viewRect, flyTo, type Rect } from '../state/board.ts'
import { place } from './ghost.ts'

/** Measured from the nearest edges, so it keeps its corner when the window changes its size. */
export interface Pin { x: number; y: number; w: number; h: number; right: boolean; bottom: boolean }
export interface Edges { x: number; y: number }
interface Least { w: number; h: number }
const LEAST: Least = { w: 264, h: 240 }, MARGIN = 12
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))

export function rectOf(p: Pin, least = LEAST): Rect {
  const w = clamp(p.w, least.w, innerWidth - MARGIN * 2), h = clamp(p.h, least.h, innerHeight - MARGIN * 2)
  return { w, h, x: clamp(p.right ? innerWidth - w - p.x : p.x, 0, innerWidth - w), y: clamp(p.bottom ? innerHeight - h - p.y : p.y, 0, innerHeight - h) }
}
export function pinOf(r: Rect): Pin {
  const right = r.x + r.w / 2 > innerWidth / 2, bottom = r.y + r.h / 2 > innerHeight / 2
  return { w: r.w, h: r.h, right, bottom, x: Math.round(right ? innerWidth - r.x - r.w : r.x), y: Math.round(bottom ? innerHeight - r.y - r.h : r.y) }
}
const save = (id: string, r: Rect) => updateConfig(id, { pin: pinOf(r) })
const boxOf = (id: string) => document.querySelector(`[data-block="${id}"]`)?.getBoundingClientRect()

export const isChat = (b: Block) => b.type === 'chat'
export const canPin = (b: Block) => isChat(b) || b.type === 'radio'
/** Where a pinned block is on the screen. Null for all others, and on phones, where blocks are one column. */
export function usePinned(b?: Block): Rect | null {
  const pin: Pin | null = b && canPin(b) && b.config.pin || null
  const size = useSyncExternalStore(changed => { addEventListener('resize', changed); return () => removeEventListener('resize', changed) }, () => (pin && !isStacked() ? `${innerWidth},${innerHeight}` : ''))
  return pin && size ? rectOf(pin) : null
}

/** Where a block was seen before it was pinned or let go, so it can travel from there. */
const seen = new Map<string, DOMRect>()
export function togglePin(b: Block) {
  const at = boxOf(b.id)
  if (at) seen.set(b.id, at)
  // A pinned chat is on every board. It comes down on the one that's shown.
  if (b.config.pin) updateBlock(b.id, { board: useBoard.getState().board })
  // Above the zoom buttons, and above a player's own buttons in fullscreen.
  updateConfig(b.id, { pin: b.config.pin ? null : { x: MARGIN, y: 140, w: Math.min(b.w, 372), h: Math.min(b.h, 480), right: true, bottom: true } })
  const v = viewRect()
  if (b.config.pin && (b.x + b.w < v.x || b.y + b.h < v.y || b.x > v.x + v.w || b.y > v.y + v.h)) flyTo(useBoard.getState().blocks[b.id])
}

/** Puts pinned blocks above whatever just entered the top layer. */
export function raisePins() {
  const focused = document.activeElement as HTMLElement | null
  for (const el of document.querySelectorAll<HTMLElement>('.pinned:popover-open')) {
    el.hidePopover(); el.showPopover()
    if (el.contains(focused) && document.activeElement !== focused) focused!.focus({ preventScroll: true })
  }
}

/**
 * Whatever is outside the fullscreen element can't be used, even when it's seen. So the page itself goes fullscreen
 * around the player: the player stays as it is, and pinned chats work on top.
 *
 * Browsers want a fresh click for that, and the player has just used up the one on its fullscreen button. Until the next one,
 * the player has holes along the edge of each chat and behind what's in it. The video still shows through the rest.
 * A mouse can't get in without crossing a hole. Once it's over a chat, the whole player lets it through, and is whole again.
 * So the click reaches this page instead of the player: it takes over, then passes the click on.
 */
let around: HTMLElement | null = null, waiting = false, over = false, watch = 0
let press: { x: number; y: number; id: number; type: string; down: boolean } | null = null

const RING = 3, SOLID = '.glass, .pin, .composer textarea, .send, .msg p, .shared, .quote, .person, .people .tabs'
/** A rounded rectangle, with its corners from the top left clockwise. */
function hole(l: number, t: number, r: number, b: number, corners: number[]) {
  if (r <= l || b <= t) return ''
  const [tl, tr, br, bl] = corners.map(c => Math.max(0, Math.min(c, (r - l) / 2, (b - t) / 2)))
  return `M${l + tl} ${t}H${r - tr}A${tr} ${tr} 0 0 1 ${r} ${t + tr}V${b - br}A${br} ${br} 0 0 1 ${r - br} ${b}H${l + bl}A${bl} ${bl} 0 0 1 ${l} ${b - bl}V${t + tl}A${tl} ${tl} 0 0 1 ${l + tl} ${t}Z`
}
const cornersOf = (el: Element, size: number) => {
  const c = getComputedStyle(el)
  return [c.borderTopLeftRadius, c.borderTopRightRadius, c.borderBottomRightRadius, c.borderBottomLeftRadius].map(v => parseFloat(v) * (v.endsWith('%') ? size / 100 : 1))
}
function cutHoles() {
  if (!around || !waiting) return
  let path = ''
  // Drawn with "evenodd": the chat is cut out, its inside put back, and what's in it cut out again.
  if (!over) for (const el of document.querySelectorAll('.block-chat.pinned .shell')) {
    const { left: l, top: t, right: r, bottom: b } = el.getBoundingClientRect(), list = el.querySelector('.messages, .people .scroll')?.getBoundingClientRect()
    path += hole(l, t, r, b, Array(4).fill(18)) + hole(l + RING, t + RING, r - RING, b - RING, Array(4).fill(18 - RING))
    for (const part of el.querySelectorAll(SOLID)) {
      const p = part.getBoundingClientRect(), scrolls = list && part.closest('.messages, .people .scroll')
      const x = Math.max(p.left, l + RING), y = Math.max(p.top, scrolls ? list.top : 0, t + RING), x2 = Math.min(p.right, r - RING), y2 = Math.min(p.bottom, scrolls ? list.bottom : b, b - RING)
      if (x2 > x && y2 > y) path += hole(x, y, x2, y2, cornersOf(part, p.width))
    }
  }
  around.classList.add('holed')
  around.style.pointerEvents = over ? 'none' : ''
  around.style.clipPath = path && `path(evenodd, "M0 0H${innerWidth}V${innerHeight}H0Z${path}")`
}
function stopWaiting() {
  waiting = over = false
  clearInterval(watch)
  around?.style.removeProperty('clip-path')
  around?.style.removeProperty('pointer-events')
  around?.classList.remove('holed')
}
/** Over a player, chats show only what's needed to follow and write. See `.cinema` in canvas.css. */
function cinema(on: boolean) {
  document.documentElement.classList.toggle('cinema', on)
  if (on) useBoard.setState({ settings: null })
}
export const inCinema = () => document.documentElement.classList.contains('cinema')
const takeOver = () => document.documentElement.requestFullscreen({ navigationUI: 'hide' })
/** In a hole, nothing but the page is found. Browsers that let the chat be used anyway find the chat itself. */
const chatAt = (e: MouseEvent) => (waiting && [document.documentElement, document.body, around].includes(e.target as HTMLElement) ? [...document.querySelectorAll('.block-chat.pinned .shell')].find(el => { const r = el.getBoundingClientRect(), g = 7; return e.clientX > r.x - g && e.clientX < r.right + g && e.clientY > r.y - g && e.clientY < r.bottom + g }) : undefined)

/** Does what the click that took over was meant for. */
function passOn() {
  const p = press, el = p && document.elementFromPoint(p.x, p.y)
  press = null
  if (!p || !el?.closest('.pinned')) return
  const click = () => { el.closest<HTMLElement>('textarea, [contenteditable=true], input, button, a, [tabindex]')?.focus({ preventScroll: true }); el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: p.x, clientY: p.y, detail: 1 })) }
  if (!p.down) return click()
  // Still held: it may become a drag of the chat.
  el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: p.id, pointerType: p.type, isPrimary: true, button: 0, buttons: 1, clientX: p.x, clientY: p.y }))
  addEventListener('pointerup', e => { if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < 6) click() }, { once: true, capture: true })
}
for (const type of ['pointerdown', 'pointerup', 'click', 'dblclick'] as const) addEventListener(type, e => {
  if (press && type === 'pointerup') press.down = false
  if (e.button || !chatAt(e)) return
  e.preventDefault(); e.stopImmediatePropagation()
  if (type === 'pointerdown') { const p = e as PointerEvent; press = { x: p.clientX, y: p.clientY, id: p.pointerId, type: p.pointerType, down: true } }
  // A touch only counts as a click once it's lifted.
  if (press && navigator.userActivation?.isActive !== false) takeOver().catch(() => {})
}, true)
// Reading back works before the first click too.
addEventListener('wheel', e => {
  const chat = chatAt(e)
  if (!chat) return
  e.preventDefault(); e.stopImmediatePropagation()
  chat.querySelector('.messages, .people .scroll')?.scrollBy({ top: e.deltaY * (e.deltaMode === 1 ? 33 : 1) })
}, { capture: true, passive: false })
addEventListener('pointermove', e => {
  if (!waiting || e.pointerType === 'touch') return
  // This browser lets the chat be used as it is.
  if ((e.target as Element).closest?.('.pinned')) return stopWaiting()
  const now = !!chatAt(e)
  if (now !== over) { over = now; cutHoles() }
}, true)
addEventListener('resize', () => requestAnimationFrame(cutHoles))

document.addEventListener('fullscreenchange', () => {
  const full = document.fullscreenElement as HTMLElement | null, page = document.documentElement
  if (!full || full === page) {
    stopWaiting()
    if (!full) { around = press = null; cinema(false) }
    raisePins()
    return full ? passOn() : undefined
  }
  // The player was left. The page goes with it.
  if (around === full && !waiting) { around = null; return void document.exitFullscreen().catch(() => {}) }
  stopWaiting()
  if (!document.querySelector('.block-chat.pinned') || full.closest('.pinned')) { cinema(false); return void (around = null) }
  cinema(true)
  around = full
  waiting = true
  raisePins()
  cutHoles()
  // Messages arrive, and chats move.
  watch = window.setInterval(cutHoles, 250)
  takeOver().catch(() => {})
})

export function useLift(el: RefObject<HTMLElement | null>, id: string, pinned: boolean) {
  useLayoutEffect(() => {
    const node = el.current, from = seen.get(id)
    if (!node) return
    if (pinned) node.showPopover()
    seen.delete(id)
    if (from && !calm()) {
      const b = useBoard.getState().blocks[id], to = pinned ? rectOf(b.config.pin) : b, s = pinned ? 1 : 1 / camera.s, at = pinned ? from : toWorld(from.x, from.y)
      node.animate([
        { transformOrigin: '0 0', transform: `${place(at.x, at.y)} scale(${from.width * s / to.w},${from.height * s / to.h})`, width: `${to.w}px`, height: `${to.h}px` },
        { transformOrigin: '0 0', transform: `${place(to.x, to.y)} scale(1,1)`, width: `${to.w}px`, height: `${to.h}px` },
      ], { duration: 520, easing: 'cubic-bezier(.2,1.1,.35,1)' })
    }
    return () => { if (node.matches(':popover-open')) node.hidePopover() }
  }, [pinned, id])
}

export function nudgePin(id: string, dx: number, dy: number, size: boolean) {
  const r = rectOf(useBoard.getState().blocks[id].config.pin)
  save(id, rectOf(pinOf(size ? { ...r, w: r.w + dx, h: r.h + dy } : { ...r, x: r.x + dx, y: r.y + dy })))
}

export const grabPin = (e: Press, id: string, node: HTMLElement, edges: Edges | null) => grabFloat(e, node, rectOf(useBoard.getState().blocks[id].config.pin), edges, { save: r => save(id, r) })
/** Moving and resizing something that floats, also the player in Application mode. Let go near an edge, or thrown at it, it settles there. Returns how to stop. */
export function grabFloat(e: Press, node: HTMLElement, start: Rect, edges: Edges | null, o: { save: (r: Rect) => void; least?: Least; onStart?: () => void }) {
  const least = o.least ?? LEAST, from = { x: e.clientX, y: e.clientY }
  let now = start, started = false, speed = { x: 0, y: 0 }, last = { x: e.clientX, y: e.clientY, t: e.timeStamp }
  // Players around it would swallow the pointer otherwise.
  document.body.classList.add('grabbed')
  node.setPointerCapture(e.pointerId)
  node.style.setProperty('--hold', `${from.x - start.x}px ${from.y - start.y}px`)
  const move = (ev: globalThis.PointerEvent) => {
    if (ev.pointerId !== e.pointerId) return
    const dx = ev.clientX - from.x, dy = ev.clientY - from.y
    if (!started && Math.hypot(dx, dy) < 4) return
    if (!started) { started = true; o.onStart?.(); node.classList.add(edges ? 'resizing' : 'dragging'); document.body.classList.add('moving') }
    const dt = Math.max(1, ev.timeStamp - last.t)
    speed = { x: speed.x * 0.5 + (ev.clientX - last.x) / dt * 0.5, y: speed.y * 0.5 + (ev.clientY - last.y) / dt * 0.5 }
    last = { x: ev.clientX, y: ev.clientY, t: ev.timeStamp }
    if (edges) {
      const r = start.x + start.w, b = start.y + start.h
      const w = edges.x ? clamp(start.w + dx * edges.x, least.w, edges.x > 0 ? innerWidth - start.x : r) : start.w
      const h = edges.y ? clamp(start.h + dy * edges.y, least.h, edges.y > 0 ? innerHeight - start.y : b) : start.h
      now = { w, h, x: edges.x < 0 ? r - w : start.x, y: edges.y < 0 ? b - h : start.y }
    } else now = { ...start, x: clamp(start.x + dx, 0, innerWidth - start.w), y: clamp(start.y + dy, 0, innerHeight - start.h) }
    Object.assign(node.style, { transform: place(now.x, now.y), width: `${now.w}px`, height: `${now.h}px` })
  }
  const end = (ev?: Event) => {
    if (ev && (ev as globalThis.PointerEvent).pointerId !== e.pointerId) return
    removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end)
    document.body.classList.remove('grabbed')
    node.classList.remove('dragging', 'resizing')
    if (!started) return
    // Whoever stops it later finds it done.
    started = false
    document.body.classList.remove('moving')
    if (!edges) {
      const still = ev && ev.timeStamp - last.t > 60, land = (at: number, v: number, size: number, max: number) => {
        const n = clamp(at + (still ? 0 : v * 180), 0, max - size)
        return n < knob('pin-edge') ? MARGIN : n > max - size - knob('pin-edge') ? max - size - MARGIN : n
      }
      now = { ...now, x: land(now.x, speed.x, now.w, innerWidth), y: land(now.y, speed.y, now.h, innerHeight) }
    }
    // Written directly too: React skips the DOM when it lands where it started.
    const r = rectOf(pinOf(now), least)
    Object.assign(node.style, { transform: place(r.x, r.y), width: `${r.w}px`, height: `${r.h}px` })
    o.save(r)
  }
  addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end)
  return () => end()
}
