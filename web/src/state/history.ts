/** Undo and redo for blocks: moving, resizing, adding, removing. What happens in one go is undone in one go. */
import type { Block } from '../../../shared/types.ts'
import { restore } from './board.ts'
import { useSession } from './session.ts'
import { toast } from './ui.ts'

/** Blocks as they were. Null for one that didn't exist. */
export type Before = Record<string, Block | null>
/** Something else that can be undone. `run` does that, and gives what does it again. */
export class Step { run: () => Step; constructor(run: () => Step) { this.run = run } }
const turn = (it: Before | Step) => (it instanceof Step ? it.run() : restore(it))
let past: (Before | Step)[] = [], future: (Before | Step)[] = [], now: Before | null = null

export function record(before: Before) {
  if (!now) {
    past.push((now = {})); future = []
    if (past.length > 60) past.shift()
    setTimeout(() => { now = null })
  }
  for (const [id, b] of Object.entries(before)) if (!(id in now)) now[id] = b
}
export function recordStep(run: () => Step) { past.push(new Step(run)); future = []; now = null; if (past.length > 60) past.shift() }
/** For the Undo in a message, which means this change and not whatever came after it. */
export function undoLast(): () => void {
  const it = past.at(-1)
  return () => { if (it && past.includes(it)) { past = past.filter(e => e !== it); future.push(turn(it)) } }
}
export function undo() { const it = past.pop(); if (it) future.push(turn(it)); else toast('Nothing to undo.') }
export function redo() { const it = future.pop(); if (it) past.push(turn(it)); else toast('Nothing to redo.') }

useSession.subscribe((s, p) => { if (!s.me && p.me) { past = []; future = [] } })
addEventListener('keydown', e => {
  const key = e.key.toLowerCase()
  if (!(e.ctrlKey || e.metaKey) || e.altKey || (key !== 'z' && key !== 'y') || !useSession.getState().me) return
  // Text has its own undo.
  if ((e.target as Element).closest?.('input, textarea, [contenteditable=true]') || document.querySelector('dialog[open]')) return
  e.preventDefault()
  if (key === 'y' || e.shiftKey) redo(); else undo()
})
