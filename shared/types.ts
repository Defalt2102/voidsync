import type { EmoteServer } from './emotes.ts'

export type Source = 'danbooru' | 'pixiv'
export type FollowSource = 'danbooru' | 'pixiv' | 'twitter' | 'youtube'
export type Theme = 'dark' | 'light'

export interface User {
  id: number; username: string; displayName: string; hue: number
  avatar: string | null
  /** An image address or a #colour, from a linked Discord account. */
  banner: string | null
  /** Away and do not disturb are chosen, not measured. The second silences pings. */
  mode: Mode
  status: string
}
export type Mode = 'on' | 'away' | 'dnd'
/** A profile, opened by clicking a name. */
export interface Card extends User { bio: string; since: number }
/** `discord` is the name on the linked Discord account. */
export interface Me extends User { theme: Theme; discord: string | null; /** The version whose release notes were last read. */ seen: string | null; /** Shows explicit pictures in chats right away. Otherwise they're blurred. */ explicit: boolean; admin: boolean; /** Signed in with a temporary password. */ mustChange: boolean; /** Shows others what you've read in chats, and you what they have. */ receipts: boolean; bio: string; /** Lets friends see which watchroom you're in, and join it. */ watching: boolean }
export interface AdminUser extends User { created: number; admin: boolean; locked: boolean; /** Hasn't replaced the temporary password yet. */ waiting: boolean }
export interface AdminView { users: AdminUser[]; /** What people see while VoidSync is closed. Null while it's open. */ maintenance: string | null }
/** What the server can do, and the limits the browser should know. */
export interface Features { demo: boolean; serverFeeds: boolean; holodex: boolean; discord: boolean; klipyKey: string | null; maxUpload: number; /** Geo-blocked sites can be loaded through the server. */ relay: boolean; maintenance: boolean }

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
  /** Missing on artwork saved before 1.16. */
  explicit?: boolean
}

export interface Tweet {
  id: string; handle: string; name: string; avatar?: string; text: string
  createdAt: string; media: string[]; url: string; likes?: number; reposts?: number
}
export interface NewsItem { id: string; title: string; url: string; source: string; createdAt: string
  image?: string
  /** The full text, where the feed already has it. */
  html?: string
}
export interface Stream {
  id: string; url: string; title: string; channel: string; channelId: string; avatar?: string; thumb: string
  /** `channel` is one that isn't live, or a link someone added. */
  status: 'live' | 'upcoming' | 'video' | 'channel'; start: string; viewers?: number
}

export interface Page<T> { items: T[]; next: number | null; demo?: boolean; notice?: string }
export interface TweetPage extends Page<Tweet> { mode: 'feed' | 'embed' }

/** A folder of the collection. An artwork is in one at most. */
export interface Folder { id: number; name: string }
export interface Folders { folders: Folder[]; /** Folder ids by artwork key. */ places: Record<string, number> }

export interface Follow { source: FollowSource; value: string; label: string }

export type BlockType =
  | 'danbooru' | 'pixiv' | 'twitter' | 'news' | 'streams' | 'video' | 'chat' | 'saved' | 'note' | 'clock' | 'checklist' | 'room'
  /** A mat other blocks lie on. It's stored like a block, so it syncs like one. */
  | 'group'
export interface Block {
  id: string; type: BlockType; x: number; y: number; w: number; h: number; z: number
  title?: string; accent?: string; config: Record<string, any>
  /** The group it's on. That one may be gone. */
  group?: string
  /** The board it's on. Missing on blocks from before 1.25, which are on `main`. */
  board?: string
}

export interface Gif { id: string; title: string; src: string; thumb: string; w: number; h: number }
export type Attachment =
  | { kind: 'image' | 'video'; src: string; w: number; h: number; title: string; /** The sender said so. */ explicit?: boolean }
  /** `art` is the whole post. Messages from before 1.7 don't have it. */
  | { kind: 'art'; src: string; w: number; h: number; title: string; link: string; art?: Art; explicit?: boolean }
  | ({ kind: 'gif' } & Gif)
  /** An invitation to a checklist. */
  | { kind: 'list'; list: number; code: string; title: string }
  /** An invitation to a watchroom. */
  | { kind: 'room'; room: number; code: string; title: string }
  /** An invitation to a shared folder. */
  | { kind: 'album'; album: number; code: string; title: string }
  /** `title` is the question. Who voted for what is in the message's `votes`. */
  | { kind: 'poll'; title: string; options: string[]; multi: boolean }
/** What the browser sends: an upload by its id, or a GIF or artwork as it is. */
export type Outgoing = { file: string; explicit?: boolean } | { gif: Gif } | { art: Art } | { list: number } | { room: number } | { album: number } | { poll: { title: string; options: string[]; multi: boolean } }
export interface Reaction { emoji: string; users: number[] }
/** The message a reply answers, shortened. `kind` tells what was attached. */
export interface Quote { id: number; userId: number; body: string; kind: Attachment['kind'] | null }
export interface Message { id: number; conversationId: number; userId: number; body: string; attachment: Attachment | null; createdAt: number; reply: Quote | null; reactions: Reaction[]; /** Who it pings. */ mentions: number[]; edited: boolean; pinned: boolean; /** For a poll: who chose each option. */ votes?: number[][] }
export type Muted = 'no' | 'pings' | 'all'
export interface Conversation {
  id: number; type: 'dm' | 'group'; name: string | null; ownerId: number | null
  members: User[]; last: Message | null; unread: number
  /** How many of the unread messages ping you. */
  pings: number
  /** Only yours. Others don't see it. */
  favorite: boolean
  /** Only yours too. `pings` still lets those through. */
  muted: Muted
  /** The last message you've read. */
  lastRead: number
  /** The last message others have read, for those who share it. Empty if you don't. */
  seen: Record<number, number>
}
export interface Friend extends User { online: boolean }
/** Someone else who linked Discord. */
export interface Suggested extends User { mutual: number }
/** A watchroom a friend is in. */
export interface Watching { id: number; name: string }
export interface Social { blocked: User[]; /** Names and notes only you see, by user. */ notes: Record<number, { nick: string; note: string }>; /** Friends in a watchroom who share that. */ watching: Record<number, Watching>; /** Friends and people in your groups who are here right now. */ online: number[];  suggested: Suggested[]; friends: Friend[]; incoming: User[]; outgoing: User[]; conversations: Conversation[] }

/** What people own together, and join with a code. */
export interface Joint { id: number; name: string; code: string; ownerId: number | null; members: User[] }
/** `by` is who checked it. `rev` counts changes, so an older version never replaces a newer one. */
export interface ListItem { id: string; text: string; done: boolean; by: number | null; pos: number; rev: number }
export interface Checklist extends Joint { items: ListItem[] }

/** A shared folder. What's in it loads separately. */
export interface Album extends Joint { count: number }
export interface AlbumArt { art: Art; /** Who added it. */ by: number | null }

export interface RoomVideo { id: string; url: string }
/**
 * What a watchroom plays. While `playing`, the video is at `pos` seconds plus the time since `at`, times `rate`.
 * `at` and `now` (when this was sent) are the server's clock. `by` is who changed it last.
 */
export interface RoomState { video: RoomVideo | null; playing: boolean; pos: number; rate: number; at: number; rev: number; by: number | null; now: number }
export interface Room extends Joint { queue: RoomVideo[]; state: RoomState; /** Who has it open right now. */ here: number[] }

/** One of a user's canvases. The first is always `main`. */
export interface BoardInfo { id: string; name: string }
export interface BoardPatch { upsert: Block[]; remove: string[] }
export type FeedKind = 'danbooru' | 'pixiv' | 'twitter' | 'news' | 'streams'

/** Pushed from server to browser. */
export type ServerEvent =
  | { t: 'message'; message: Message; from: User }
  /** Edited, pinned or voted on. */
  | { t: 'message-changed'; message: Message }
  | { t: 'seen'; conversationId: number; userId: number; upTo: number }
  | { t: 'muted'; conversationId: number; muted: Muted }
  | { t: 'message-gone'; conversationId: number; messageId: number }
  | { t: 'reactions'; conversationId: number; messageId: number; reactions: Reaction[] }
  | { t: 'list'; list: Checklist }
  | { t: 'list-item'; list: number; id: string; item: ListItem | null }
  | { t: 'list-gone'; id: number }
  | { t: 'room'; room: Room }
  | { t: 'room-state'; id: number; state: RoomState }
  | { t: 'room-here'; id: number; here: number[] }
  | { t: 'room-gone'; id: number }
  | { t: 'album'; album: Album }
  | { t: 'album-art'; album: number; key: string; item: AlbumArt | null; count: number }
  | { t: 'album-gone'; id: number }
  | { t: 'watching'; userId: number; room: Watching | null }
  | { t: 'social' }
  /** Something in the admin panel changed. */
  | { t: 'admin' }
  | { t: 'maintenance'; message: string | null }
  /** Signed out by an admin. */
  | { t: 'out'; why: string }
  | { t: 'read'; conversationId: number }
  | { t: 'favorite'; conversationId: number; on: boolean }
  | { t: 'presence'; userId: number; online: boolean }
  | { t: 'typing'; conversationId: number; userId: number }
  | { t: 'board'; patch: BoardPatch; origin: string }
  | { t: 'boards'; boards: BoardInfo[] }
  | { t: 'follow'; follow: Follow; on: boolean }
  | { t: 'save'; key: string; art: Art | null }
  | { t: 'emotes'; servers: EmoteServer[] }
  | { t: 'folders'; folders: Folder[] }
  | { t: 'place'; key: string; folder: number | null }
  | { t: 'gif'; id: string; gif: Gif | null }
  | { t: 'me'; me: Me }
  | { t: 'feed'; feed: string; page: Page<any> }
/** Sent from browser to server. */
export type ClientEvent =
  | { t: 'typing'; conversationId: number }
  /** The complete set of feeds this tab shows, as "kind?query". */
  | { t: 'watch'; feeds: string[] }
  /** Every watchroom open in this tab. */
  | { t: 'rooms'; ids: number[] }
