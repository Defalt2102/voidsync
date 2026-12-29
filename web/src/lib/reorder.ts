/** Putting the rows of a list in another order by dragging them, or from their menu: a radio's playlist, what's up next in a watchroom. */
import { useState, type DragEvent } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import type { Item } from './menu.ts'

const ROW = 'application/x-voidsync-row'
/** `ids` with `id` before or after `to`. */
export function moved(ids: string[], id: string, to: string, after: boolean): string[] {
  const rest = ids.filter(x => x !== id), at = rest.indexOf(to)
  return at < 0 || !ids.includes(id) ? ids : rest.toSpliced(at + Number(after), 0, id)
}
/** `row(id)` goes onto each entry, `items(id)` into its menu. `across`: they lie side by side. Firefox only starts drags beside buttons, so each needs a `.row-grip`. */
export function useReorder(ids: string[], put: (ids: string[]) => void, across = false) {
  const [held, setHeld] = useState<string | null>(null), [mark, setMark] = useState<{ id: string; after: boolean } | null>(null)
  const end = () => { setHeld(null); setMark(null) }
  const row = (id: string) => ({
    draggable: ids.length > 1, 'data-drop': mark?.id === id && held !== id ? (mark.after ? 'after' : 'before') : undefined, 'data-held': held === id || undefined,
    onDragStart: (e: DragEvent) => { e.stopPropagation(); e.dataTransfer.setData(ROW, id); e.dataTransfer.effectAllowed = 'move'; setHeld(id) },
    onDragOver: (e: DragEvent) => {
      if (!held) return
      e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'move'
      const r = e.currentTarget.getBoundingClientRect(), after = across ? e.clientX > r.x + r.width / 2 : e.clientY > r.y + r.height / 2
      if (mark?.id !== id || mark.after !== after) setMark({ id, after })
    },
    onDrop: (e: DragEvent) => {
      if (!held) return
      e.preventDefault(); e.stopPropagation()
      const next = mark ? moved(ids, held, mark.id, mark.after) : ids
      end()
      if (next.some((x, i) => x !== ids[i])) put(next)
    },
    onDragEnd: end,
  })
  const items = (id: string): (Item | false)[] => {
    const i = ids.indexOf(id)
    return [i > 0 && { label: 'Move up', icon: ArrowUp, run: () => put(moved(ids, id, ids[i - 1], false)) }, i < ids.length - 1 && { label: 'Move down', icon: ArrowDown, run: () => put(moved(ids, id, ids[i + 1], true)) }]
  }
  return { row, items }
}
