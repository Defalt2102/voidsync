/** The dock: a few favourite blocks below VoidSync's button. A click pins one beside Discord. Which ones is up to people, and until they chose, it's what most would want there. */
import { BLOCKS } from '../pages/icons.js'

export const MOST = 5, /** How high each one and the button for choosing are, in Discord's list. */ STEP = 40, MORE = 30
const USUAL = ['delivery', 'watchlist', 'radio', 'chat']
/** What the dock has to know of the blocks on someone's boards, from what the server says. Groups are mats for others, not blocks to look at. */
export function known(blocks, boards) {
  const names = new Map(boards.map(b => [b.id, String(b.name)])), order = boards.map(b => b.id)
  const all = blocks.filter(b => b.type !== 'group').map(b => ({ id: String(b.id), type: String(b.type), title: String(b.title || BLOCKS[b.type]?.name || 'Block').slice(0, 60), at: b.board ?? 'main' }))
  return all.sort((a, b) => order.indexOf(a.at) - order.indexOf(b.at) || a.title.localeCompare(b.title)).map(({ at, ...b }) => ({ ...b, board: names.size > 1 ? names.get(at) ?? '' : '' }))
}
/** The blocks in the dock, in order. One that was removed from its board isn't there. */
export function docked(all, chosen) {
  const ids = chosen ?? USUAL.flatMap(t => all.find(b => b.type === t)?.id ?? []).slice(0, 3)
  return ids.flatMap(id => all.find(b => b.id === id) ?? []).slice(0, MOST)
}
/** How many fit: the servers keep most of the list. */
export const fits = height => Math.max(1, Math.floor((height * .42 - MORE - 52) / STEP))
/** How much room it takes for `n` blocks. Without any block on any board there's nothing to choose either. */
export const high = (n, any) => (any ? n * STEP + MORE : 0)
