/** Blocks falling into the void, and changes the others make on a shared board, played as if they were made here. */
import type { Block } from '../../../shared/types.ts'
import { camera, isStacked, toWorld, useBoard, type Rect } from '../state/board.ts'
import { useSession } from '../state/session.ts'
import { desks } from '../state/desks.ts'
import { calm } from './calm.ts'
import { ripple } from './dots.ts'
import { place } from './ghost.ts'

export { calm }
export const voidCenter = () => {
  const r = document.getElementById('void')!.getBoundingClientRect()
  return { x: r.x + r.width / 2, y: r.y + r.height / 2, reach: r.width * 0.95 }
}
export function fall(node: HTMLElement, from: Rect, scale: number, gone: () => void) {
  const v = voidCenter(), at = toWorld(v.x, v.y)
  node.style.pointerEvents = 'none'
  node.animate([
    { transform: `${place(from.x, from.y)} rotate(0deg) scale(${scale})`, opacity: 1 },
    { transform: `${place(at.x - from.w / 2, at.y - from.h / 2)} rotate(200deg) scale(.1,.22)`, opacity: 1, offset: 0.7 },
    { transform: `${place(at.x - from.w / 2, at.y - from.h / 2)} rotate(340deg) scale(0)`, opacity: 0 },
  ], { duration: 460, easing: 'cubic-bezier(.5,0,.9,.6)', fill: 'forwards' }).onfinish = () => { gone(); ripple(v.x, v.y, 1.6) }
}
export const land = (r: Rect) => ripple((r.x + r.w / 2) * camera.s + camera.x, (r.y + r.h / 2) * camera.s + camera.y)

/** The element of a block or a group. */
export const nodeOf = (id: string) => document.querySelector<HTMLElement>(`.world > :is([data-block="${id}"], [data-mat="${id}"])`)

/** A picture of a block, as the block itself is about to go. */
function leave(node: HTMLElement, b: Block) {
  const copy = node.cloneNode(true) as HTMLElement, canvases = node.querySelectorAll('canvas')
  // Players would start again.
  copy.querySelectorAll('iframe, video, audio').forEach(n => n.remove())
  copy.querySelectorAll('canvas').forEach((c, i) => { try { if (canvases[i].width) c.getContext('2d')?.drawImage(canvases[i], 0, 0) } catch { /* stays empty */ } })
  for (const n of [copy, ...copy.querySelectorAll('[id]')]) n.removeAttribute('id')
  delete copy.dataset.block; delete copy.dataset.mat
  copy.inert = true; copy.ariaHidden = 'true'
  copy.classList.add('leaving')
  node.parentElement!.append(copy)
  // An ungrouped mat only fades. What was on it stays.
  if (b.type === 'group' || calm()) return void (copy.animate({ opacity: [1, 0] }, { duration: 260, fill: 'forwards' }).onfinish = () => copy.remove())
  const m = new DOMMatrix(node.style.transform)
  fall(copy, { x: m.e, y: m.f, w: b.w, h: b.h }, 1, () => copy.remove())
}

const lit = new Map<string, number>()
/** A block glows in the colour of whoever is changing it, for as long as they do. */
function glow(id: string, hue: number) {
  const node = nodeOf(id)
  if (!node) return
  node.style.setProperty('--by', String(hue)); node.dataset.changing = ''
  clearTimeout(lit.get(id))
  lit.set(id, window.setTimeout(() => { lit.delete(id); delete nodeOf(id)?.dataset.changing }, 1200))
}

/** Called before someone's changes to the shown board are taken in. What came of them here is passed, so own changes coming back play nothing. */
export function playBack(desk: number, by: number | undefined, next: Block[], gone: string[]) {
  const { blocks, focus, spawned } = useBoard.getState()
  if (document.hidden || focus) return
  const fresh = next.filter(b => !blocks[b.id])
  if (fresh.length) useBoard.setState({ spawned: new Set([...spawned, ...fresh.map(b => b.id)]) })
  if (isStacked()) return
  for (const id of gone) { const node = nodeOf(id); if (node && blocks[id] && !node.matches('.pinned')) leave(node, blocks[id]) }
  const hue = by === useSession.getState().me?.id ? undefined : desks.use.getState().all[desk]?.members.find(m => m.id === by)?.hue, moved: Block[] = []
  for (const b of next) {
    const was = blocks[b.id]
    if (!was) continue
    if (['x', 'y', 'w', 'h'].some(k => was[k as 'x'] !== b[k as 'x'])) { if (!blocks[b.group ?? ''] || !next.some(m => m.id === b.group)) moved.push(b) }
    else if (hue !== undefined && (was.title !== b.title || was.accent !== b.accent || JSON.stringify(was.config) !== JSON.stringify(b.config))) glow(b.id, hue)
    // Let go: it settles with the usual spring.
    nodeOf(b.id)?.classList.remove('held', 'doomed')
  }
  // Tidying up moves everything, which would be a storm.
  if (moved.length < 4) for (const b of moved) land(b)
}
