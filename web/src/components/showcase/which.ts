/** Which small moving pictures belong to which part of the release notes, by version and title. What they look like: changes.tsx. */
export type DemoId = 'finance' | 'popout' | 'delivery' | 'light' | 'slim' | 'rest' | 'tiers' | 'duel' | 'slides' | 'palette' | 'watchlist' | 'birthdays' | 'season' | 'suggest' | 'note' | 'saved' | 'guess'
  | 'canvas' | 'swipe' | 'void' | 'arrange' | 'friends' | 'boards' | 'menu' | 'keys' | 'star' | 'drag' | 'arrow' | 'pin' | 'look' | 'companion'
  | 'notes' | 'wire' | 'belt' | 'connections' | 'sheet' | 'stickers' | 'guide' | 'backdrop' | 'snap' | 'lock' | 'live' | 'renew' | 'app' | 'push' | 'bell' | 'send' | 'skins' | 'crowd' | 'radio' | 'songs' | 'sound' | 'everyone' | 'sfw' | 'bot' | 'arrows'
  | 'room' | 'tag' | 'frame' | 'sort' | 'xpost' | 'gallery' | 'corners' | 'answers' | 'clip' | 'templates' | 'accent' | 'sketch' | 'activity' | 'countdown' | 'calendar' | 'poll' | 'find' | 'undo' | 'card' | 'veil' | 'clock' | 'list' | 'group' | 'crop' | 'zoom' | 'fix' | 'news' | 'trending' | 'discord' | 'pick' | 'gif' | 'react' | 'key'

/** Without a title, the part stands right under its version. */
export const which: Record<string, DemoId[]> = {
  '1.72.0/Finance Planner, a new block': ['finance'],
  '1.71.0/Blocks in their own window': ['popout'],
  '1.70.0/Note Delivery, a new block': ['delivery'],
  '1.69.0/Pictures in chats': ['drag'], '1.69.0/Times and reactions in chats': ['react'], '1.69.0/Canvas': ['undo'],
  '1.68.0/The void, sorted': ['void'], '1.68.0/Fixed': ['fix'],
  '1.67.0/The Windows program': ['app'],
  '1.66.0/Calmer when you’re not looking': ['rest'],
  '1.65.0/Lighter on your computer': ['slim'], '1.65.0/Light mode': ['light'],
  '1.64.0/Patch notes, a new block': ['notes'],
  '1.63.0/Arrows that do something': ['wire', 'tag'], '1.63.0/Finding and changing them': ['connections', 'belt'], '1.63.0/Fixed': ['fix'],
  '1.62.1/Character sheet, reworked': ['sheet'],
  '1.62.0/Chat': ['stickers', 'guide'], '1.62.0/Your look': ['backdrop', 'look'], '1.62.0/Canvas': ['snap', 'lock'], '1.62.0/Blocks': ['sheet', 'live'],
  '1.61.0/Updates': ['renew'],
  '1.60.0/VoidSync as an app': ['app'], '1.60.0/Notifications while it’s closed': ['push'], '1.60.0/A bell for what you missed': ['bell'], '1.60.0/Send to VoidSync': ['send'],
  '1.59.0/Themes': ['look'], '1.59.0/Blocks can be made of something': ['skins'], '1.59.0/First steps': ['canvas', 'void', 'arrange'],
  '1.58.1/Your Discord data': ['discord'], '1.58.0/Room for more people': ['crowd'], '1.58.0/Groups': ['friends'], '1.58.0/People you may know': ['discord'],
  '1.57.1': ['arrange'], '1.57.0/One watchlist': ['watchlist', 'season'], '1.56.0': ['everyone'],
  '1.55.0/A new radio': ['radio', 'songs'], '1.55.0/Listening together': ['react'], '1.55.0/Your own sound': ['sound'],
  '1.54.2': ['sound'], '1.54.1': ['sound'],
  '1.54.0/New blocks': ['tiers', 'duel', 'slides', 'palette', 'watchlist', 'birthdays', 'season', 'suggest'], '1.54.0/Notes': ['note'], '1.54.0/Collection': ['saved'], '1.54.0/Guess the character': ['guess'], '1.54.0/More': ['accent'],
  '1.53.0': ['star'], '1.52.0': ['frame'], '1.51.1': ['sort'], '1.51.0/Shared folders': ['sfw'], '1.50.0/Collection': ['sfw'], '1.50.0/Pixiv': ['tag'],
  '1.49.0/Shared-Chat, a new block for shared boards': ['friends'], '1.49.0/Danbooru and Gelbooru': ['tag'], '1.48.2/Firefox': ['fix'], '1.48.1/Watchroom': ['songs'],
  '1.48.0/Discord Bot Connection, a new block for admins': ['bot'], '1.47.0/Conveyor belts between blocks': ['belt'], '1.46.0/Arrows stay where you put them': ['arrows'],
  '1.45.0/Watchrooms, all new': ['room'], '1.45.0/Fixed': ['fix'], '1.44.0/Arrows': ['arrow', 'arrows'],
  '1.43.2/Artworks': ['tag'], '1.43.1/Frame': ['frame'], '1.43.0/Collection': ['sort'], '1.43.0/Artworks': ['menu'], '1.42.2/Frame': ['frame'], '1.42.1/Posts from X': ['xpost'], '1.42.0/New block: Frame': ['frame'],
  '1.41.3/Friend activity': ['activity'], '1.41.2/Guess the character': ['guess'], '1.41.1/Videos in chats': ['clip'], '1.41.0/Free layout for galleries': ['gallery'], '1.41.0/More for your appearance': ['corners'],
  '1.40.2/Guess the character on phones': ['answers'], '1.40.1/Release tracker': ['watchlist'], '1.40.0/Galleries': ['gallery'], '1.39.0/Gallery, a new block': ['gallery', 'drag'], '1.39.0/Chats': ['gif'],
  '1.38.0/Shared boards': ['boards'], '1.37.0/Videos': ['clip'], '1.37.0/Pictures in chats': ['drag'],
  '1.36.0/Shared boards': ['boards'], '1.36.0/Board templates': ['templates'], '1.36.0/Release tracker': ['season'], '1.36.0/On phones': ['swipe'], '1.36.0/Fixed': ['keys'],
  '1.35.0/Your profile': ['accent'], '1.32.0/Spotify in the radio': ['radio'], '1.32.0/Spotify Jams': ['react'], '1.31.0': ['discord'], '1.30.0': ['crowd'],
  '1.29.2': ['answers'], '1.29.1': ['answers'], '1.29.0/Guess the character: looks': ['answers'], '1.29.0/Guess the character: playing': ['guess'],
  '1.28.2': ['fix'], '1.28.1': ['fix'], '1.28.0': ['trending'], '1.27.1': ['companion'], '1.27.0/Firefox': ['companion'], '1.27.0/Chats': ['react'],
  '1.26.0/Together': ['radio', 'sketch', 'answers'], '1.26.0/Around your friends': ['activity', 'countdown'], '1.26.0/Pictures and streams': ['pick', 'calendar'], '1.26.0/Reminders': ['push'], '1.26.0/Fixed': ['swipe'],
  '1.25.0/Boards': ['boards', 'pin'], '1.25.0/Faster': ['keys', 'undo'], '1.24.0/Friends': ['card'], '1.24.0/Collection': ['star'], '1.24.0/Your account': ['key'], '1.24.0/Fixed': ['fix'],
  '1.23.0/Writing in chats': ['poll'], '1.23.0/Finding things': ['find'], '1.23.0/Reading': ['sound'], '1.22.1/Pings': ['sound'], '1.21.0/Posts from X in chats': ['xpost'],
  '1.20.3/Danbooru': ['tag'], '1.20.2/Danbooru': ['key'], '1.20.1/Danbooru': ['key'], '1.20.0/Pixiv': ['key'], '1.19.0/Danbooru': ['trending'], '1.18.1/Posts from X in chats': ['xpost'],
  '1.18.0/Pinned chats in fullscreen': ['pin'], '1.17.2/Pinned chats': ['pin'], '1.17.1/Pinned chats': ['pin'], '1.17.0/Pinned chats': ['pin'], '1.17.0/Posts from X in chats': ['xpost'],
  '1.16.0/Chat': ['crowd'], '1.16.0/Explicit pictures': ['veil'], '1.16.0/Clock': ['clock'], '1.15.0/Watchroom': ['room'], '1.14.2/X': ['fix'], '1.14.2/Companion': ['companion'], '1.14.1/Checklist': ['list'], '1.14.0/Checklist': ['list'],
  '1.13.0/Chat': ['menu'], '1.12.1/X': ['fix'], '1.12.1/Companion': ['companion'], '1.12.0/Chat': ['react'], '1.12.0/Fixes': ['fix'], '1.12.0/For server owners': ['discord'],
  '1.11.0/Chat': ['everyone'], '1.11.0/Collection': ['star'], '1.11.0/Danbooru and Pixiv': ['trending'], '1.11.0/Release notes': ['notes'], '1.10.0/Groups': ['group'],
  '1.9.0/Streams': ['live'], '1.9.0/Profile pictures': ['crop'], '1.9.0/Danbooru': ['fix'], '1.9.0/Companion': ['companion'], '1.8.0/Checklist': ['list'], '1.8.0/Chat': ['react'],
  '1.7.0/Sharing': ['drag'], '1.7.0/Right-click menu': ['menu'], '1.7.0/Companion': ['companion'], '1.6.0/X': ['xpost'], '1.6.0/Companion': ['companion'], '1.5.0/Feeds': ['companion'], '1.5.0/Reading': ['news'], '1.5.0/For server owners': ['key'],
  '1.4.0/Chat': ['gif'], '1.4.0/Profile': ['card'], '1.3.0/Look': ['void'], '1.2.0/Canvas': ['zoom'], '1.1.1/Fixes': ['fix'], '1.1.0/Danbooru': ['trending'],
  '1.0.0/The first release': ['void', 'arrange', 'friends'], '1.0.0/Start': ['app'], '1.0.0/Known limits': ['fix'],
}
export const demosOf = (version: string, title: string | null) => which[title ? `${version}/${title}` : version] ?? (title && /^fix/i.test(title) ? ['fix' as const] : [])
