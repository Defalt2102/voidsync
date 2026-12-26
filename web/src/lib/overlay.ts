/** Opens a dialog over everything. A real modal would make pinned chats unusable, so while there are any, it only floats. */
import { useEffect, useRef, type RefObject } from 'react'
import { raisePins } from './pins.ts'

export function useOverlay(ref: RefObject<HTMLDialogElement | null>, open: boolean, close: () => void) {
  const end = useRef(close)
  end.current = close
  /** What to type in comes first, if there's such a thing. */
  const focus = (d: HTMLDialogElement) => (d.querySelector<HTMLElement>('[data-first]') ?? d).focus()
  useEffect(() => {
    const d = ref.current!
    if (!open) return
    if (!document.querySelector('.pinned, .devsuite')) { d.showModal(); focus(d); return () => d.close() }
    const before = document.activeElement as HTMLElement | null
    d.popover = 'manual'
    d.showPopover(); focus(d)
    raisePins(); dispatchEvent(new Event('overlay'))
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented && !document.fullscreenElement) end.current() }
    addEventListener('keydown', key)
    return () => { removeEventListener('keydown', key); d.hidePopover(); d.popover = null; before?.focus?.({ preventScroll: true }) }
  }, [open])
}
