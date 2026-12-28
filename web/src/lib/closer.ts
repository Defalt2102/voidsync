/**
 * A closer look at a picture that's open large: a click goes in where it was clicked, and another one back out. In between it's dragged around,
 * and the wheel or two fingers go further. Only there: walls, chats and boards keep their own clicks. Styles are in styles/overlays.css.
 */
import type { MouseEvent as Click } from 'react'
import { knob } from './knobs.ts'

const MOST = 12
const leave = new WeakMap<HTMLImageElement, (e: MouseEvent) => void>()
/** For `onClick` of an opened picture. */
export function closer(e: Click<HTMLImageElement>) {
  const el = e.currentTarget
  if (leave.has(el)) return leave.get(el)!(e.nativeEvent)
  if (el.complete && el.naturalWidth) enter(el, e.clientX, e.clientY)
}
function enter(el: HTMLImageElement, cx: number, cy: number) {
  const frame = el.closest<HTMLElement>('.stage, .viewer')
  if (!frame) return
  const off = new AbortController(), on = { signal: off.signal }, { left, top, width, height } = el.getBoundingClientRect(), stage = frame.getBoundingClientRect()
  /** Its middle and size before any of this, without the empty room its box may have. */
  const mid = { x: left + width / 2, y: top + height / 2 }, fits = Math.min(el.offsetWidth / el.naturalWidth, el.offsetHeight / el.naturalHeight), w = el.naturalWidth * fits, h = el.naturalHeight * fits
  let z = 1, x = 0, y = 0, moved = false
  /** It can't be pushed out of sight: its edges stop at those of the frame. */
  const held = (at: number, size: number, from: number, room: number, middle: number) => { const half = size * z / 2, a = from + room - half - middle, b = from + half - middle; return size * z <= room ? from + room / 2 - middle : Math.min(b, Math.max(a, at)) }
  const draw = () => {
    x = held(x, w, stage.left, stage.width, mid.x); y = held(y, h, stage.top, stage.height, mid.y)
    el.style.scale = String(z); el.style.translate = `${x}px ${y}px`
  }
  /** What's under the pointer stays there. */
  const to = (next: number, px: number, py: number) => { const n = Math.min(MOST, Math.max(1, next)), k = n / z; x = px - mid.x - (px - mid.x - x) * k; y = py - mid.y - (py - mid.y - y) * k; z = n; draw() }
  const out = () => { off.abort(); leave.delete(el); el.classList.remove('closer', 'moving'); el.style.scale = el.style.translate = '' }
  leave.set(el, () => { if (!moved) out() })
  el.classList.add('closer')
  // Every pixel of the picture gets one of the screen, if that's a step worth taking.
  to(Math.min(6, Math.max(knob('closer'), 1 / fits / devicePixelRatio)), cx, cy)

  const down = new Map<number, { x: number; y: number }>(), span = () => { const [a, b] = [...down.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) } }
  let start = { x: 0, y: 0 }
  el.addEventListener('pointerdown', e => {
    if (e.button) return
    if (!down.size) { moved = false; start = { x: e.clientX, y: e.clientY } }
    down.set(e.pointerId, { x: e.clientX, y: e.clientY }); el.setPointerCapture(e.pointerId)
  }, on)
  el.addEventListener('pointermove', e => {
    const was = down.get(e.pointerId)
    if (!was) return
    if (!moved && down.size < 2 && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 5) return
    moved = true; el.classList.add('moving')
    const two = down.size === 2 ? span() : null
    down.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (two) { const now = span(); x += now.x - two.x; y += now.y - two.y; to(z * now.d / (two.d || 1), now.x, now.y) } else { x += e.clientX - was.x; y += e.clientY - was.y; draw() }
  }, on)
  const up = (e: PointerEvent) => { down.delete(e.pointerId); if (!down.size) el.classList.remove('moving') }
  el.addEventListener('pointerup', up, on); el.addEventListener('pointercancel', up, on)
  el.addEventListener('dragstart', e => e.preventDefault(), on)
  frame.addEventListener('wheel', e => {
    if (!el.isConnected) return off.abort()
    e.preventDefault()
    const next = z * Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0018))
    if (next <= 1.02) out(); else to(next, e.clientX, e.clientY)
  }, { ...on, passive: false })
  // Goes back out first. The next one closes the picture.
  document.addEventListener('keydown', e => {
    if (!el.isConnected) return off.abort()
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); out() }
  }, { ...on, capture: true })
  addEventListener('resize', out, on)
}
