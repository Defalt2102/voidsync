/** Pictures dropped anywhere on a block, and pasted while pointing at it. */
import { useEffect, useRef, useState, type DragEvent } from 'react'
import { maybePictures, sourcesIn, type Source } from './pictures.ts'

/** The one being moved within a gallery. Browsers don't tell while it's still in the air. */
export const lifted: { now: { gallery: number; id: string } | null } = { now: null }
export function useIntake(take: (s: Source[], at?: { x: number; y: number }) => void, own?: number) {
  const [over, setOver] = useState(false), el = useRef<HTMLDivElement>(null), latest = useRef(take)
  latest.current = take
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      if (!e.clipboardData || !el.current?.matches(':hover, :focus-within') || (e.target as Element).closest?.('input, textarea, [contenteditable=true]')) return
      const found = sourcesIn(e.clipboardData)
      if (found.length) { e.preventDefault(); latest.current(found) }
    }
    addEventListener('paste', paste)
    return () => removeEventListener('paste', paste)
  }, [])
  const mine = () => !!lifted.now && lifted.now.gallery === own
  return { over, on: {
    ref: el,
    onDragOver: (e: DragEvent) => { if (!mine() && maybePictures(e.dataTransfer.types)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setOver(true) } },
    onDragLeave: (e: DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false) },
    onDrop: (e: DragEvent) => { setOver(false); if (mine() || !maybePictures(e.dataTransfer.types)) return; e.preventDefault(); take(sourcesIn(e.dataTransfer), { x: e.clientX, y: e.clientY }) },
  } }
}
