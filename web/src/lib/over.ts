/**
 * Whether something is held over a drop zone, for "Drop here". Being left isn't enough to know that it's over: browsers don't say so when the piece under
 * the pointer disappears, or when nobody listens for a moment. So it also ends with the drag, over anything else, and once the pointer moves without a drag.
 */
import { useEffect, useState } from 'react'

let held = 0
/** `set(e)` in `onDragOver`, `set(false)` when it's dropped, `left(e)` in `onDragLeave`. */
export function useOver() {
  const [zone, setZone] = useState<Element | null>(null)
  useEffect(() => {
    if (!zone) return
    const end = () => setZone(null), over = (e: Event) => { held = Date.now(); if (!zone.isConnected || !e.composedPath().includes(zone)) end() }
    // What's carried by hand (carry.ts) moves the pointer too, and says `dragover` right after.
    const move = () => { const at = Date.now(); setTimeout(() => { if (held < at) end() }, 60) }
    const heard: [string, (e: Event) => void][] = [['dragover', over], ['drop', end], ['dragend', end], ['pointermove', move]]
    for (const [t, f] of heard) document.addEventListener(t, f, true)
    return () => { for (const [t, f] of heard) document.removeEventListener(t, f, true) }
  }, [zone])
  return {
    over: !!zone,
    set: (e: { currentTarget: EventTarget } | false) => { if (e) held = Date.now(); setZone(e ? e.currentTarget as Element : null) },
    left: (e: { currentTarget: EventTarget; relatedTarget: EventTarget | null }) => { if (!(e.currentTarget as Element).contains(e.relatedTarget as Node | null)) setZone(null) },
  }
}
