import type { THEN } from './radio.ts'
import type { FolderRef } from './bots.ts'
import type { EmoteServer } from './emotes.ts'
import type { Look } from './look.ts'
/** Sites with artists and tags that can be searched and followed. */
export type TagSite = 'danbooru' | 'gelbooru' | 'pixiv'
export type Source = TagSite | 'pinterest'
export type FollowSource = 'danbooru' | 'gelbooru' | 'pixiv' | 'twitter' | 'youtube'
export type Theme = 'dark' | 'light'

export interface User {
  id: number; username: string; displayName: string; hue: number
  avatar: string | null
  /** An image address or a #colour, from a linked Discord account. */
  banner: string | null
  /** Away and do not disturb are chosen, not measured. The second silences pings. */
  mode: Mode
  status: string
  /** Until when they're focusing, if they are. Nothing notifies them meanwhile. Those with the same `group` do it together. */
  focus?: Focus | null
  /** What they wear on their profile, see flair.ts. */
  flair: string
}
/** Everyone else in your focus session, and friends you asked who aren't in it. */
export interface Crew { here: User[]; asked: User[] }
export interface Focus { until: number; text: string; group: number }
export type Mode = 'on' | 'away' | 'dnd'
/** The canvas with its blocks, or Application mode: a sidebar with chats and blocks, and one of them open. */
export type Layout = 'canvas' | 'app'
/** A profile, opened by clicking a name. */
export interface Card extends User { bio: string; pronouns: string; since: number; birthday: string | null }
/** What someone puts on their profile. `watching` and `listening` fill themselves. */
export type ProfileWidget = { id: string } & (
  | { kind: 'art'; title: string; arts: SiteArt[] }
  | { kind: 'watching' } | { kind: 'listening' }
  | { kind: 'game'; name: string; text: string; /** Its picture on Steam. */ image: string | null }
  | { kind: 'text'; title: string; text: string })
export interface Profile extends Card { widgets: ProfileWidget[]; /** Shows they're watching right now, newest first. */ shows: { title: string; cover: string; episode: number; total: number | null }[]; heard: { title: string; url: string; at: number } | null; activity: Activity[] }
/** Friends someone sorted together. Only they know. */
export interface Circle { id: number; name: string; people: number[] }
/** `discord` is the name on the linked Discord account. */
/** The usual accent colour, as a hue. */
export const ACCENT = 300
export interface Me extends User { /** When the status goes away by itself. */ statusUntil: number | null; theme: Theme; /** The hue of the accent colour, from 0 to 359. */ accent: number; look: Look; discord: string | null; /** The version whose release notes were last read. */ seen: string | null; /** Was told once what linking Discord is good for. */ offered: boolean; /** Shows explicit pictures in chats right away. Otherwise they're blurred. */ explicit: boolean; admin: boolean; /** Signed in with a temporary password. */ mustChange: boolean; bio: string; /** Lets friends see which watchroom you're in, and join it. */ watching: boolean; /** What friends see in their activity block. Empty unless chosen. */ shares: Share[]; /** Month and day, such as `04-21`. The year is nobody's business. */ birthday: string | null; /** Friends see how far you are in shows you both have on your watchlists. */ progress: boolean; view: Layout; pronouns: string; widgets: ProfileWidget[]; /** The circles that see their activity. `null` means all friends. */ sharesTo: number[] | null; /** An uploaded banner, instead of the one from Discord. */ cover: boolean }
/** Artworks saved, videos watched, checklist entries ticked off. */
export type Share = 'saved' | 'watched' | 'finished' | 'anime'
/** Something a friend did. `art` for saved, `url` for watched, `title` and `place` (the checklist) for finished. */
export interface Activity { id: number; user: User; kind: Share; at: number; art?: Art; url?: string; title?: string; place?: string; /** Of an anime: how far they got. */ cover?: string; episode?: number; total?: number | null; state?: WatchState }
export interface AdminUser extends User { created: number; admin: boolean; locked: boolean; /** Hasn't replaced the temporary password yet. */ waiting: boolean }
/** What was built: `dist/release.json`, from scripts/stamp.ts. `news` has what the latest releases were about, newest first. */
export interface ReleaseInfo { version: string; build: string; /** The newest companion. */ companion?: string; news: { version: string; topics: string[] }[] }
/** Who still has a page open from before the last update. `mute`: from before 1.61, which can't show the popup. `asked`: when an admin last asked, or 0. */
export interface Pages extends Pick<ReleaseInfo, 'version' | 'news'> { people: number; old: number; mute: number; asked: number }
/** The newest Windows program. `proof` is GitHub's word that it built it. */
export interface Program { version: string; sha256: string; size: number; proof: string }
export interface DesktopView { /** There's a token for GitHub. */ on: boolean; version: string | null; /** Why it couldn't look for a new one. */ trouble: string | null }
/** `day`: only the day of its end is known. `from` lies ahead for what's coming up. */
export interface FreeGame { id: string; title: string; store: string; image: string | null; worth: string | null; from: number; until: number | null; url: string; day?: true }
export interface SteamMe { id: string; name: string; avatar: string; /** Whether the profile is public. */ open: boolean }
export interface SteamFriend { id: string; name: string; avatar: string; state: 'in-game' | 'online' | 'offline'; game: string | null }
export interface Deal { id: number; name: string; image: string | null; off: number; price: string | null; was: string | null; until: number | null; /** When it comes out, if it hasn't. */ soon: string | null; adult: boolean }
/** Whether suggestions become issues, see server/issues.ts. */
export interface IssuesView { on: boolean; slug: string | null; repo: string; trouble: string | null }
export interface AdminView { issues: IssuesView; /** Where VoidMonitor asks how things are, see server/monitor.ts. Null while it's off. */ monitor: string | null; desktop: DesktopView; users: AdminUser[]; /** What people see while VoidSync is closed. Null while it's open. */ maintenance: string | null; /** The client ID of the owner's Spotify app. */ spotify: string | null; /** Whether a YouTube key was entered. */ youtube: boolean; /** Whether the owner's Discord app may read friends lists. Null without one. */ discordFriends: boolean | null }
/** What the server can do, and the limits the browser should know. */
export interface Features { demo: boolean; serverFeeds: boolean; holodex: boolean; discord: boolean; klipyKey: string | null; maxUpload: number; /** Geo-blocked sites can be loaded through the server. */ relay: boolean; /** Radio stations can be, too. */ stations: boolean; maintenance: boolean; /** The client ID accounts link Spotify with. */ spotify: string | null; /** Songs can be searched through the server. */ songs: boolean; /** Lists can be imported from MyAnimeList. */ mal: boolean; /** Linking Discord also asks for the friends list. */ discordFriends: boolean; /** The app people add to their Discord account for “Send to VoidSync” there. */ discordApp: string | null }

export interface Art {
  key: string
  /** `own` is a picture from a gallery that's no artwork from a site, see lib/star.ts. Only its owner ever gets to see it in a collection. */
  source: Source | 'own'
  title: string
  artist: string
  /** What to follow: an artist tag on Danbooru and Gelbooru, a user id on Pixiv. */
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
  /** Danbooru's: what it writes into the names of files, such as `some_one_original_drawn_by_someone`. */
  slug?: string
  /** Set if it's a video. `thumb` and `full` are then a still of it. */
  video?: string
}

/** One from a site, so not someone's own picture. */
export type SiteArt = Art & { source: Source }

export interface Tweet {
  id: string; handle: string; name: string; avatar?: string; text: string
  createdAt: string; media: string[]; url: string; likes?: number; reposts?: number
}
export interface Stream {
  id: string; url: string; title: string; channel: string; channelId: string; avatar?: string; thumb: string
  /** `channel` is one that isn't live, or a link someone added. */
  status: 'live' | 'upcoming' | 'video' | 'channel'; start: string; viewers?: number
}

export interface Page<T> { items: T[]; next: number | null; demo?: boolean; notice?: string }
export interface TweetPage extends Page<Tweet> { mode: 'feed' | 'embed' }

/** A folder of the collection. An artwork is in one at most. */
export interface Folder { id: number; name: string; /** Takes only artworks known not to be questionable, explicit or R-18. */ sfw?: true; /** What it fills itself with: anything by one of these artists or with one of these tags. */ auto?: FolderRule[] }
export interface FolderRule { kind: 'artist' | 'tag'; value: string }
export interface Folders { folders: Folder[]; /** Folder ids by artwork key. */ places: Record<string, number> }

export interface Follow { source: FollowSource; value: string; label: string }

export type BlockType =
  | 'danbooru' | 'gelbooru' | 'pixiv' | 'pinterest' | 'twitter' | 'streams' | 'chat' | 'saved' | 'note' | 'checklist' | 'room'
  | 'activity' | 'draw' | 'radio' | 'countdown' | 'pick' | 'guess' | 'gallery' | 'frame'
  | 'character' | 'tiers' | 'slides' | 'palette' | 'watchlist' | 'birthdays' | 'suggest' | 'delivery' | 'finance' | 'gacha' | 'focus' | 'steam' | 'free' | 'cal'
  /** Only for admins, and never on a shared board. */
  | 'bot' | 'diffusion'
  /** Only admins can place it and go live. On a shared board, everyone there can watch. */
  | 'stream'
  /** A mat other blocks lie on. It's stored like a block, so it syncs like one. */
  | 'group'
export interface Block {
  id: string; type: BlockType; x: number; y: number; w: number; h: number; z: number
  title?: string; accent?: string; config: Record<string, any>
  /** The group it's on. That one may be gone. */
  group?: string
  /** The board it's on. Missing on blocks from before 1.25, which are on `main`. `desk:5` is a shared one. */
  board?: string
}

export interface Gif { id: string; title: string; src: string; thumb: string; w: number; h: number }
export type Attachment =
  | { kind: 'image' | 'video'; /** On this server, or an address elsewhere for a picture whose website doesn't hand out copies. */ src: string; /** A small copy, where that helps. */ thumb?: string; w: number; h: number; title: string; /** The sender said so. */ explicit?: boolean }
  /** `art` is the whole post. Messages from before 1.7 don't have it. */
  | { kind: 'art'; src: string; w: number; h: number; title: string; link: string; art?: Art; explicit?: boolean }
  | ({ kind: 'gif' } & Gif)
  /** Several in one message. */
  | { kind: 'stack'; items: Piece[] }
  /** An invitation to a checklist. */
  | { kind: 'list'; list: number; code: string; title: string }
  /** An invitation to a watchroom, or to a radio. */
  | { kind: 'room'; room: number; code: string; title: string; radio?: boolean }
  | { kind: 'drawing'; drawing: number; code: string; title: string }
  | { kind: 'countdown'; countdown: number; code: string; title: string }
  | { kind: 'game'; game: number; code: string; title: string }
  | { kind: 'tier'; tier: number; code: string; title: string }
  /** An invitation to a shared board. */
  | { kind: 'desk'; desk: number; code: string; title: string }
  /** Only from 1.39.0. */
  | { kind: 'gallery'; gallery: number; code: string; title: string }
  /** An invitation to a shared folder. */
  | { kind: 'album'; album: number; code: string; title: string }
  /** `title` is the question. Who voted for what is in the message's `votes`. */
  | { kind: 'poll'; title: string; options: string[]; multi: boolean }
  /** An invitation to focus along with `by`, until `until`. `group` is that of Focus. `title` is their text, if they wrote one. */
  | { kind: 'focus'; by: number; group: number; until: number; title: string }
  | { kind: 'sticker'; src: string; w: number; h: number; title: string }
  /** An invitation to follow someone around a shared board. `code` lets those join who aren't on it. */
  | { kind: 'tour'; desk: number; code: string; title: string }
/** What the browser sends: an upload by its id, or a GIF or artwork as it is. */
/** What can stand beside others in one message. */
export type Piece = Extract<Attachment, { kind: 'image' | 'video' | 'art' }>
/** How many of them. */
export const MAX_STACK = 10
export type Outgoing = { stack: Outgoing[] } | { file: string; explicit?: boolean } | { away: { src: string; w: number; h: number; title: string }; explicit?: boolean } | { gif: Gif } | { art: Art } | { list: number } | { room: number } | { album: number } | { drawing: number } | { countdown: number } | { game: number } | { tier: number } | { desk: number } | { poll: { title: string; options: string[]; multi: boolean } } | { sticker: string } | { tour: number }
export interface Reaction { emoji: string; users: number[] }
/** The message a reply answers, shortened. `kind` tells what was attached. */
export interface Quote { id: number; userId: number; body: string; kind: Attachment['kind'] | null; outside?: Outsider }
/** Who wrote a message on Discord, in a channel that's linked with a chat. `userId` is theirs if they have an account here and are in the chat. */
export interface Outsider { name: string; avatar: string | null }
/** What stands above a message written on Discord. */
export const onDiscord = (o: Outsider) => `Discord - ${o.name}`
/** The Discord channel a chat is linked with. `trouble` says why nothing gets through. */
export interface Linked { channel: string; server: string; trouble?: string }
/** For admins: what the Discord bot can see and do. `links` are the chats that are linked. */
export interface DiscordView {
  on: boolean; connected: boolean; invite: string | null
  /** Others can add it to their account. Null while that's unknown. */
  open: boolean | null
  servers: { id: string; name: string; channels: { id: string; name: string; taken: boolean }[] }[]
  links: { chat: number; name: string; people: number; channel: string; server: string; trouble?: string }[]
}
export interface Message { id: number; conversationId: number; userId: number; body: string; attachment: Attachment | null; createdAt: number; reply: Quote | null; reactions: Reaction[]; /** Who it pings. */ mentions: number[]; /** Its @everyone counts, as the group's owner wrote it. */ everyone?: true; edited: boolean; pinned: boolean; /** For a poll: who chose each option. */ votes?: number[][]; outside?: Outsider }
export type Muted = 'no' | 'pings' | 'all'
export interface Conversation {
  id: number; type: 'dm' | 'group'; name: string | null; ownerId: number | null
  /** Groups: chosen by the owner. */
  picture?: string | null
  /** Groups: lets others join. Members only get it if they may add people. */
  code?: string | null
  /** Groups: only the owner adds people. */
  closed?: boolean
  members: User[]; last: Message | null; unread: number
  /** How many of the unread messages ping you. */
  pings: number
  /** Everything in here also shows in a Discord channel, and the other way round. */
  discord?: Linked
  /** Only yours. Others don't see it. */
  favorite: boolean
  /** Only yours too. `pings` still lets those through. */
  muted: Muted
  /** The last message you've read. */
  lastRead: number
}
export interface Friend extends User { online: boolean }
/** Someone else who linked Discord. */
/** A friend on Discord who isn't one here yet. */
export interface Suggested extends User { mutual: number }
/** A watchroom a friend is in. */
export interface Watching { id: number; name: string; radio?: boolean }
export interface GuestLink { board: string; token: string; until: number; by: number; watching: number }
export interface GuestPic { src: string; thumb?: string; w: number; h: number; title: string; video?: true }
/** A block as a guest gets it. `shows` is null for what isn't for guests. */
export interface GuestBlock extends Pick<Block, 'id' | 'type' | 'x' | 'y' | 'w' | 'h' | 'z' | 'title' | 'accent'> { shows: { pics?: GuestPic[]; [part: string]: unknown } | null }
export interface GuestView { name: string; by: string; until: number; blocks: GuestBlock[] }
/** What money goes to in the Finance Planner. */
export const MONEY_GROUPS = ['home', 'food', 'transport', 'subs', 'fun', 'health', 'shopping', 'other'] as const
export type MoneyGroup = (typeof MONEY_GROUPS)[number]
export type Every = 'week' | 'month' | 'quarter' | 'year'
/** Amounts are in cents. `day` is one day it's due, like 2026-03-09, `since` the month it was written down in. */
interface Regular { name: string; amount: number; every: Every; day: string; since: string; paused?: boolean }
export type MoneyItem = { id: string } & (
  | ({ kind: 'bill'; group: MoneyGroup; remind: boolean } & Regular) | ({ kind: 'income' } & Regular)
  | { kind: 'spent'; name: string; amount: number; day: string; group: MoneyGroup } | { kind: 'budget'; group: MoneyGroup; amount: number }
  | { kind: 'goal'; name: string; amount: number; saved: number; day: string | null } | { kind: 'setup'; currency: string })
/** A note written down in passing, waiting in Note Delivery. */
export interface Capture { id: number; text: string; at: number }
export interface Social { blocked: User[]; /** Names and notes only you see, by user. */ notes: Record<number, { nick: string; note: string }>; /** Friends in a watchroom who share that. */ watching: Record<number, Watching>; /** Friends and people in your groups who are here right now. */ online: number[]; suggested: Suggested[]; /** Linked to Discord before friends lists could be read, so linking again would find friends. */ askDiscord: boolean; friends: Friend[]; incoming: User[]; outgoing: User[]; conversations: Conversation[]; /** Those of shared boards. They’re kept apart so they never show up among your chats. */ }

/** What people own together, and join with a code. */
export interface Joint { id: number; name: string; code: string; ownerId: number | null; members: User[] }
/** `by` is who checked it. `rev` counts changes, so an older version never replaces a newer one. */
export interface ListItem { id: string; text: string; done: boolean; by: number | null; pos: number; rev: number }
export interface Checklist extends Joint { items: ListItem[] }

/** A shared folder. What's in it loads separately. */
export interface Album extends Joint { count: number; /** As with own folders. Its owner decides. */ sfw?: true }
export interface AlbumArt { art: Art; /** Who added it. */ by: number | null }

/** Everything but `id` and `url` is only used on radios. `title` is what its player calls it. */
export interface RoomVideo {
  id: string; url: string; title?: string
  /** Who added it. */ by?: number
  /** Internet radio: runs without an end, and isn't on the playlist. `entry`: its id in the public directory. */ station?: boolean; cover?: string; entry?: string
  /** Only its name is known. Whoever can looks for it (`s`: how long it should be), see web/src/lib/songs.ts. */ find?: { q: string; s?: number }
  /** Nobody could play it, so it's passed over. `tries` counts the other versions that were looked for. */ broken?: boolean; tries?: number
  likes?: number[]; plays?: number
}
/** Found on YouTube. `s` is its length in seconds, 0 for something live. */
export interface Song { id: string; title: string; by: string; s: number }
export interface RadioRules { /** Whether one person can skip a song, or most of those listening have to agree. */ skip: 'anyone' | 'vote'; then: (typeof THEN)[number] }
/** Someone shares the sound of a browser tab. `peer` is the tab it comes from. */
export interface Cast { by: number; peer: string }
/**
 * What a watchroom plays. While `playing`, the video is at `pos` seconds plus the time since `at`, times `rate`.
 * `at` and `now` (when this was sent) are the server's clock. `by` is who changed it last.
 */
export interface RoomState { video: RoomVideo | null; playing: boolean; pos: number; rate: number; at: number; rev: number; by: number | null; now: number; /** The radio picks by itself, see `then`. */ auto?: boolean }
/** A radio keeps its whole playlist in `queue`, what's playing included. A watchroom only what's next. */
export interface Room extends Joint { radio: boolean; queue: RoomVideo[]; state: RoomState; /** Who has it open right now. */ here: number[]; /** A Spotify Jam shared in a radio, instead of its playlist. */ jam: Jam | null
  /** The shared board it belongs to. Its people are those on the board. */ desk?: number
  rules: RadioRules; /** Stations that were on, the last one first. */ stations: RoomVideo[]; /** Who wants to skip the song. */ votes: number[]; cast: Cast | null }
/** Something written in a watchroom. It stays for a day. */
export interface RoomNote { id: number; userId: number; body: string; attachment: Attachment | null; createdAt: number; reply?: Quote | null }
/** Runs in the Spotify app. `now` is what its host is playing, if they linked Spotify, as of `at` on the server's clock. */
export interface Jam { url: string; by: number; now: (JamSong & { at: number }) | null }
export interface JamSong { title: string; artist: string; cover: string | null; url: string; /** In seconds. */ pos: number; duration: number; playing: boolean }

/** Strokes load separately. */
export type Drawing = Joint
/** On a sheet of 1600 by 1000. `points` is x, y and pressure in percent, over and over. */
export interface Stroke { id: string; by: number | null; color: string; size: number; erase: boolean; points: number[] }

/** Where a picture is in a gallery's free layout: its middle, how wide it is, how it's turned in degrees, and what's on top. */
export interface Place { x: number; y: number; w: number; r: number; z: number }
/** `src` is an upload, or an address on another website that doesn't hand out copies. `link` is where it's from, `art` the artwork it was. */
export interface Pic { id: string; src: string; /** Smaller, for the wall. */ thumb?: string; w: number; h: number; title: string; by: number | null; pos: number; link?: string; explicit?: boolean; art?: Art; /** A film. Only frames have those. */ video?: boolean; /** Missing until it was placed. */ at?: Place }
/** What a picture is made with, see server/forge.ts. Empty names leave the choice to Forge. */
export interface ForgeSet {
  prompt: string; negative: string; styles: string[]; model: string; /** VAE and text encoders. Null keeps those chosen in Forge. */ modules: string[] | null
  sampler: string; scheduler: string; steps: number; cfg: number; w: number; h: number; count: number; /** -1 is a new one each time. */ seed: number
  hires: boolean; upscaler: string; scale: number; hiresSteps: number; denoise: number; explicit: boolean
  /** Of Forge's own presets, the one these came from. */ preset: string
  /** What newer models go by next to the CFG scale: Shift, or Distilled CFG for Flux. Null leaves it to Forge. */ guide: number | null
  /** For the second pass. Null is as for the first. */ hiresCfg: number | null; hiresGuide: number | null
}
/** One of the presets saved in Forge. A size, steps or CFG of 0 leaves what's there. */
export interface ForgeShape { sampler: string; scheduler: string; steps: number; cfg: number; w: number; h: number; guide: number | null; count: number }
export interface ForgePreset { name: string; arch: string; /** Empty if none was picked for it yet. */ model: string; modules: string[]; make: ForgeShape; hires: ForgeShape; /** What `guide` is called. */ label: string | null }
/** A picture that Image Edit works on. `outside`: it wasn't made here. */
export interface ForgeSource { id: string; w: number; h: number; outside: boolean; explicit?: boolean }
/** What the Image Edit tab is set to, see server/forge/edit.ts. Empty, 0 and null leave it to the profile. */
export interface ForgeEdit {
  source: ForgeSource | null; second: ForgeSource | null; third: ForgeSource | null; /** What's painted over, as big as the source. */ mask: ForgeSource | null
  prompt: string; describe: string; negative: string; model: string; encoder: string; vae: string; profile: string; steps: number; cfg: number; sampler: string; scheduler: string; cache: boolean | null
  resolution: number; count: number; /** Too long for a number. */ seed: string; mode: string; feather: number; keep: boolean; autoShift: boolean; shift: number; rope: boolean
  canvas: boolean; left: number; right: number; top: number; bottom: number; seam: number; size: 'off' | 'to' | 'by'; outW: number; outH: number; outBy: number
}
export interface ForgeProfile { name: string; steps: number; sampler: string; scheduler: string; cache: boolean }
export interface ForgeEditor { name: string; kind: 'qwen' | 'fibo' | 'dev'; profiles: ForgeProfile[]; encoders: string[]; vaes: string[]; /** The ones it takes by itself. */ encoder: string; vae: string; /** Files whose names it doesn't know. */ others: string[] }
/** A tag or chant that fits what's being typed. `text` is what gets written. */
export interface ForgeWord { kind: 'tag' | 'chant'; text: string; name: string; detail: string; /** Danbooru's number for artist, character and so on. */ group: number; count: number }
export interface ForgePic { id: string; w: number; h: number; seed: number | string; by: number; at: number; title: string; explicit: boolean; /** Came out of Image Edit. */ edited?: boolean; /** Goes back to a picture that wasn't made here. */ outside?: boolean }
/** `ahead`: how many are before it. `part` is null until the first step, `shot` counts the previews. */
export interface ForgeJob { id: string; by: number; ahead: number; part: number | null; left: number | null; shot: number; w: number; h: number; explicit: boolean; stopping?: boolean }
export interface Forge { set: ForgeSet; edit: ForgeEdit; /** Everyone on the shared board may make pictures, not only admins. */ open: boolean; pics: ForgePic[]; jobs: ForgeJob[]; /** What went wrong last. */ error: string | null }
/** What Forge has to offer. `cover`: there may be a picture of it. */
export interface ForgeStock { models: string[]; model: string; modules: string[]; samplers: string[]; schedulers: { name: string; label: string }[]; upscalers: string[]; styles: { name: string; prompt: string; negative: string }[]; loras: string[]; embeddings: string[]
  presets: ForgePreset[]; /** The one that's picked in Forge. */ preset: string; /** With the tag completion's files. */ tags: boolean; chants: boolean
  /** Models that Image Edit takes. A sentence if it can't be used. */ edit: ForgeEditor[] | string }
/** Belongs to one block, on someone's own board or on the shared one `desk`. */
export interface Gallery extends Joint { block: string | null; desk: number | null; pics: Pic[] }

/** `at` is null until someone picks a time. */
export interface Countdown extends Joint { at: number | null; yearly: boolean }

export interface Character { id: number; name: string; first: string; native: string; others: string[]; image: string; url: string; series: string; /** The series' name in Japanese, if it goes by another. */ alt?: string; kind: string; gender: string; /** What they look like. Null if nobody knows, missing until it's looked up. */ traits?: Traits | null; /** How many people on AniList like them. */ fans: number }
export interface Guess { id: string; by: number; text: string; answer: 'yes' | 'no' | 'partly' | 'right' | null; /** Answered by VoidSync, not the host. */ auto?: boolean; /** What they asked about the looks, and what came back. */ trait?: Trait; reply?: string; /** Not a guess: the host gave this hint. */ hint?: boolean; /** Not a guess: they'd like a hint. Only the host gives it. */ ask?: HintKind; done?: 'given' | 'declined' }
export type HintKind = 'any' | 'series' | 'gender' | 'letters' | 'picture' | 'looks'
export type Trait = 'hair' | 'eyes' | 'length' | 'style' | 'features' | 'clothes'
/** Looks, in the words of shared/looks.ts. `unsure` is what only some pictures show. */
export type Traits = Partial<Record<Trait, string[]>> & { unsure: string[] }
export interface Hints { /** What they look like, already told. */ traits?: Partial<Record<Trait, string>>; /** In the host's own words. */ own?: string[]; series?: string; gender?: string; letters?: string; picture?: { src: string; step: number } }
/** `secret` is only there for the host, until it's `open`. */
export interface Game extends Joint { round: number; host: number | null; on: boolean; open: boolean; secret: Character | null; winner: number | null; /** Whose turn it is to host. */ next: number | null; /** Looks one can ask about. */ asks: Trait[]; hints: Hints; guesses: Guess[]; wins: Record<number, number>; /** Characters this game has had. Only for the host. */ used: number[]
  /** One after the other, instead of everyone at any time. */ turns: boolean; /** Whose turn it is. In teams, it's a whole `side`. */ turn: number | null; side: 0 | 1 | null; /** Since when, on the server's clock. */ turnAt: number
  /** Who's on which team. Null while everyone plays for themselves. */ teams: [number[], number[]] | null; points: [number, number] }

/** On a tier list: an artwork, or a character or show from AniList. `row` is null while it isn't sorted. */
export interface TierItem { id: string; title: string; sub?: string; src: string; link: string; art?: Art; explicit?: boolean; by: number | null; row: string | null; pos: number }
export interface TierRow { id: string; name: string; hue: number }
export interface TierList extends Joint { rows: TierRow[]; items: TierItem[] }

export type WatchState = 'watching' | 'planned' | 'finished'
/** A show on someone's watchlist. `episode` is the last one they've seen. */
export interface Watched { id: number; title: string; cover: string; total: number | null; state: WatchState; episode: number; at: number }
/** An entry of someone's list on MyAnimeList, by its number there. */
export interface MalShow { id: number; title: string; status: string; episode: number; at: number }
/** How far a friend is. Nothing else about it, so nothing is given away. */
export interface FriendWatched { user: number; show: number; episode: number; state: WatchState }
/** `own` is one someone entered for themselves, by its number. Nobody else sees it, and its `user` is made up, with an `id` below zero. */
export interface Birthday { user: User; day: string; own?: number }

export type SuggestionState = 'new' | 'planned' | 'done' | 'declined'
export interface Suggestion { id: string; at: number; by: number; name: string; kind: 'idea' | 'change' | 'bug'; /** The block it's about, if any. */ about: string; text: string; state: SuggestionState; version: string; /** Meant for GitHub, see server/issues.ts. */ wanted?: true; /** Its issue's number there, and how that was left. */ issue?: number; issueState?: string }

/** One of a user's canvases. The first is always `main`. */
export interface BoardInfo { id: string; name: string }
/** A board several people arrange together. Its blocks come on their own. */
export interface Desk extends Joint { blocks: number; /** It belongs to this group chat, which decides who's on it. */ chat?: number }
/** `by` is who made it, when it was found with a code. */
export interface Template { id: number; name: string; code: string; blocks: Block[]; by?: string }
/** What someone carries across a shared board right now. */
export interface Held { id: string; x: number; y: number; w: number; h: number; /** Over the void. */ over?: boolean }
export interface BoardPatch { upsert: Block[]; remove: string[] }
export type FeedKind = 'danbooru' | 'gelbooru' | 'pixiv' | 'pinterest' | 'twitter' | 'streams'

/** Pushed from server to browser. */
/** What a Discord Bot Connection block does. Its token never leaves the server. `every` is in minutes. */
export interface Bot {
  block: string; /** The bot's name, once its token was checked. */ bot: string | null; /** Has a token of its own, instead of using the one emotes come from. */ ownToken: boolean
  channel: string | null; channelName: string | null; server: string | null; invite: string | null
  every: number; order: 'random' | 'oldest'; /** Starts over once everything was posted. */ again: boolean
  running: boolean; busy: boolean; last: number | null; /** Null while there's nothing to post. */ next: number | null; error: string | null; post: { art: Art; at: number } | null
  /** Connected collections. `name` is null for a folder that's gone. */
  links: { from: string; arrow: string; folder: FolderRef | null; name: string | null; count: number }[]
  total: number; left: number
}

/** Made by someone, out of what can also be chosen one by one. `code` only comes with one's own, `by` with others'. */
export interface OwnTheme { id: number; name: string; open: boolean; theme: Theme; accent: number; look: Look; code?: string; by?: User }
/** A sticker's id is also that of its file. */
export interface Sticker { id: string; name: string; w: number; h: number }
export interface StickerPack { id: number; name: string; by: User; stickers: Sticker[] }
/** What the guide of a tour sees, in canvas coordinates, and which group or block is in focus. */
export interface View { x: number; y: number; w: number; h: number; focus: string | null }
export interface Tour { desk: number; by: number; followers: number[]; view: View | null }
/** Who may see someone's stream. */
export type Audience = { kind: 'everyone' } | { kind: 'friends' } | { kind: 'people'; people: number[] } | { kind: 'board'; desk: number }
/** Someone streaming their screen. `peer` stands for the browser it comes from, `desk` for the shared board it's for, if any. */
export interface Live { peer: string; desk?: number; user: User; title: string; height: number; fps: number; sound: boolean; mic: boolean; /** Their webcam: in a corner of the picture, or the picture itself. */ cam?: 'small' | 'large'; since: number; viewers: number; /** Who's watching. Only for the streamer, those who watch too, and on shared boards. */ who?: User[]; /** A small picture of what's on, now and then. */ preview: string | null }

export type NoticeKind = 'live' | 'ping' | 'request' | 'friend' | 'group' | 'invite' | 'focus' | 'remind'
/** A line under the bell. What it says: shared/notices.ts. */
export interface Notice { key: string; kind: NoticeKind; user?: User; what: string; text: string; /** Where a click leads: web/src/lib/go.ts. */ go: string; count: number; at: number; seen: boolean }

/** A browser whose companion may send things to chats, see server/couriers.ts. `here` is the one that asks. */
export interface Courier { id: number; name: string; used: number; on: boolean; here: boolean }
export type ServerEvent =
  | { t: 'circles'; circles: Circle[] }
  /** A Stable Diffusion block: only what changed about it. `desk` is null on one's own boards. */
  | { t: 'forge'; desk: number | null; block: string; now: Partial<Forge> }
  /** One was connected or disconnected. */
  | { t: 'couriers' }
  | { t: 'birthdays' }
  /** Your focus time ran out. `missed`: what's new under the bell since it began. */
  /** Who focuses together with you, or whom you asked, changed. */
  | { t: 'focus-crew'; crew: Crew }
  | { t: 'focus-over'; missed: number }
  | { t: 'themes' }
  | { t: 'sticker-pack'; pack: StickerPack }
  | { t: 'sticker-pack-gone'; id: number }
  | { t: 'tour'; desk: number; tour: Tour | null }
  | { t: 'tour-view'; desk: number; view: View }
  /** Someone you may watch is live, or something about it changed. */
  | { t: 'stream-on'; live: Live }
  | { t: 'stream-off'; peer: string }
  /** The streamer isn't on that board, or not anymore. */
  | { t: 'stream-refused'; peer: string; elsewhere?: true }
  | { t: 'stream-signal'; by: number; peer: string; from: string; data: unknown }
  /** `say`: a reminder they asked for, and they're here to see it. */
  | { t: 'notice'; notice: Notice; say?: boolean }
  /** Without a key, all of them. */
  | { t: 'notices-seen'; key?: string }
  | { t: 'notice-gone'; key: string | null }
  /** Only to the admin whose they are. */
  | { t: 'bots'; bots: Bot[] }
  | { t: 'message'; message: Message; from: User }
  /** Edited, pinned or voted on. */
  | { t: 'message-changed'; message: Message }
  | { t: 'muted'; conversationId: number; muted: Muted }
  | { t: 'message-gone'; conversationId: number; messageId: number }
  | { t: 'reactions'; conversationId: number; messageId: number; reactions: Reaction[] }
  | { t: 'list'; list: Checklist }
  | { t: 'list-item'; list: number; id: string; item: ListItem | null }
  | { t: 'list-gone'; id: number }
  /** Who has something shared in view, such as `games:5`. */
  | { t: 'seeing'; what: string; users: number[] }
  | { t: 'room'; room: Room }
  | { t: 'room-state'; id: number; state: RoomState }
  | { t: 'room-here'; id: number; here: number[] }
  | { t: 'room-gone'; id: number }
  | { t: 'room-note'; room: number; note: RoomNote; from: User }
  | { t: 'room-note-gone'; room: number; id: number }
  | { t: 'room-cheer'; id: number; emoji: string; by: number }
  /** Two browsers getting to know each other, to pass on sound. */
  | { t: 'signal'; room: number; by: number; peer: string; from: string; data: unknown }
  | { t: 'room-jam'; id: number; jam: Jam | null }
  | { t: 'album'; album: Album }
  | { t: 'album-art'; album: number; key: string; item: AlbumArt | null; count: number }
  | { t: 'album-gone'; id: number }
  /** Taken out together, as the folder only takes SFW now. */
  | { t: 'album-out'; album: number; keys: string[]; count: number }
  | { t: 'drawing'; drawing: Drawing }
  /** A finished stroke, or one taken back. Without an id, all are gone. */
  | { t: 'stroke'; drawing: number; id: string | null; stroke: Stroke | null }
  /** More of a stroke someone is drawing right now. */
  | { t: 'ink'; drawing: number; stroke: Stroke }
  | { t: 'drawing-gone'; id: number }
  | { t: 'gallery'; gallery: Gallery }
  | { t: 'gallery-pic'; gallery: number; id: string; pic: Pic | null }
  /** Null takes a picture's place away. */
  | { t: 'gallery-places'; gallery: number; places: Record<string, Place | null> }
  /** Someone is moving these right now. */
  | { t: 'gallery-shift'; gallery: number; by: number; places: Record<string, Place> }
  | { t: 'gallery-gone'; id: number }
  | { t: 'countdown'; countdown: Countdown }
  | { t: 'countdown-gone'; id: number }
  | { t: 'game'; game: Game }
  | { t: 'game-gone'; id: number }
  | { t: 'tier'; tier: TierList }
  | { t: 'tier-items'; tier: number; items: TierItem[]; gone: string[] }
  | { t: 'tier-gone'; id: number }
  | { t: 'watched'; id: number; item: Watched | null }
  | { t: 'friend-watched'; user: number; show: number; at: FriendWatched | null }
  /** Someone sent a suggestion, or its state changed. */
  | { t: 'suggestions' }
  | { t: 'desk'; desk: Desk }
  | { t: 'desk-gone'; id: number }
  | { t: 'desk-blocks'; desk: number; by?: number; patch: BoardPatch }
  /** Where someone else points on a shared board. */
  | { t: 'cursor'; desk: number; user: number; x: number; y: number; hold: Held | null }
  | { t: 'templates' }
  | { t: 'activity'; entry: Activity }
  | { t: 'activity-gone'; ids: number[] }
  | { t: 'watching'; userId: number; room: Watching | null }
  /** Friends or chats changed. With `only`, nothing but the chats, with `user`, only how that person looks. */
  | { t: 'social'; only?: 'chats'; user?: User }
  /** Something in the admin panel changed. */
  | { t: 'admin' }
  /** Only to admins. */
  | { t: 'pages'; pages: Pages | null }
  /** This page is from before an update, and an admin asks to reload it. */
  | { t: 'renew'; version: string; news: ReleaseInfo['news']; at: number }
  /** An admin shows what Application mode is. 0: seen on another device. */
  | { t: 'pitch'; at: number }
  /** The same for importing from MyAnimeList. 0 puts it away. */
  | { t: 'mal-news'; at: number }
  | { t: 'maintenance'; message: string | null }
  | { t: 'spotify'; client: string | null }
  /** Whether lists can be imported from MyAnimeList. */
  | { t: 'mal'; on: boolean }
  /** Many shows changed at once on this person's watchlist. */
  | { t: 'watchlist' }
  | { t: 'songs'; on: boolean }
  /** There's a new Windows program. */
  | { t: 'desktop'; version: string }
  | { t: 'discord-friends'; on: boolean }
  /** Signed out by an admin. */
  | { t: 'out'; why: string }
  | { t: 'read'; conversationId: number }
  | { t: 'favorite'; conversationId: number; on: boolean }
  | { t: 'presence'; userId: number; online: boolean }
  | { t: 'typing'; conversationId: number; userId: number }
  | { t: 'board'; patch: BoardPatch; origin: string }
  | { t: 'boards'; boards: BoardInfo[] }
  /** An arrow added a line to a note on someone's own board. `text` is all of it, as the server has it. */
  | { t: 'note-line'; block: string; line: string; text: string }
  | { t: 'follow'; follow: Follow; on: boolean }
  | { t: 'save'; key: string; art: Art | null }
  | { t: 'emotes'; servers: EmoteServer[] }
  | { t: 'folders'; folders: Folder[] }
  | { t: 'place'; key: string; folder: number | null }
  | { t: 'places'; keys: string[]; folder: number | null }
  /** The Finance Planner, only to whom it belongs. */
  | { t: 'finance'; id: string; item: MoneyItem | null }
  /** A link that lets guests look at a board, see server/guests.ts. */
  | { t: 'guests'; board: string; link: GuestLink | null }
  /** Note Delivery, see server/captures.ts. */
  | { t: 'capture'; capture: Capture } | { t: 'capture-gone'; id: number }
  | { t: 'gif'; id: string; gif: Gif | null }
  | { t: 'me'; me: Me }
  | { t: 'feed'; feed: string; page: Page<any> }
/** The versions someone uses. `companion` is null without one. `program` is null in a browser; its own version is null where it's too old to say. */
export interface About { version: string; companion: string | null; program: { name: 'desktop' | 'rift' | null; version: string | null } | null }
/** Sent from browser to server. */
export type ClientEvent =
  /** Which build this page is from. */
  | { t: 'page'; build: string }
  /** What it runs with, for VoidMonitor: said once a page is here, and again when the companion comes or goes. */
  | { t: 'about'; about: About }
  /** Whether someone is looking at this tab. */
  | { t: 'here'; on: boolean }
  | { t: 'typing'; conversationId: number }
  /** The complete set of feeds this tab shows, as "kind?query". */
  | { t: 'watch'; feeds: string[] }
  /** Every watchroom open in this tab. */
  | { t: 'rooms'; ids: number[]; /** This tab shares its sound in one of them. */ cast?: { room: number; peer: string } }
  | { t: 'signal'; room: number; to: number; peer: string; from: string; data: unknown }
  /** Everything shared that this tab has in view, as `games:5`. */
  | { t: 'seeing'; what: string[] }
  | { t: 'ink'; drawing: number; stroke: Omit<Stroke, 'by'> }
  | { t: 'gallery-shift'; gallery: number; places: Record<string, Place> }
  | { t: 'view'; desk: number; view: View }
  /** Goes live, changes what's said about it, or, without `live`, stops. */
  | { t: 'stream'; peer: string; live: (Pick<Live, 'height' | 'fps' | 'sound' | 'mic' | 'cam' | 'title'> & { to: Audience }) | null }
  | { t: 'stream-signal'; to: number; peer: string; from: string; data: unknown }
  | { t: 'cursor'; desk: number; x: number; y: number; hold: Held | null }
/** For admins: when they last showed people Application mode (0: not lately), how many use it, and who has yet to see the popup. */
export interface PitchView { at: number; app: number; people: number; waiting: number }
