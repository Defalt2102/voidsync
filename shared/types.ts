export type Source = 'danbooru' | 'pixiv'
export type FollowSource = 'danbooru' | 'pixiv' | 'twitter' | 'youtube'
export type Theme = 'dark' | 'light'

export interface User { id: number; username: string; displayName: string; hue: number }
export interface Me extends User { theme: Theme }

export interface Art {
  key: string
  source: Source
  title: string
  artist: string
  /** What to follow: an artist tag on Danbooru, a user id on Pixiv. */
  artistKey: string
  tags: string[]
  thumb: string
  full: string
  w: number
  h: number
  url: string
  createdAt: string
}

export interface Tweet {
  id: string; handle: string; name: string; avatar?: string; text: string
  createdAt: string; media: string[]; url: string; likes?: number; reposts?: number
}
export interface NewsItem { id: string; title: string; url: string; source: string; createdAt: string }
export interface Stream {
  id: string; title: string; channel: string; channelId: string; avatar?: string; thumb: string
  status: 'live' | 'upcoming' | 'video'; start: string; viewers?: number
}

export interface Page<T> { items: T[]; next: number | null; demo?: boolean; notice?: string }
export interface TweetPage extends Page<Tweet> { mode: 'feed' | 'embed' }

export interface Follow { source: FollowSource; value: string; label: string }

export type BlockType =
  | 'danbooru' | 'pixiv' | 'twitter' | 'news' | 'streams' | 'video' | 'chat' | 'saved' | 'note' | 'clock'
export interface Block {
  id: string; type: BlockType; x: number; y: number; w: number; h: number; z: number
  title?: string; accent?: string; config: Record<string, any>
}

export interface Message { id: number; conversationId: number; userId: number; body: string; createdAt: number }
export interface Conversation {
  id: number; type: 'dm' | 'group'; name: string | null; ownerId: number | null
  members: User[]; last: Message | null; unread: number
}
export interface Friend extends User { online: boolean }
export interface Social { friends: Friend[]; incoming: User[]; outgoing: User[]; conversations: Conversation[] }

export interface BoardPatch { upsert: Block[]; remove: string[] }
export type FeedKind = 'danbooru' | 'pixiv' | 'twitter' | 'news' | 'streams'

/** Pushed from server to browser. */
export type ServerEvent =
  | { t: 'message'; message: Message; from: User }
  | { t: 'social' }
  | { t: 'read'; conversationId: number }
  | { t: 'presence'; userId: number; online: boolean }
  | { t: 'typing'; conversationId: number; userId: number }
  | { t: 'board'; patch: BoardPatch; origin: string }
  | { t: 'follow'; follow: Follow; on: boolean }
  | { t: 'save'; key: string; art: Art | null }
  | { t: 'me'; me: Me }
  | { t: 'feed'; feed: string; page: Page<any> }
/** Sent from browser to server. */
export type ClientEvent =
  | { t: 'typing'; conversationId: number }
  /** The complete set of feeds this tab shows, as "kind?query". */
  | { t: 'watch'; feeds: string[] }
