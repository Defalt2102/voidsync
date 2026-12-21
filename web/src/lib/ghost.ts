import type { Rect } from '../state/board.ts'

export const place = (x: number, y: number) => `translate(${x}px,${y}px)`
/** The dashed outline that shows where a block will land. */
export function ghost(r: Rect | null) {
  const el = document.getElementById('ghost')!
  el.classList.toggle('on', !!r)
  if (r) Object.assign(el.style, { transform: place(r.x, r.y), width: `${r.w}px`, height: `${r.h}px` })
}
