import { Blend } from 'lucide-react'
import type { PointerEvent } from 'react'
import type { Block } from '../../../shared/types.ts'
import { updateConfig } from '../state/board.ts'

const THUMB = 14
export const glassOf = (b: Block) => (typeof b.config.glass === 'number' ? b.config.glass : 65)

/** How see-through a pinned chat is over a player in fullscreen. */
export function Glass({ block }: { block: Block }) {
  const set = (v: number) => updateConfig(block.id, { glass: Math.round(Math.max(0, Math.min(100, v))) })
  // Done by hand, because the first press after going fullscreen is passed on by pins.ts, and browsers ignore those.
  function slide(e: PointerEvent<HTMLInputElement>) {
    e.stopPropagation()
    if (e.button) return
    const r = e.currentTarget.getBoundingClientRect(), to = (x: number) => set((x - r.left - THUMB / 2) / (r.width - THUMB) * 100)
    const move = (e: globalThis.PointerEvent) => to(e.clientX)
    const end = () => { document.body.classList.remove('grabbed'); removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end) }
    e.currentTarget.focus({ preventScroll: true })
    // Or a player below would swallow the pointer.
    document.body.classList.add('grabbed')
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end)
    to(e.clientX)
  }
  return (
    <label className="glass" title="See-through">
      <Blend size={15} />
      <input type="range" min={0} max={100} aria-label="See-through" value={glassOf(block)} onChange={e => set(+e.target.value)} onPointerDown={slide} onMouseDown={e => e.preventDefault()} />
    </label>
  )
}
