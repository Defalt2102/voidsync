/**
 * A gallery in rows. Only the pictures around what's in view are really there, so hundreds of them cost as much as a few.
 * They're placed by hand, and slide to a new place when others come, go or move.
 */
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type ReactNode } from 'react'
import { calm } from '../../lib/calm.ts'
import { lifted } from '../../lib/intake.ts'
import { seats } from '../../lib/pinboard.ts'

export interface Row { id: string; ratio: number; className: string; /** `side` is the longer side it's shown at. */ draw: (side: number) => ReactNode }
const EDGE = 8, MORE = 600

export function Rows({ items, tall, left, onOver }: { items: Row[]; tall: number; /** Whether this one is really gone, and not only out of view. */ left: (id: string) => boolean; onOver: (e: DragEvent, id: string) => void }) {
  const [view, setView] = useState({ width: 0, height: 0, top: 0 }), known = useRef<Map<string, number> | null>(null), was = useRef(0), list = useRef<HTMLUListElement>(null)
  useLayoutEffect(() => {
    const el = list.current!.parentElement!
    const measure = () => setView(v => { const next = { width: el.clientWidth, height: el.clientHeight, top: Math.floor(el.scrollTop / 160) * 160 }; return v.width === next.width && v.height === next.height && v.top === next.top ? v : next })
    const o = new ResizeObserver(measure)
    measure(); o.observe(el); el.addEventListener('scroll', measure, { passive: true })
    return () => { o.disconnect(); el.removeEventListener('scroll', measure) }
  }, [])
  const shapes = items.map(i => i.ratio).join(), { all, height } = useMemo(() => seats(items.map(i => i.ratio), Math.max(0, view.width - EDGE * 2), tall), [shapes, view.width, tall])
  // New ones pop up. Those that were there all along don't when they scroll into view.
  const now = Date.now(), first = !known.current, seen = (known.current ??= new Map())
  for (const i of items) if (!seen.has(i.id)) seen.set(i.id, first ? 0 : now)
  // While the block is resized, everything stays with its edge.
  const still = was.current !== view.width
  useLayoutEffect(() => { was.current = view.width })
  return (
    <ul ref={list} className={`pics ${still ? 'still' : ''}`} style={{ height: height + EDGE * 2 }}>
      {view.width > 0 && items.map((it, n) => {
        const s = all[n], y = s.y + EDGE
        // The one being dragged stays, or the browser wouldn't say when that ends.
        if ((y + tall < view.top - MORE || y > view.top + view.height + MORE) && lifted.now?.id !== it.id) return null
        return <Seat key={it.id} left={() => left(it.id)} className={`${it.className} ${now - seen.get(it.id)! < 500 ? 'fresh' : ''}`} style={{ transform: `translate(${s.x + EDGE}px,${y}px)`, width: s.w, height: tall }} onOver={e => onOver(e, it.id)}>{it.draw(Math.max(s.w, tall))}</Seat>
      })}
    </ul>
  )
}
function Seat({ left, className, style, onOver, children }: { left: () => boolean; className: string; style: CSSProperties; onOver: (e: DragEvent) => void; children: ReactNode }) {
  const el = useRef<HTMLLIElement>(null), gone = useRef(left)
  gone.current = left
  // Removed: a copy of it shrinks away while the others move up.
  useLayoutEffect(() => () => {
    const li = el.current, list = li?.parentElement
    if (!li || !list || calm() || !gone.current()) return
    const ghost = li.cloneNode(true) as HTMLElement
    ghost.inert = true; ghost.classList.remove('fresh'); ghost.classList.add('gone'); list.append(ghost)
    ghost.animate({ opacity: [1, 0], scale: [1, 0.6] }, { duration: 160, fill: 'forwards' }).finished.finally(() => ghost.remove())
  }, [])
  return <li ref={el} className={className} style={style} onDragOver={onOver}>{children}</li>
}
