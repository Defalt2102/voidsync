/**
 * Who is looking at something shared right now. A block counts as long as it's in view, in a tab that's in front,
 * with someone there. Everyone's browser says so about itself, the server passes it on (server/seeing.ts).
 */
import { useEffect, type RefObject } from 'react'
import { create } from 'zustand'
import { announceSeeing, onLive } from './live.ts'
import { useBoard } from '../state/board.ts'

/** This much of the block has to be visible, or it fills this much of the window. */
const ENOUGH = .25
/** Nobody touched mouse or keys for this long: they've likely left. */
const GONE = 5 * 60_000
/** Scrolling past or a glance at another tab isn't leaving. */
const PATIENCE = 1500

const useAll = create<Record<string, number[]>>(() => ({}))
onLive(e => { if (e.t === 'seeing') useAll.setState({ [e.what]: e.users }) })

const blocks = new Map<Element, { what: string; visible: boolean }>()
/** Something shared that isn't a block: the board itself. */
let around = ''
let said = '', timer = 0, touched = Date.now(), away = false
const now = () => [...new Set(document.hidden || away ? [] : [...(around ? [around] : []), ...[...blocks].filter(([el, b]) => b.visible && !el.classList.contains('dimmed')).map(([, b]) => b.what)])].sort()
function tell() {
  clearTimeout(timer)
  const next = now(), old = said ? said.split(' ') : []
  const say = () => { const all = now(); if (all.join(' ') !== said) { said = all.join(' '); announceSeeing(all) } }
  if (next.some(w => !old.includes(w))) timer = window.setTimeout(say, 60)
  else if (next.length !== old.length) timer = window.setTimeout(say, PATIENCE)
}
const eye = new IntersectionObserver(all => {
  for (const e of all) { const b = blocks.get(e.target); if (b) b.visible = e.intersectionRatio >= ENOUGH || e.intersectionRect.width * e.intersectionRect.height >= innerWidth * innerHeight * ENOUGH }
  tell()
}, { threshold: [0, .05, .1, .15, .2, ENOUGH, .4, .6, 1] })
document.addEventListener('visibilitychange', tell)
const here = () => { touched = Date.now(); if (away) { away = false; tell() } }
for (const t of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart', 'focus'] as const) addEventListener(t, here, { passive: true, capture: true })
setInterval(() => { if (!away && Date.now() - touched > GONE) { away = true; tell() } }, 15_000)
// Focusing on one block hides the others. Their class changes with the next render.
useBoard.subscribe((s, p) => { if (s.focus !== p.focus) setTimeout(tell, 100) })

export function lookAt(what: string) { around = what; tell() }

const NOBODY: number[] = []
/** Says that the block around `el` shows this, and returns who else has it in view. */
export function useSeeing(what: string, el: RefObject<Element | null>): number[] {
  useEffect(() => {
    const block = el.current?.closest('.block')
    if (!block) return
    blocks.set(block, { what, visible: false }); eye.observe(block)
    return () => { eye.unobserve(block); blocks.delete(block); tell() }
  }, [what])
  return useSeen(what)
}
export const seenNow = (what: string) => useAll.getState()[what] ?? NOBODY
export const useSeen = (what: string) => useAll(s => s[what]) ?? NOBODY
