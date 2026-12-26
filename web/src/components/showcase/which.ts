/** Which small moving pictures belong to which part of the release notes, by version and title. What they look like: changes.tsx. */
export type DemoId = 'steam' | 'free' | 'cals' | 'guest' | 'gacha' | 'github' | 'finance' | 'popout' | 'delivery' | 'light' | 'slim' | 'rest' | 'tiers' | 'duel' | 'slides' | 'palette' | 'watchlist' | 'birthdays' | 'season' | 'suggest' | 'note' | 'saved' | 'guess'
  | 'canvas' | 'swipe' | 'void' | 'arrange' | 'friends' | 'boards' | 'menu' | 'keys' | 'star' | 'drag' | 'arrow' | 'pin' | 'look' | 'companion'
  | 'notes' | 'wire' | 'belt' | 'connections' | 'sheet' | 'stickers' | 'guide' | 'backdrop' | 'snap' | 'lock' | 'live' | 'renew' | 'app' | 'push' | 'bell' | 'send' | 'skins' | 'crowd' | 'radio' | 'songs' | 'sound' | 'everyone' | 'sfw' | 'bot' | 'arrows'
  | 'room' | 'tag' | 'frame' | 'sort' | 'xpost' | 'gallery' | 'corners' | 'answers' | 'clip' | 'templates' | 'accent' | 'sketch' | 'activity' | 'countdown' | 'calendar' | 'poll' | 'find' | 'undo' | 'card' | 'veil' | 'clock' | 'list' | 'group' | 'crop' | 'zoom' | 'fix' | 'news' | 'trending' | 'discord' | 'pick' | 'gif' | 'react' | 'key'

/** Without a title, the part stands right under its version. */
export const which: Record<string, DemoId[]> = {
  '1.84.0/Discord': ['send', 'discord'], '1.84.0/Chat': ['slim'],
  '1.83.0/Send to VoidSync': ['send'],
  '1.82.0/User Streams': ['live'], '1.82.0/Friends': ['live'],
  '1.81.0/User Streams': ['live'], '1.81.0/Chat': ['drag'],
  '1.80.0/Chat': ['drag', 'react'], '1.80.0/Collection and gallery': ['star', 'gallery'], '1.80.0/Radio': ['radio'], '1.80.0/Gaming': ['steam', 'free', 'gacha'], '1.80.0/Everything else': ['finance', 'watchlist', 'suggest', 'notes'],
  '1.75.0/New blocks': ['delivery', 'finance', 'gacha', 'github', 'cals'], '1.75.0/Boards': ['guest', 'popout'],
  '1.69.0/Chat': ['drag', 'react'], '1.69.0/Canvas': ['wire', 'connections', 'belt', 'void', 'undo'], '1.69.0/Performance': ['slim', 'rest', 'light'], '1.69.0/Blocks and apps': ['notes', 'sheet', 'app'],
  '1.62.0/VoidSync as an app': ['app', 'push', 'bell', 'send', 'renew'], '1.62.0/Your look': ['look', 'skins', 'backdrop'], '1.62.0/Chat and friends': ['stickers', 'crowd', 'guide', 'discord'], '1.62.0/Canvas': ['snap', 'lock', 'sheet', 'live', 'canvas', 'arrange'],
  '1.57.0/Radio': ['radio', 'songs', 'sound'], '1.57.0/Watchlist': ['watchlist', 'season'], '1.57.0/Chat': ['everyone'],
  '1.54.0/New blocks': ['tiers', 'duel', 'slides', 'palette', 'birthdays', 'season', 'friends', 'bot'], '1.54.0/Collection': ['saved', 'star', 'sfw'], '1.54.0/Everything else': ['note', 'guess', 'tag', 'belt'],
  '1.45.0/Watchrooms': ['room'], '1.45.0/Canvas': ['arrow', 'arrows', 'frame'], '1.45.0/Artworks': ['sort', 'menu'], '1.45.0/Chat': ['xpost'],
  '1.41.1/Shared boards': ['boards', 'templates'], '1.41.1/Galleries': ['gallery'], '1.41.1/Your look': ['accent', 'corners'], '1.41.1/Phones': ['swipe', 'answers'], '1.41.1/Videos and pictures': ['clip'],
  '1.32.0/New blocks': ['radio', 'sketch', 'answers', 'activity', 'countdown', 'pick', 'calendar'], '1.32.0/Spotify and Discord': ['songs', 'discord'], '1.32.0/Companion': ['companion'], '1.32.0/Everything else': ['crowd'],
  '1.25.0/Watching together': ['room', 'pin'], '1.25.0/Chat': ['poll', 'find', 'veil'], '1.25.0/Friends': ['card'], '1.25.0/Boards': ['keys', 'undo'], '1.25.0/Danbooru and Pixiv': ['trending', 'key'],
  '1.14.2/Canvas': ['group'], '1.14.2/Chat': ['react'], '1.14.2/Blocks': ['list', 'live'], '1.14.2/Everything else': ['crop'],
  '1.7.0/The first release': ['void', 'arrange'], '1.7.0/Soon after': ['news', 'gif', 'zoom'],
}
export const demosOf = (version: string, title: string | null) => which[title ? `${version}/${title}` : version] ?? []
