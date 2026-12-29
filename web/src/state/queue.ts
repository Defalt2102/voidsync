/** Popups that come by themselves wait in line here, so there's only ever one. Those behind it show as a stack: components/InLine.tsx. */
import { useEffect } from 'react'
import { create } from 'zustand'

/** Who goes first, and the windows each of them opens. */
export const LINE = { renew: ['.renew'], steps: ['.choose-look', '.showcase'], notes: ['.whats-new', '.showcase', '.debut'], mode: ['.is-pitch'], mal: ['.is-mal-news'], discord: ['.discord-offer'], companion: ['.guide'] } as const
export type InLine = keyof typeof LINE
const order = Object.keys(LINE) as InLine[]
/** Whether someone is in the middle of a film, another window or another tab. */
const free = () => !document.hidden && !document.fullscreenElement && !document.querySelector('dialog[open]')

export const useLine = create<{ now: InLine | null; waiting: InLine[] }>(() => ({ now: null, waiting: [] }))
/** The next one, from everything that waits. */
export const nextOf = (waiting: InLine[]) => order.find(id => waiting.includes(id)) ?? null
let look = 0
function next() {
  clearTimeout(look)
  const { now, waiting } = useLine.getState(), id = nextOf(waiting)
  if (now || !id) return
  if (free()) useLine.setState({ now: id, waiting: waiting.filter(w => w !== id) }); else look = window.setTimeout(next, 1000)
}
/** Not right away: what shows up together is sorted first, and the window before has to be gone. */
const soon = () => { clearTimeout(look); look = window.setTimeout(next, 60) }
function join(id: InLine, asked: boolean) {
  const { now, waiting } = useLine.getState()
  if (now === id) return
  if (asked) { clearTimeout(look); return useLine.setState({ now: id, waiting: [...waiting.filter(w => w !== id), ...(now ? [now] : [])] }) }
  if (!waiting.includes(id)) { useLine.setState({ waiting: [...waiting, id] }); soon() }
}
function leave(id: InLine) {
  const { now, waiting } = useLine.getState()
  if (now === id || waiting.includes(id)) { useLine.setState({ now: now === id ? null : now, waiting: waiting.filter(w => w !== id) }); soon() }
}
/** Whether it's this popup's turn. `asked`: somebody pressed a button for it, so it comes at once. */
export function useInLine(id: InLine, wanted: boolean, asked = false) {
  useEffect(() => { if (wanted) join(id, asked); else leave(id) }, [id, wanted, asked])
  useEffect(() => () => leave(id), [id])
  return useLine(s => s.now === id) && wanted
}
