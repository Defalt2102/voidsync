/**
 * A gallery's free layout: pictures lie anywhere, in any size, turned as you like. The places are shared, how far someone zoomed in isn't.
 * While something moves, it's written to the page directly. The arithmetic is in lib/pinboard.ts.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent as Lift, type KeyboardEvent, type MouseEvent, type PointerEvent as Press, type RefObject } from 'react'
import { LayoutGrid, Maximize, RotateCw } from 'lucide-react'
import type { Gallery, Pic, Place } from '../../../../shared/types.ts'
import { usePhone } from '../../components/Phone.tsx'
import { carryDrop, carryOver, dropInto, showTag, stopCarrying } from '../../lib/carry.ts'
import { PIC, picData } from '../../lib/drag.ts'
import { lifted } from '../../lib/intake.ts'
import { offer, type Section } from '../../lib/menu.ts'
import { angle, around, fitting, inRows, inside, missing, pull, zoomed, type Box, type Eye } from '../../lib/pinboard.ts'
import { hold, letGo, placePics, removePic, tellShift, useShifts, type Coming, type Spot } from '../../state/galleries.ts'
import { NOTHING } from '../../lib/thumb.ts'
import { called } from '../../state/social.ts'
import { PicStar, Tile } from './Tile.tsx'
import './free.css'

/** What the header around it can do. */
export interface Tools { fit: () => void; /** Where something goes that's dropped there, or in the middle. */ spot: (x?: number, y?: number) => Spot }
const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const
const place = (a: Place) => `translate(${a.x}px,${a.y}px) translate(-50%,-50%) rotate(${a.r}deg)`
const none = {}
interface At { clientX: number; clientY: number }
/** The picture itself moves, so there's nothing at the pointer. It has to be loaded before a drag starts. */
const blank = Object.assign(new Image(), { src: NOTHING })

export function Free({ it, waiting, tools, hidden, menu, onOpen, onReveal }: { it: Gallery; waiting: Coming[]; tools: RefObject<Tools | null>; hidden: (p: Pic) => boolean; menu: (p: Pic) => Section[]; onOpen: (id: string) => void; onReveal: (id: string) => void }) {
  const root = useRef<HTMLDivElement>(null), board = useRef<HTMLUListElement>(null), eye = useRef<Eye>({ x: 0, y: 0, s: 1 }), touched = useRef(false), phone = usePhone()
  const [picked, setPicked] = useState<string | null>(null), [active, setActive] = useState(false), [loose, setLoose] = useState(false), [sharp, setSharp] = useState(1), shifts = useShifts(s => s[it.id] ?? none) as Record<string, { at: Place; by: number }>
  const rest = useMemo(() => missing(it.pics), [it.pics]), at = (p: Pic): Place => shifts[p.id]?.at ?? p.at ?? rest[p.id]
  const layers = useMemo(() => new Map([...it.pics].sort((a, b) => (a.at ?? rest[a.id]).z - (b.at ?? rest[b.id]).z).map((p, i) => [p.id, i + 1])), [it.pics, rest])
  const now = useRef({ it, rest, phone, loose, active }); now.current = { it, rest, phone, loose, active }
  const later = useRef(0)
  /** The part of the board whose pictures are really there: what's in view, and as much again on every side. */
  const [part, setPart] = useState<Box | null>(null), parted = useRef<Box | null>(null)
  function reach(e: Eye) {
    const r = root.current!, w = r.offsetWidth / e.s, h = r.offsetHeight / e.s, x = -e.x / e.s, y = -e.y / e.s, p = parted.current
    if (p && x >= p.x && y >= p.y && x + w <= p.x + p.w && y + h <= p.y + p.h && w * 9 > p.w) return
    setPart(parted.current = { x: x - w, y: y - h, w: w * 3, h: h * 3 })
  }
  /** Only new ones pop up, not those that come back into view. */
  const known = useRef<Map<string, number> | null>(null), clock = Date.now(), first = !known.current, seen = (known.current ??= new Map())
  for (const p of it.pics) if (!seen.has(p.id)) seen.set(p.id, first ? 0 : clock)

  const sized = useRef(0)
  function settle() {
    if (sized.current !== eye.current.s) board.current!.style.setProperty('--s', String(sized.current = eye.current.s))
    for (const li of board.current!.querySelectorAll<HTMLElement>('li[style*="--s:"]')) li.style.removeProperty('--s')
  }
  function look(e: Eye, smooth = false) {
    const was = eye.current.s
    eye.current = e
    const s = board.current!.style
    s.transition = smooth ? 'transform .5s var(--ease)' : ''
    s.transform = `translate(${e.x}px,${e.y}px) scale(${e.s})`
    // How far it's zoomed matters to the frame, stars and names, which stay as big as ever. Telling every picture on every frame is slow with hundreds, so until it settles only those that show one hear of it.
    if (!sized.current || smooth) settle(); else if (was !== e.s) for (const li of board.current!.querySelectorAll<HTMLElement>('li:is(.picked, :hover, [data-by]), li:has(.pic-star .on)')) li.style.setProperty('--s', String(e.s))
    reach(e)
    clearTimeout(later.current); later.current = window.setTimeout(() => { settle(); setSharp(e.s) }, 200)
  }
  const everything = () => { const { it, rest } = now.current; return around(it.pics.map(p => ({ p, at: p.at ?? rest[p.id] }))) }
  function fit(smooth = true) { touched.current = false; setLoose(false); const r = root.current!; look(fitting(everything(), r.offsetWidth, r.offsetHeight), smooth) }
  /** The canvas may be zoomed too. */
  function toBoard(x: number, y: number) { const r = root.current!.getBoundingClientRect(), k = r.width / root.current!.offsetWidth, e = eye.current; return { x: ((x - r.x) / k - e.x) / e.s, y: ((y - r.y) / k - e.y) / e.s } }
  tools.current = {
    fit: () => fit(),
    spot: (x, y) => { const r = root.current!.getBoundingClientRect(); return { ...toBoard(x ?? r.x + r.width / 2, y ?? r.y + r.height / 2), tall: Math.min(1200, Math.max(60, (root.current!.offsetHeight / eye.current.s) * 0.36)) } },
  }
  // Everything is in view until someone looks closer.
  useLayoutEffect(() => { const o = new ResizeObserver(() => { if (!touched.current) fit(false) }); fit(false); o.observe(root.current!); return () => o.disconnect() }, [])
  useEffect(() => { if (!touched.current) fit() }, [it.pics])
  useEffect(() => () => { clearTimeout(later.current) }, [])

  // The wheel belongs to the canvas until this was clicked.
  useEffect(() => {
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node) && !(e.target as Element).closest('.menu')) { setActive(false); setPicked(null) } }
    document.addEventListener('pointerdown', away, true)
    return () => document.removeEventListener('pointerdown', away, true)
  }, [])
  useEffect(() => {
    const el = root.current!, fingers = new Map<number, { x: number; y: number }>()
    let left = 0, raf = 0, px = 0, py = 0
    const local = (x: number, y: number) => { const r = el.getBoundingClientRect(), k = r.width / el.offsetWidth; return { x: (x - r.x) / k, y: (y - r.y) / k, k } }
    const step = () => { raf = 0; const part = Math.abs(left) < 0.003 ? left : left * 0.3; left -= part; look(zoomed(eye.current, px, py, Math.exp(part))); if (left) raf = requestAnimationFrame(step) }
    const wheel = (e: WheelEvent) => {
      if (!now.current.active) return
      e.preventDefault(); e.stopPropagation()
      touched.current = true
      const unit = e.deltaMode === 1 ? 33 : 1, p = local(e.clientX, e.clientY), d = Math.max(-60, Math.min(60, e.deltaY * unit)); px = p.x; py = p.y
      if (e.shiftKey && !e.ctrlKey) return look({ ...eye.current, x: eye.current.x - (e.deltaX || e.deltaY) * unit })
      left -= d * (e.ctrlKey && Math.abs(d) < 40 ? 0.01 : 0.004)
      raf ||= requestAnimationFrame(step)
    }
    const down = (e: PointerEvent) => {
      left = 0
      setActive(true)
      const { phone } = now.current, onPic = (e.target as Element).closest('[data-pic]')
      if ((onPic && !phone && e.button !== 1) || e.button > 1) return
      if (!onPic) setPicked(null)
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    }
    const move = (e: PointerEvent) => {
      const f = fingers.get(e.pointerId)
      if (!f) return
      const { phone, loose } = now.current, dx = e.clientX - f.x, dy = e.clientY - f.y
      if (fingers.size === 1) {
        // On a phone, one finger turns the page until you've zoomed in.
        if (phone && !loose) return
        if (!el.hasPointerCapture(e.pointerId)) { if (Math.hypot(dx, dy) < 4) return; el.setPointerCapture(e.pointerId); el.dataset.pan = '' }
        const { k } = local(0, 0)
        touched.current = true; look({ ...eye.current, x: eye.current.x + dx / k, y: eye.current.y + dy / k })
      } else {
        const o = [...fingers].find(([id]) => id !== e.pointerId)![1], before = Math.hypot(f.x - o.x, f.y - o.y), after = Math.hypot(e.clientX - o.x, e.clientY - o.y), mid = local((e.clientX + o.x) / 2, (e.clientY + o.y) / 2)
        touched.current = true; if (!loose) setLoose(true)
        look(zoomed({ ...eye.current, x: eye.current.x + dx / 2 / mid.k, y: eye.current.y + dy / 2 / mid.k }, mid.x, mid.y, before ? after / before : 1))
      }
      f.x = e.clientX; f.y = e.clientY
    }
    const up = (e: PointerEvent) => { fingers.delete(e.pointerId); if (!fingers.size) delete el.dataset.pan }
    const pinch = (e: TouchEvent) => { if (e.touches.length > 1) e.preventDefault() }
    el.addEventListener('wheel', wheel, { passive: false }); el.addEventListener('touchmove', pinch, { passive: false }); el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move)
    for (const t of ['pointerup', 'pointercancel'] as const) el.addEventListener(t, up)
    return () => { cancelAnimationFrame(raf); el.removeEventListener('wheel', wheel); el.removeEventListener('touchmove', pinch); el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); for (const t of ['pointerup', 'pointercancel'] as const) el.removeEventListener(t, up) }
  }, [])

  const save = (id: string, a: Place) => placePics(it.id, { ...now.current.rest, [id]: a })
  const top = () => Math.max(0, ...now.current.it.pics.map(p => (p.at ?? now.current.rest[p.id]).z))
  const stop = useRef(() => {}), lift = useRef<((e: Lift) => void) | null>(null)
  useEffect(() => () => stop.current(), [])
  /**
   * Moving, or with a corner resizing, or turning. The mouse moves a picture with the browser's own dragging, as only that goes on outside the page:
   * into Discord, say, or a folder. Fingers and pens don't start one, so for them it's done by hand.
   */
  function grab(e: Press, p: Pic, how: 'move' | 'turn' | readonly [number, number]) {
    lift.current = null
    if (phone || e.button) return
    if (how !== 'move') e.stopPropagation()
    setPicked(p.id)
    const el = (e.currentTarget as Element).closest<HTMLElement>('[data-pic]')!, id = e.pointerId, from = at(p), start = toBoard(e.clientX, e.clientY), sx = e.clientX, sy = e.clientY, z = from.z < top() || layers.get(p.id) !== it.pics.length ? top() + 1 : from.z
    // Where on the corner it was taken stays under the pointer.
    const a = (from.r * Math.PI) / 180, h = (from.w * p.h) / p.w, corner = Array.isArray(how) ? { x: from.x + (how[0] * from.w * Math.cos(a) - how[1] * h * Math.sin(a)) / 2, y: from.y + (how[0] * from.w * Math.sin(a) + how[1] * h * Math.cos(a)) / 2 } : start
    let cur = from, moved = false, out = false
    const show = (a: Place) => { el.style.transform = place(a); el.style.width = `${a.w}px` }
    const fill = (d: DataTransfer) => d.setData(PIC, picData(p)), takers = '.thread, .gallery, .folder, .collection .scroll, .app-mode :is(.frame > .first, .notepad, .character, .shades, .tiers), .viewport'
    const outside = (e: PointerEvent) => how === 'move' && !hidden(p) && !root.current!.closest('.shell')!.contains(document.elementFromPoint(e.clientX, e.clientY))
    const label = () => { const img = new Image(); img.src = el.querySelector('img')?.src ?? p.src; img.referrerPolicy = 'no-referrer'; img.className = 'pic'; return img }
    const shift = (e: At) => { const to = toBoard(e.clientX, e.clientY); cur = { ...from, x: Math.round((from.x + to.x - start.x) * 100) / 100, y: Math.round((from.y + to.y - start.y) * 100) / 100, z }; show(cur); tellShift(it.id, { [p.id]: cur }) }
    const begin = () => { moved = true; touched.current = true; hold(it.id, [p.id]); el.dataset.grab = ''; el.style.zIndex = '99999' }
    const leave = () => { if (!out) { out = true; el.dataset.out = ''; show(from); tellShift(it.id, { [p.id]: from }, true) } }
    const back = () => { if (out) { out = false; delete el.dataset.out; stopCarrying() } }
    const lay = (keep: boolean) => {
      delete el.dataset.grab; delete el.dataset.out; el.style.zIndex = String(layers.get(p.id))
      if (keep) save(p.id, cur); else { show(from); tellShift(it.id, { [p.id]: from }, true) }
      letGo(it.id, [p.id])
    }
    if (how === 'move' && e.pointerType === 'mouse') return void (lift.current = e => {
      const off = new AbortController(), on = { signal: off.signal, capture: true }, d = e.dataTransfer
      if (hidden(p)) d.setData('application/x-voidsync-move', p.id); else fill(d)
      d.effectAllowed = 'all'; d.setDragImage(blank, 0, 0)
      lifted.now = { gallery: it.id, id: p.id }
      begin()
      const end = (keep: boolean) => { off.abort(); stop.current = () => {}; lifted.now = null; stopCarrying(); lay(keep) }
      const inside = (e: At) => root.current!.closest('.shell')!.contains(document.elementFromPoint(e.clientX, e.clientY)), listed = (e: Event) => (hidden(p) ? null : (e.target as Element).closest?.('.chat-row') ?? null)
      document.addEventListener('dragover', e => {
        if (inside(e)) { e.preventDefault(); e.dataTransfer!.dropEffect = 'move'; back(); return shift(e) }
        leave()
        const row = listed(e)
        if (row) { e.preventDefault(); e.dataTransfer!.dropEffect = 'copy' }
        if (!hidden(p)) showTag({ x: e.clientX, y: e.clientY }, label, row)
      }, on)
      document.addEventListener('dragleave', e => { if (!e.relatedTarget) { leave(); stopCarrying() } }, on)
      document.addEventListener('drop', e => {
        const row = listed(e)
        if (inside(e)) { e.preventDefault(); e.stopPropagation(); shift(e); end(true) } else if (row) { e.preventDefault(); e.stopPropagation(); end(false); dropInto(row, fill) }
      }, on)
      document.addEventListener('dragend', () => end(false), on)
      // There's none during a drag. `dragend` stays away when the picture is gone.
      document.addEventListener('mousemove', () => end(false), on)
      stop.current = () => end(false)
    })
    const move = (e: PointerEvent) => {
      if (e.pointerId !== id) return
      if (!moved) {
        if (Math.hypot(e.clientX - sx, e.clientY - sy) < 4) return
        begin(); el.setPointerCapture(id)
      }
      const to = toBoard(e.clientX, e.clientY)
      if (outside(e)) {
        leave()
        return carryOver({ x: e.clientX, y: e.clientY }, takers, fill, label)
      }
      back()
      if (how === 'move') return shift(e)
      if (how === 'turn') cur = { ...from, z, r: angle((Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI + 90, e.shiftKey) }
      else cur = { ...pull(p, from, how[0], how[1], { x: corner.x + to.x - start.x, y: corner.y + to.y - start.y }), z }
      show(cur); tellShift(it.id, { [p.id]: cur })
    }
    const end = (keep: boolean, e?: PointerEvent) => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', cancel); removeEventListener('keydown', key, true)
      stop.current = () => {}
      if (!moved) return
      if (out) { if (keep && e) carryDrop({ x: e.clientX, y: e.clientY }, takers, fill); else stopCarrying() }
      lay(keep && !out)
    }
    const up = (e: PointerEvent) => { if (e.pointerId === id) end(true, e) }, cancel = (e: PointerEvent) => { if (e.pointerId === id) end(false) }
    const key = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(false) } }
    stop.current(); stop.current = () => end(false)
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', cancel); addEventListener('keydown', key, true)
  }
  function keys(e: KeyboardEvent, p: Pic) {
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], n = (e.shiftKey ? 40 : 8) / eye.current.s
    if (e.key === 'Escape') setPicked(null)
    if (phone || (!by && e.key !== 'Delete')) return
    e.preventDefault(); e.stopPropagation()
    if (by) { touched.current = true; const a = at(p); save(p.id, { ...a, x: a.x + by[0] * n, y: a.y + by[1] * n }) } else removePic(it.id, p)
  }
  const press = (e: MouseEvent, p: Pic) => { if (hidden(p)) onReveal(p.id); else if (phone || !e.detail) onOpen(p.id) }
  const tidy = () => { touched.current = false; placePics(it.id, inRows(it.pics, Math.max(600, Math.sqrt(it.pics.length) * 260), 200)) }
  const style = (a: Place, z = 1) => ({ transform: place(a), width: a.w, zIndex: z }) as CSSProperties
  return (
    <div ref={root} className={`pinboard ${active ? 'active' : ''} ${phone ? '' : 'loose'} ${loose ? 'loose' : ''}`} onContextMenu={e => { if (!phone) offer(e, [it.pics.length > 1 && { label: 'Tidy into rows', icon: LayoutGrid, run: tidy }, { label: 'Fit everything', icon: Maximize, run: () => fit() }]) }}>
      <ul ref={board}>
        {it.pics.map(p => {
          const a = at(p), by = it.members.find(m => m.id === shifts[p.id]?.by), on = picked === p.id && !phone
          if (!on && !by && !(part && inside(part, p, a))) return null
          return (
            <li key={p.id} data-pic={p.id} data-by={by && ''} className={`${on ? 'picked' : ''} ${clock - seen.get(p.id)! < 500 ? 'fresh' : ''} ${hidden(p) ? 'covered' : ''}`} style={{ ...style(a, by ? 99998 : layers.get(p.id)), aspectRatio: `${p.w}/${p.h}`, '--h': by?.hue } as CSSProperties}
              draggable={!phone} onDragStart={e => { e.stopPropagation(); const go = lift.current; lift.current = null; if (go) go(e); else e.preventDefault() }} onPointerDownCapture={() => { lift.current = null }} onPointerDown={e => grab(e, p, 'move')} onFocus={() => setPicked(p.id)} onKeyDown={e => keys(e, p)} onDoubleClick={() => { if (!phone && !hidden(p)) onOpen(p.id) }} onContextMenu={e => { setPicked(p.id); offer(e, ...menu(p)) }}>
              <Tile pic={p} it={it} hidden={hidden(p)} full={a.w * sharp * devicePixelRatio > 860} side={Math.max(a.w, (a.w * p.h) / p.w) * sharp} onOpen={e => press(e, p)} />
              <PicStar pic={p} hidden={hidden(p)} />
              {by && <small className="who">{called(by)}</small>}
              {on && <div className="frame">{CORNERS.map((c, i) => <i key={i} className={`corner c${i}`} onPointerDown={e => grab(e, p, c)} />)}<i className="turn" title="Turn. Shift goes in steps" onPointerDown={e => grab(e, p, 'turn')}><RotateCw size={13} /></i></div>}
            </li>)
        })}
        {waiting.filter(c => c.at && !it.pics.some(p => p.id === c.id)).map(c => <li key={c.id} className="coming" style={{ ...style(c.at!, 99997), aspectRatio: `${c.w}/${c.h}` }}>{c.preview && <img src={c.preview} alt="" />}<progress value={c.part} aria-label="Adding a picture" /></li>)}
      </ul>
    </div>
  )
}
