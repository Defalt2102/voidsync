import { create } from 'zustand'
import { whenStatus } from '../lib/live.ts'
import type { Art } from '../../../shared/types.ts'

export interface Toast { id: number; text: string; action?: { label: string; run: () => void } }
interface UI {
  online: boolean
  toasts: Toast[]
  panel: 'follows' | 'profile' | null
  voidOpen: boolean
  /** Where on the canvas the next block goes, after a double-click there. */
  spot: { x: number; y: number } | null
  /** A block is being dragged; `over` when it hangs above the void. */
  drag: { over: boolean } | null
  lightbox: { items: Art[]; index: number } | null
}
export const useUI = create<UI>(() => ({ online: true, toasts: [], panel: null, voidOpen: false, spot: null, drag: null, lightbox: null }))
whenStatus(online => useUI.setState({ online }))

let n = 0
export const dismiss = (id: number) => useUI.setState(s => ({ toasts: s.toasts.filter(t => t.id !== id) }))
export function toast(text: string, action?: Toast['action']) {
  const id = ++n
  useUI.setState(s => ({ toasts: [...s.toasts.filter(t => t.text !== text), { id, text, action }].slice(-3) }))
  setTimeout(() => dismiss(id), action ? 7000 : 4000)
}
export const openArt = (items: Art[], index: number) => useUI.setState({ lightbox: { items, index } })
