/** The compass at the top of the canvas: every block from left to right, with the one you're looking at in the middle. A click flies there. */
import { useEffect, useMemo, useRef } from 'react'
import { EyeOff } from 'lucide-react'
import type { Block } from '../../../shared/types.ts'
import { meta } from '../blocks/meta.ts'
import { registry } from '../blocks/registry.ts'
import { calm } from '../lib/calm.ts'
import { offer } from '../lib/menu.ts'
import { flyTo, onCamera, useBoard, viewRect } from '../state/board.ts'
import { setCompass, useCompass } from '../state/compass.ts'
import { hueOf } from './BlockFrame.tsx'
import './compass.css'

/** With fewer, everything is in view anyway. */
const FEW = 3
const mid = (b: Block) => b.x + b.w / 2
const shown = (blocks: Record<string, Block>) => Object.values(blocks).filter(b => !b.config.pin).sort((a, b) => mid(a) - mid(b) || a.y - b.y)

export function Compass() {
  const on = useCompass(s => s.on)
  // Only what's in it, so that typing into a block doesn't draw this again.
  const key = useBoard(s => (on ? shown(s.blocks).map(b => `${b.id}\t${b.title ?? ''}\t${b.accent ?? ''}`).join('\n') : '')), focus = useBoard(s => !!s.focus)
  const list = useMemo(() => shown(useBoard.getState().blocks), [key]), strip = useRef<HTMLDivElement>(null), busy = useRef(false), there = on && list.length >= FEW && !focus
  useEffect(() => {
    if (!there) return
    const el = strip.current!
    let raf = 0, now = ''
    const look = () => {
      raf = 0
      const v = viewRect(), x = v.x + v.w / 2, y = v.y + v.h / 2, far = (b: Block) => Math.hypot(Math.max(b.x - x, 0, x - b.x - b.w), Math.max(b.y - y, 0, y - b.y - b.h))
      // Of a group and what's on it, the block counts.
      const near = shown(useBoard.getState().blocks).map(b => ({ b, d: far(b) + (b.type === 'group' ? 1 : 0) })).sort((a, b) => a.d - b.d)[0]?.b.id ?? ''
      if (near === now) return
      now = near
      for (const n of el.children) n.toggleAttribute('data-now', (n as HTMLElement).dataset.to === near)
      const at = el.querySelector<HTMLElement>('[data-now]')
      if (at && !busy.current) el.scrollTo({ left: at.offsetLeft + at.offsetWidth / 2 - el.clientWidth / 2, behavior: calm() ? 'auto' : 'smooth' })
    }
    const stop = onCamera(() => { raf ||= requestAnimationFrame(look) })
    // The wheel turns the strip. React's own listener can't keep the page from zooming.
    const wheel = (e: WheelEvent) => { e.preventDefault(); el.scrollLeft += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => { stop(); cancelAnimationFrame(raf); el.removeEventListener('wheel', wheel) }
  }, [there, key])
  if (!there) return null
  return (
    <nav className="compass" aria-label="Blocks on this board" onPointerEnter={() => { busy.current = true }} onPointerLeave={() => { busy.current = false }} onContextMenu={e => offer(e, [{ label: 'Hide the compass', icon: EyeOff, run: () => setCompass(false) }])}>
      <div ref={strip}>{list.map(b => {
        const { icon: Icon } = registry[b.type], name = b.title || meta[b.type].name
        return <button key={b.id} type="button" data-to={b.id} title={`Go to ${name}`} style={b.accent ? { '--accent': `oklch(var(--al) .15 ${hueOf(b.accent)})` } as any : undefined} onClick={() => { const now = useBoard.getState().blocks[b.id]; if (now) flyTo(now) }}><Icon size={14} /><span>{name}</span></button>
      })}</div>
    </nav>
  )
}
