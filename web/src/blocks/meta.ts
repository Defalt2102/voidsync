/** Light facts about each block type. The heavy part (the view) loads on demand from registry.ts. */
import type { BlockType } from '../../../shared/types.ts'

export interface Meta { name: string; blurb: string; w: number; h: number; minW: number; minH: number; config: Record<string, unknown> }
export const meta: Record<BlockType, Meta> = {
  danbooru: { name: 'Danbooru', blurb: 'Tags and artists you follow', w: 528, h: 672, minW: 240, minH: 240, config: { mode: 'tags', tags: ['virtual_youtuber'], hide: [], size: 'm' } },
  pixiv: { name: 'Pixiv', blurb: 'Rankings, tags and artists', w: 456, h: 576, minW: 240, minH: 240, config: { mode: 'ranking', ranking: 'daily', tags: [], size: 'm' } },
  twitter: { name: 'X / Twitter', blurb: 'Your timeline, accounts, hashtags', w: 384, h: 576, minW: 288, minH: 240, config: { mode: 'home', watch: ['hololive_En', 'NIJISANJI_World'] } },
  streams: { name: 'Streams', blurb: 'Channels you like, live and new', w: 432, h: 480, minW: 264, minH: 216, config: { mode: 'mine', org: '', links: [] } },
  news: { name: 'News', blurb: 'Headlines and community posts', w: 408, h: 432, minW: 264, minH: 192, config: { topics: ['VTuber'], subs: ['VirtualYoutubers', 'Hololive'] } },
  video: { name: 'Video player', blurb: 'YouTube, Twitch, Niconico, files', w: 600, h: 432, minW: 288, minH: 240, config: { url: '', queue: [] } },
  chat: { name: 'Chat', blurb: 'Friends, private and group chats', w: 480, h: 528, minW: 288, minH: 264, config: {} },
  saved: { name: 'Collection', blurb: 'Every artwork you saved', w: 456, h: 480, minW: 240, minH: 216, config: { size: 'm' } },
  note: { name: 'Note', blurb: 'A scrap of paper in space', w: 288, h: 240, minW: 168, minH: 120, config: { text: '' } },
  checklist: { name: 'Checklist', blurb: 'Tick things off with friends', w: 336, h: 432, minW: 240, minH: 240, config: { list: null } },
  room: { name: 'Watchroom', blurb: 'Watch videos in step with friends', w: 648, h: 504, minW: 288, minH: 264, config: { room: null } },
  group: { name: 'Group', blurb: 'A mat to keep blocks together', w: 720, h: 528, minW: 240, minH: 144, config: {} },
  clock: { name: 'Clock', blurb: 'Your time and other cities', w: 312, h: 168, minW: 216, minH: 144, config: { zones: ['Asia/Tokyo'] } },
}
export const blockOrder: BlockType[] = ['danbooru', 'pixiv', 'twitter', 'streams', 'news', 'video', 'room', 'chat', 'saved', 'checklist', 'note', 'clock', 'group']
