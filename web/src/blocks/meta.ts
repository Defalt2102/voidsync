/** Light facts about each block type. The heavy part (the view) loads on demand from registry.ts. */
import type { BlockType } from '../../../shared/types.ts'

export interface Meta { name: string; blurb: string; w: number; h: number; minW: number; minH: number; config: Record<string, unknown>; /** Other words that find it. */ also?: string
  /** Another way to place it, right below it in the menu. */ or?: { name: string; blurb: string; w: number; h: number; config: Record<string, unknown> } }
export const meta: Record<BlockType, Meta> = {
  danbooru: { name: 'Danbooru', blurb: 'Tags and artists you follow', w: 528, h: 672, minW: 240, minH: 240, config: { mode: 'tags', tags: ['virtual_youtuber'], hide: [], size: 'm' } },
  gelbooru: { name: 'Gelbooru', blurb: 'Tags and artists, from Gelbooru', w: 528, h: 672, minW: 240, minH: 240, config: { mode: 'tags', tags: ['virtual_youtuber'], hide: [], size: 'm' } },
  pixiv: { name: 'Pixiv', blurb: 'Rankings, tags and artists', w: 456, h: 576, minW: 240, minH: 240, config: { mode: 'ranking', ranking: 'daily', tags: [], size: 'm' } },
  pinterest: { name: 'Pinterest', blurb: 'Your boards, or anyone’s', also: 'pins moodboard inspiration ideas', w: 456, h: 576, minW: 240, minH: 240, config: { from: [], size: 'm' } },
  twitter: { name: 'X / Twitter', blurb: 'Your timeline, accounts, hashtags', w: 384, h: 576, minW: 288, minH: 240, config: { mode: 'home', watch: ['hololive_En', 'NIJISANJI_World'] } },
  streams: { name: 'Twitch and YouTube', blurb: 'Channels you like: live, new and planned', also: 'streams stream calendar kick vtuber', w: 432, h: 528, minW: 264, minH: 240, config: { mode: 'mine', org: '', links: [] } },
  chat: { name: 'Chat', blurb: 'Friends, private and group chats', w: 480, h: 528, minW: 288, minH: 264, config: {} },
  saved: { name: 'Collection', blurb: 'Artworks you starred, in folders', w: 456, h: 480, minW: 240, minH: 216, config: { size: 'm' } },
  note: { name: 'Note', blurb: 'A scrap of paper in space', w: 288, h: 240, minW: 168, minH: 120, config: { text: '' } },
  delivery: { name: 'Note Delivery', blurb: 'Press a key, write a thought, it lands here', w: 336, h: 432, minW: 264, minH: 216, config: {} },
  finance: { name: 'Finance Planner', blurb: 'Bills, spending and what’s left', w: 408, h: 648, minW: 300, minH: 336, config: {} },
  steam: { name: 'Steam', blurb: 'Who’s playing, your wishlist and sales', w: 384, h: 552, minW: 288, minH: 264, config: {} },
  free: { name: 'Free games', blurb: 'What Epic, GOG and Steam give away', w: 480, h: 552, minW: 264, minH: 264, config: {} },
  gacha: { name: 'Gacha dailies', blurb: 'What’s left today in every game', w: 384, h: 552, minW: 288, minH: 264, config: { mine: [] } },
  cal: { name: 'Calendar', blurb: 'What’s coming up, from Google, Apple and Outlook', also: 'gmail icloud iphone microsoft appointments', w: 384, h: 552, minW: 288, minH: 264, config: { cals: [] } },
  checklist: { name: 'Checklist', blurb: 'Tick things off with friends', w: 336, h: 432, minW: 240, minH: 240, config: { list: null } },
  room: { name: 'Watchroom', blurb: 'Watch videos in step with friends, and chat', also: 'video player movie film youtube twitch niconico', w: 1032, h: 648, minW: 288, minH: 264, config: { room: null },
    or: { name: 'Only you', blurb: 'A plain player: YouTube, Twitch, Niconico, files', w: 600, h: 432, config: { solo: true } } },
  radio: { name: 'Radio', blurb: 'Stations and songs, in step with friends', w: 456, h: 528, minW: 264, minH: 312, config: { room: null } },
  draw: { name: 'Drawing board', blurb: 'Draw together, live', w: 696, h: 552, minW: 312, minH: 288, config: { id: null } },
  guess: { name: 'Guess the character', blurb: 'One knows, the others guess', w: 432, h: 552, minW: 312, minH: 336, config: { id: null } },
  gallery: { name: 'Gallery', blurb: 'Your own pictures, from anywhere', w: 480, h: 480, minW: 240, minH: 240, config: { id: null, size: 'm' } },
  frame: { name: 'Frame', blurb: 'One picture or video, nothing else', w: 288, h: 240, minW: 120, minH: 96, config: { id: null } },
  countdown: { name: 'Countdown', blurb: 'Streams, birthdays, releases', w: 408, h: 240, minW: 264, minH: 192, config: { id: null } },
  focus: { name: 'Focus', blurb: 'Quiet for a while, alone or with friends', also: 'pomodoro timer concentrate study work silence do not disturb', w: 360, h: 456, minW: 288, minH: 264, config: {} },
  pick: { name: 'Random pick', blurb: 'A surprise picture, now and then', w: 408, h: 504, minW: 240, minH: 240, config: { from: 'tags', tags: ['scenery'], hide: [], timer: false, every: 5, unit: 'm' } },
  activity: { name: 'Friend activity', blurb: 'What friends saved and watched', w: 384, h: 528, minW: 264, minH: 240, config: {} },
  stream: { name: 'User Streams', blurb: 'Show your screen, or watch who’s live', w: 624, h: 432, minW: 288, minH: 240, config: {} },
  bot: { name: 'Discord Bot Connection', blurb: 'Posts your collection to a channel', w: 384, h: 528, minW: 288, minH: 240, config: {} },
  tiers: { name: 'Tier list', blurb: 'From S to F, alone or together', w: 624, h: 576, minW: 312, minH: 288, config: { id: null, size: 'm' } },
  slides: { name: 'Slideshow', blurb: 'A folder or tag, passing by calmly', w: 528, h: 408, minW: 240, minH: 192, config: { from: 'saved', tags: ['scenery'], hide: [], every: 12, motion: 'drift' } },
  character: { name: 'Character sheet', blurb: 'Your own character, with looks and story', w: 480, h: 624, minW: 288, minH: 312, config: {} },
  diffusion: { name: 'Stable Diffusion', blurb: 'Make pictures with your own models', also: 'forge a1111 image generator ai lora', w: 816, h: 720, minW: 312, minH: 432, config: {} },
  palette: { name: 'Palette', blurb: 'The colours of a picture', w: 360, h: 456, minW: 240, minH: 240, config: {} },
  watchlist: { name: 'Anime Watchlist', blurb: 'Your shows, when episodes air, every season', also: 'season chart release tracker series', w: 456, h: 600, minW: 288, minH: 288, config: { sort: 'popular', kind: 'all' } },
  birthdays: { name: 'Birthdays', blurb: 'When your friends celebrate', w: 360, h: 528, minW: 264, minH: 264, config: {} },
  suggest: { name: 'Suggestions', blurb: 'What should VoidSync get next?', w: 384, h: 504, minW: 288, minH: 336, config: {} },
  group: { name: 'Group', blurb: 'A mat to keep blocks together', w: 720, h: 528, minW: 240, minH: 144, config: {} },
}
/** The block menu, sorted by what someone is after. Every block stands in one of these, and all other lists of blocks follow this order. */
export const shelves: { name: string; types: BlockType[] }[] = [
  { name: 'Find art', types: ['danbooru', 'gelbooru', 'pixiv', 'pinterest', 'saved', 'pick', 'slides'] },
  { name: 'Make and show', types: ['gallery', 'frame', 'draw', 'character', 'palette', 'tiers', 'diffusion'] },
  { name: 'Watch and listen', types: ['streams', 'room', 'radio', 'watchlist', 'stream'] },
  { name: 'With friends', types: ['chat', 'activity', 'birthdays', 'guess'] },
  { name: 'Every day', types: ['twitter', 'note', 'delivery', 'checklist', 'cal', 'finance', 'countdown', 'focus'] },
  { name: 'Games', types: ['steam', 'free', 'gacha'] },
  { name: 'VoidSync', types: ['group', 'suggest', 'bot'] },
]
export const blockOrder = shelves.flatMap(s => s.types)
