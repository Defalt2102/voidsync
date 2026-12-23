/** Something that floats above everything at a point, and goes away when the person does something else. */
import { useEffect, useLayoutEffect, useRef } from 'react'

export interface Spot { x: number; y: number; /** What opened it. Clicks there are its own business. */ by?: Element }
/** An open dialog makes everything outside it unusable, so floating things go inside. */
export function layer(by?: Element) {
  // The same goes for what's in fullscreen, unless that's the page. And a chat in its own window has its own page.
  const page = by?.ownerDocument ?? document, full = page.fullscreenElement
  return full?.contains(by ?? null) && full !== page.documentElement ? full : [...page.querySelectorAll('dialog[open]')].at(-1) ?? page.body
}

const bound = (w: Window) => ({ addEventListener: w.addEventListener.bind(w) as typeof addEventListener, removeEventListener: w.removeEventListener.bind(w) as typeof removeEventListener })
/** Call it in an element with `popover="manual"`. `changed` places it again. */
export function usePopover({ x, y, by }: Spot, close: () => void, changed?: unknown) {
  const el = useRef<HTMLDivElement>(null), end = useRef(close)
  end.current = close
  useLayoutEffect(() => {
    const m = el.current!, before = m.ownerDocument.activeElement as HTMLElement | null
    m.showPopover()
    m.focus({ preventScroll: true })
    return () => before?.focus?.({ preventScroll: true })
  }, [])
  useLayoutEffect(() => {
    const m = el.current!, w = m.offsetWidth, h = m.offsetHeight, { innerWidth, innerHeight } = m.ownerDocument.defaultView!
    const left = x + w > innerWidth - 8 ? Math.max(8, x - w) : x, top = Math.max(8, Math.min(y, innerHeight - h - 8))
    Object.assign(m.style, { left: `${left}px`, top: `${top}px`, transformOrigin: `${x - left}px ${y - top}px` })
  }, [x, y, changed])
  useEffect(() => {
    const away = (e: Event) => { if (!el.current?.contains(e.target as Node) && !by?.contains(e.target as Node)) end.current() }
    const gone = () => end.current(), { addEventListener, removeEventListener } = bound(el.current!.ownerDocument.defaultView!)
    addEventListener('pointerdown', away, true); addEventListener('wheel', away, { capture: true, passive: true })
    addEventListener('blur', gone); addEventListener('resize', gone)
    return () => { removeEventListener('pointerdown', away, true); removeEventListener('wheel', away, true); removeEventListener('blur', gone); removeEventListener('resize', gone) }
  }, [by])
  return el
}
