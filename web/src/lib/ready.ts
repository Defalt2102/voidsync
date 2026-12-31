/** The board templates everyone has. Together they use every block but those only admins can add (tested in `test/ready.test.ts`). */
import type { Block, BlockType, Template } from '../../../shared/types.ts'
import { meta } from '../blocks/meta.ts'

/** In steps of the grid (`GRID` in state/board.ts). One step between blocks, and around those on a group, whose name takes two on top. */
const STEP = 24
const at = (type: BlockType, x: number, y: number, w: number, h: number, config: Record<string, unknown> = {}, more: Partial<Block> = {}): Block =>
  ({ id: `${type}-${x}-${y}`, type, x: x * STEP, y: y * STEP, w: w * STEP, h: h * STEP, z: type === 'group' ? 0 : 1, config: { ...structuredClone(meta[type].config), ...config }, ...more })
const today = { group: 'group-0-0' }
export const READY: (Pick<Template, 'name' | 'blocks'> & { about: string })[] = [
  { name: 'A bit of everything', about: 'Art, streams, chat, music and your ideas', blocks: [
    at('danbooru', 0, 0, 22, 36), at('streams', 23, 0, 18, 36), at('chat', 42, 0, 20, 19), at('radio', 42, 20, 20, 16), at('twitter', 63, 0, 16, 20), at('suggest', 63, 21, 16, 15)] },
  { name: 'Art wall', about: 'Every art site, your collection and surprises', blocks: [
    at('danbooru', 0, 0, 22, 40), at('gelbooru', 23, 0, 20, 22), at('pixiv', 44, 0, 20, 22), at('pinterest', 65, 0, 20, 22), at('saved', 23, 23, 20, 17), at('pick', 44, 23, 20, 17), at('slides', 65, 23, 20, 17)] },
  { name: 'Artist’s desk', about: 'Draw, with references, colours and your characters', blocks: [
    at('draw', 0, 0, 36, 25), at('gallery', 0, 26, 20, 20), at('palette', 21, 26, 15, 20), at('character', 37, 0, 20, 31), at('frame', 37, 32, 20, 14), at('pinterest', 58, 0, 19, 46)] },
  { name: 'Stream day', about: 'Who’s live, what’s next, a big player', blocks: [
    at('room', 0, 0, 40, 25, { solo: true }), at('chat', 0, 26, 22, 22), at('twitter', 23, 26, 17, 22), at('streams', 41, 0, 18, 37), at('countdown', 41, 38, 18, 10), at('streams', 60, 0, 18, 48, { mode: 'following', first: 'planned' })] },
  { name: 'Hangout', about: 'Watch, listen, stream and play with friends', blocks: [
    at('room', 0, 0, 43, 27), at('chat', 44, 0, 20, 27), at('guess', 65, 0, 18, 27), at('stream', 0, 28, 24, 20), at('radio', 25, 28, 18, 20), at('activity', 44, 28, 20, 20), at('birthdays', 65, 28, 18, 20)] },
  { name: 'Anime tracker', about: 'Your shows, the season and your ranking', blocks: [
    at('watchlist', 0, 0, 19, 38), at('watchlist', 20, 0, 26, 38, { first: 'season' }), at('tiers', 47, 0, 26, 27), at('countdown', 47, 28, 26, 10)] },
  { name: 'Daily planner', about: 'Dates, to-dos, notes and money', blocks: [
    at('group', 0, 0, 34, 38, {}, { title: 'Today' }), at('cal', 1, 2, 16, 24, {}, today), at('checklist', 18, 2, 15, 24, {}, today), at('countdown', 1, 27, 16, 10, {}, today), at('note', 18, 27, 15, 10, {}, today),
    at('finance', 35, 0, 17, 38), at('delivery', 53, 0, 16, 19), at('birthdays', 53, 20, 16, 18)] },
  { name: 'Gaming corner', about: 'Steam, free games, dailies and what to finish', blocks: [
    at('steam', 0, 0, 17, 40), at('free', 18, 0, 20, 23), at('gacha', 39, 0, 16, 23), at('chat', 18, 24, 20, 16), at('checklist', 39, 24, 16, 16, {}, { title: 'Games to finish' })] },
]
