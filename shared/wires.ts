/**
 * What arrows can do. This list is all there is to know about each: drawing an arrow, its settings, the help
 * (web/src/components/Connections.tsx) and the server all read it. The doing itself is in server/wires.ts for what goes on
 * while nobody's here, and in web/src/state/wires.ts for what happens in the browser of whoever clicks.
 */
import { boardOfBlock } from './bots.ts'
import type { Block, BlockType } from './types.ts'

export const TOPICS = { art: 'Art', chat: 'Chats and people', music: 'Music and streams', plans: 'Lists and plans' } as const
export type Topic = keyof typeof TOPICS
export interface Wire {
  /** Kept in arrows, so it never changes. */
  id: string
  from: BlockType[]; to: BlockType[]
  topic: Topic
  /** What it does, in a few words. */
  name: string
  text: string
  /** Things worth knowing, one short line each. */
  tips?: string[]
  /** Other words that find it in the help. */
  also?: string
  /** For admins, as one of the blocks is. */
  admin?: true
  /** Works without being turned on, by the arrow alone. */
  always?: true
  /** One of the blocks is a chat, and the arrow remembers which conversation, as `chat`. */
  chat?: true
}
const SITES: BlockType[] = ['danbooru', 'gelbooru', 'pixiv']

export const WIRES: Wire[] = [
  { id: 'tags', from: SITES, to: SITES, topic: 'art', name: 'Search there too', also: 'tag click both sites',
    text: 'Click a tag on an artwork, or search for one, and the other block looks for it as well.', tips: ['Pixiv’s tags are mostly Japanese. They’re translated both ways where Danbooru knows them.', 'With the direction set to “Both ways”, it goes both ways.'] },
  { id: 'artist', from: ['pick'], to: SITES, topic: 'art', name: 'More by this artist', also: 'random surprise works',
    text: 'Each new picture brings up the rest of its artist’s works in the other block.', tips: ['On a shared board only when someone presses “New picture”, as everyone sees a different one.'] },
  { id: 'show', from: ['watchlist'], to: SITES, topic: 'art', name: 'Art of a show', also: 'anime series fan art',
    text: 'Click the name of a show in the season chart, or pick “Show art of it” in its menu, and the other block fills with art of it.', tips: ['Shows that were only just announced may have no tag yet.'] },
  { id: 'collect', from: ['chat'], to: ['gallery'], topic: 'chat', name: 'Collect pictures', also: 'images save archive media', chat: true,
    text: 'Every picture and artwork sent in the chat lands in the gallery, also while you’re away.', tips: ['Starts with the next one that’s sent. A gallery holds 500.', 'GIFs, stickers and videos stay in the chat.'] },
  { id: 'live', from: ['stream'], to: ['chat'], topic: 'music', name: 'Say when I’m live', also: 'announce screen share', chat: true,
    text: 'When you start streaming, the chat gets a message from you.', tips: ['Only if someone in the chat may watch it.', 'At most every ten minutes, so starting over doesn’t repeat it.'] },
  { id: 'songs', from: ['radio'], to: ['note'], topic: 'music', name: 'Write down songs', also: 'history played log track',
    text: 'Every song that plays is added to the note, with a link to it.', tips: ['Songs skipped within a few seconds are left out, and so are stations.'] },
  { id: 'todo', from: ['suggest'], to: ['checklist'], topic: 'plans', name: 'Make to-dos', also: 'ideas accepted planned tasks',
    text: 'A suggestion of yours that gets planned becomes an entry on the checklist.', tips: ['The checklist block needs a list for that, so make or pick one there.'] },
  { id: 'post', from: ['saved'], to: ['bot'], topic: 'art', name: 'Post to Discord', also: 'channel send', admin: true, always: true,
    text: 'The bot posts pictures from the folder to your Discord channel.', tips: ['Which folder, and how often, is up to the bot block.'] },
]
export const wireOf = (id: unknown) => WIRES.find(w => w.id === id)
/** What an arrow from one kind of block to another can do. Someone's private chats have no place on a shared board. */
export const wiresFor = (from: BlockType, to: BlockType, shared = false) => WIRES.filter(w => w.from.includes(from) && w.to.includes(to) && from !== to && !(shared && [from, to].includes('chat')))
/** What this arrow does, if it's turned on and both blocks are the right ones. */
export function doing(from: Block, arrow: { to?: unknown; does?: unknown }, to: Block | undefined): Wire | undefined {
  if (!to || boardOfBlock(from) !== boardOfBlock(to)) return
  return wiresFor(from.type, to.type, !!from.board?.startsWith('desk:')).find(w => w.always || w.id === arrow.does)
}
