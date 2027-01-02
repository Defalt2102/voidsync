/** WebSocket hub: every live update to a browser goes through here. */
import type { IncomingMessage, Server } from 'node:http'
import { WebSocketServer, type WebSocket } from 'ws'
import type { About, Activity, Attachment, Block, ClientEvent, Linked, Message, Outsider, ServerEvent, Share, Suggestion, User, Watching } from '../shared/types.ts'
import { sessionFrom } from './auth.ts'
import type { DB } from './db.ts'
import { ownPage } from './http.ts'
import type { News } from './notices.ts'
import type { PushMessage } from './push.ts'
import { watcherIds } from './users.ts'
import type { Watcher } from '../sources/watcher.ts'

/** Live connections, grouped by user. */
export class Hub {
  private sockets = new Map<number, Map<WebSocket, string>>()
  /** When those who are here came. */
  private came = new Map<number, number>()
  private db: DB
  private watcher: Watcher
  /** Set by rooms.ts. Hears which watchrooms a connection has open. */
  onRooms: (ws: WebSocket, userId: number, ids: number[], cast?: unknown) => void = () => {}
  /** Set by radio.ts. Introduces two browsers to each other. */
  onSignal: (userId: number, m: unknown) => void = () => {}
  /** Set by radio.ts. Keeps the radio of a shared board, and with `make` starts it. */
  deskRadio: (desk: number, make?: boolean) => void = () => {}
  /** Set by seeing.ts. Hears what a connection has in view. */
  onSeeing: (ws: WebSocket, userId: number, what: string[]) => void = () => {}
  /** Set by rooms.ts. The watchroom someone is in, if they share that with friends. */
  watching: (userId: number) => Watching | null = () => null
  /** The song they hear on a radio right now. */
  hearing: (userId: number) => { title: string; url: string; at: number } | null = () => null
  /** Set by desks.ts. Who's in a group chat, or its name, changed: its board follows. */
  groupBoard: (conversation: number) => void = () => {}
  /** Set by activity.ts. Someone did something friends may see, or took it back. */
  did: (userId: number, kind: Share, key: string, what: Pick<Activity, 'art' | 'url' | 'title' | 'place' | 'cover' | 'episode' | 'total' | 'state'>) => void = () => {}
  undid: (userId: number, kind: Share, key: string, since?: number) => void = () => {}
  /** Set by drawings.ts. Passes on what's being drawn. */
  onInk: (userId: number, m: { drawing: number; stroke: unknown }) => void = () => {}
  /** Set by galleries.ts. Passes on what's being moved in one. */
  onShift: (userId: number, m: unknown) => void = () => {}
  /** Set by desks.ts. Passes on where someone points on a shared board. */
  onCursor: (userId: number, m: unknown) => void = () => {}
  /** Set by tours.ts. Passes on what a guide sees, and starts a tour. Returns the board's name. */
  onView: (userId: number, m: unknown) => void = () => {}
  startTour: (desk: number, userId: number) => string = () => ''
  /** Set by stickers.ts. A sticker as something to send. */
  sticker: (id: string, userId: number) => Attachment = () => { throw new Error('No stickers here.') }
  /** Set by stream.ts. Someone goes live or stops, two browsers find each other, a page is gone, friends, blocked people or those on a board changed. */
  onStream: (ws: WebSocket, userId: number, m: unknown) => void = () => {}
  onStreamSignal: (ws: WebSocket, userId: number, m: unknown) => void = () => {}
  onLeft: (ws: WebSocket) => void = () => {}
  circlesChanged: () => void = () => {}
  /** Whether two people are in the same stream right now, as its streamer or watching. */
  together: (a: number, b: number) => boolean = () => false
  /** Set by wires.ts. Arrows between blocks that do something hear of these: a message, a song in a radio (`jam` for one from a Jam), a suggestion that's planned, someone going live. */
  sent: (conversation: { id: number; desk_id: number | null }, message: Message) => void = () => {}
  played: (room: number, jam?: { title: string; url: string }) => void = () => {}
  planned: (s: Suggestion, by: number) => void = () => {}
  live: (userId: number, desk: number | null, audience: Set<number>, title: string) => void = () => {}
  /** What they do then. Set by social.ts, galleries.ts and lists.ts: a message from someone, a picture in the gallery of a block, an entry on a checklist. */
  say: (conversation: number, userId: number, body: string, pictures?: { files: string[]; explicit: boolean }) => Message = () => { throw new Error('No chats here.') }
  /** Puts an invitation into the private chat of two friends, which begins with it if they have none. Set by social.ts. */
  inviteTo: (userId: number, friend: number, a: Attachment) => void = () => {}
  /** Takes a message back for everyone, for whoever may delete it. */
  unsay: (conversation: number, message: number, userId: number) => void = () => {}
  /** For what's written elsewhere: a message by someone here or, without `userId`, an outsider. Changing one, and deleting one without asking who wants it. */
  bring: (conversation: number, m: { userId: number | null; outside: Outsider; body: string; attachment: Attachment | null; replyTo?: number }) => Message | null = () => null
  rewrite: (message: number, body: string) => void = () => {}
  erase: (message: number) => void = () => {}
  /** Set by bridge.ts. Hears of messages people wrote, changed and are about to delete. */
  wrote: (conversation: number, message: Message, from: User) => void = () => {}
  rewrote: (message: Message) => void = () => {}
  erasing: (message: number) => void = () => {}
  /** The Discord channel a chat is linked with. */
  linked: (conversation: number) => Linked | undefined = () => undefined
  /** Set by board.ts. Puts a picture into someone's collection. Its file is theirs already. */
  collect: (userId: number, a: { file: string; w: number; h: number; title: string; by: string; url: string; explicit: boolean }, folder: number | null) => void = () => {}
  addPicture: (owner: number, block: Block, desk: number | null, id: string, by: number, a: Extract<Attachment, { kind: 'image' | 'video' | 'art' }>) => void = () => {}
  addEntry: (list: number, id: string, text: string) => void = () => {}
  /** Set by seeing.ts. Who has something shared in view. */
  lookers: (key: string) => number[] = () => []
  /** Set by joint.ts. Puts someone on a checklist, watchroom and so on. */
  adders: Record<string, (id: number, userId: number) => unknown> = {}
  /** Set by rooms.ts. Who has a watchroom open, and putting a link on in it: at once, or after what's on while someone is there. */
  inRoom: (room: number) => number[] = () => []
  putOn: (room: number, userId: number, url: string | null) => void = () => {}
  /** Set by discordwatch.ts. Something about a watchroom changed: what's on, who's there, its name, or it's gone. */
  roomed: (room: number) => void = () => {}
  /** Where an admin has VoidSync open. Only for when nothing else says what its address is. */
  home: string | null = null
  /** Set by galleries.ts. The gallery of a block on a shared board, and who has those of a board. */
  gallery: (by: number, block: string, desk: number | null, from: number | null) => { id: number } = () => ({ id: 0 })
  deskPeople: (desk: number) => void = () => {}
  /** Set by discordbot.ts. Hears every update that goes to people, whether they're here or not. */
  heard: (ids: Iterable<number>, event: ServerEvent) => void = () => {}
  /** Set by admin.ts. False for people VoidSync is closed for. */
  welcome: (id: number) => boolean = () => true
  /** Set by notices.ts. Puts something under people's bell and, unless `tell` is false, sends it to those who are away. */
  notify: (ids: Iterable<number>, n: News, tell?: boolean) => void = () => {}
  /** Takes it away again, or marks it as seen. */
  unnotify: (id: number, key: string) => void = () => {}
  noticed: (id: number, key: string) => void = () => {}
  /** To the browsers of those who are away: not looking at VoidSync anywhere, and fine with being disturbed. */
  push: (ids: Iterable<number>, m: PushMessage) => void = () => {}
  away: (id: number) => boolean = () => false
  /** Set by release.ts. A page said which build it's from. */
  onPage: (tell: (e: ServerEvent) => void, build: string) => void = () => {}
  /** Set by pitch.ts. Someone's page is here. */
  onHello: (tell: (e: ServerEvent) => void, userId: number) => void = () => {}
  /** Pages came or went. */
  onCount: () => void = () => {}
  private builds = new Map<WebSocket, string>()
  private abouts = new Map<WebSocket, About>()
  /** Set by monitor.ts. A page said more about itself, or someone's last page is gone. */
  onAbout: (userId: number, left: boolean) => void = () => {}
  /** Set by monitor.ts. Someone began or stopped looking at a page. */
  onLook: (userId: number) => void = () => {}
  /** Connections of pages someone is looking at. */
  private looking = new Set<WebSocket>()
  constructor(db: DB, watcher: Watcher) { this.db = db; this.watcher = watcher }

  attending(id: number) { return [...this.sockets.get(id)?.keys() ?? []].some(ws => this.looking.has(ws)) }

  online(id: number) { return this.sockets.has(id) }

  send(ids: Iterable<number>, event: ServerEvent) {
    const data = JSON.stringify(event), to = new Set(ids)
    this.heard(to, event)
    for (const id of to) for (const ws of this.sockets.get(id)?.keys() ?? []) ws.send(data)
  }

  /** To everyone who's here. */
  all(event: ServerEvent) { this.send(this.sockets.keys(), event) }

  /** Who's here, and who of them has a page open that isn't from this build. While developing, pages have none. */
  pagesBesides(build: string) {
    let old = 0, mute = 0
    for (const group of this.sockets.values()) {
      const theirs = [...group.keys()].map(ws => this.builds.get(ws)).filter(b => b !== build && b !== 'dev')
      if (theirs.length) old++
      if (theirs.includes(undefined)) mute++
    }
    return { people: this.sockets.size, old, mute }
  }
  toOldPages(build: string, event: ServerEvent) { const data = JSON.stringify(event); for (const [ws, b] of this.builds) if (b !== build && b !== 'dev') ws.send(data) }

  dropSession(hash: string) {
    for (const group of this.sockets.values()) for (const [ws, h] of group) if (h === hash) ws.close(4001, 'signed out')
  }

  /** Since when someone's here, with how many pages, and whether they're looking at one. */
  visit(id: number) { return { since: this.came.get(id) ?? Date.now(), pages: this.sockets.get(id)?.size ?? 0, looking: this.attending(id) } }

  /** What someone's open pages said about themselves. Those from before they did only say their build. */
  pagesOf(id: number) { return [...this.sockets.get(id)?.keys() ?? []].map(ws => ({ build: this.builds.get(ws) ?? null, about: this.abouts.get(ws) ?? null, looking: this.looking.has(ws) })) }

  here() { return [...this.sockets.keys()] }

  /** After closing: whoever isn't welcome any more. */
  clear() { for (const [id, group] of [...this.sockets]) if (!this.welcome(id)) for (const ws of [...group.keys()]) ws.close(4002, 'closed') }

  /** Signs someone out everywhere and says why. Their sessions are deleted by the caller. */
  dropUser(id: number, why: string) {
    this.send([id], { t: 'out', why })
    for (const ws of [...this.sockets.get(id)?.keys() ?? []]) ws.close(4001, 'signed out')
  }

  private presence(id: number, online: boolean) { this.send(watcherIds(this.db, id), { t: 'presence', userId: id, online }) }

  attach(server: Server) {
    const wss = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024, perMessageDeflate: { threshold: 2048 } })
    server.on('upgrade', (req: IncomingMessage, socket, head) => {
      // Vite's dev server has its own upgrade path; this server only knows /ws.
      const session = req.url === '/ws' && ownPage(req.headers.origin, req.headers.host) ? sessionFrom(this.db, req.headers.cookie) : null
      // Someone with a temporary password chooses their own first.
      if (!session || session.user.mustChange || !this.welcome(session.user.id)) return socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n')
      if (session.user.admin && req.headers.origin?.startsWith('https:')) this.home = req.headers.origin
      wss.handleUpgrade(req, socket, head, ws => this.accept(ws, session.user.id, session.hash))
    })
    const beat = setInterval(() => {
      for (const ws of wss.clients as Set<WebSocket & { dead?: boolean }>) {
        if (ws.dead) { ws.terminate(); continue }
        ws.dead = true
        ws.ping()
      }
    }, 30_000)
    beat.unref()
  }

  private accept(ws: WebSocket & { dead?: boolean }, id: number, hash: string) {
    let group = this.sockets.get(id)
    if (!group) {
      this.sockets.set(id, (group = new Map()))
      this.came.set(id, Date.now())
      this.presence(id, true)
    }
    group.set(ws, hash)
    this.onCount()
    ws.on('pong', () => { ws.dead = false })
    ws.on('error', () => ws.terminate())
    let lastTyping = 0, second = 0, inks = 0, calls = 0
    ws.on('message', raw => {
      try {
        const m = JSON.parse(String(raw)) as ClientEvent
        if (m.t === 'watch' && Array.isArray(m.feeds)) return this.watcher.set(ws, m.feeds.filter(f => typeof f === 'string').slice(0, 60))
        if (m.t === 'page' && typeof m.build === 'string') { this.builds.set(ws, m.build.slice(0, 20)); this.onCount(); const tell = (e: ServerEvent) => ws.send(JSON.stringify(e)); this.onHello(tell, id); this.onAbout(id, false); return this.onPage(tell, m.build) }
        if (m.t === 'about') { const about = aboutOf(m.about); if (about) { this.abouts.set(ws, about); this.onAbout(id, false) } return }
        if (m.t === 'here') { if (m.on === true ? !this.looking.has(ws) && this.looking.add(ws) : this.looking.delete(ws)) this.onLook(id); return }
        if (m.t === 'rooms' && Array.isArray(m.ids)) return this.onRooms(ws, id, m.ids.filter(Number.isInteger).slice(0, 20), m.cast)
        if (m.t === 'seeing' && Array.isArray(m.what)) return this.onSeeing(ws, id, m.what.filter(w => typeof w === 'string').slice(0, 60))
        if (m.t === 'stream') return this.onStream(ws, id, m)
        if (m.t === 'stream-signal') {
          // Many small messages when several people tune in at once.
          const now = Math.floor(Date.now() / 1000)
          if (now !== second) { second = now; inks = calls = 0 }
          return ++calls > 600 ? undefined : this.onStreamSignal(ws, id, m)
        }
        if (m.t === 'view' || m.t === 'ink' || m.t === 'cursor' || m.t === 'gallery-shift' || m.t === 'signal') {
          const now = Math.floor(Date.now() / 1000)
          if (now !== second) { second = now; inks = calls = 0 }
          return ++inks > 60 ? undefined : m.t === 'view' ? this.onView(id, m) : m.t === 'signal' ? this.onSignal(id, m) : m.t === 'gallery-shift' ? this.onShift(id, m) : m.t === 'ink' ? this.onInk(id, m) : this.onCursor(id, m)
        }
        if (m.t !== 'typing' || !Number.isInteger(m.conversationId) || Date.now() - lastTyping < 800) return
        lastTyping = Date.now()
        const ids = memberIds(this.db, m.conversationId)
        if (ids.includes(id)) this.send(ids.filter(x => x !== id), { t: 'typing', conversationId: m.conversationId, userId: id })
      } catch { /* not a message we understand */ }
    })
    ws.on('close', () => {
      this.watcher.set(ws, [])
      if (this.looking.delete(ws)) this.onLook(id)
      this.builds.delete(ws)
      this.abouts.delete(ws)
      this.onCount()
      this.onRooms(ws, id, [])
      group.delete(ws)
      this.onSeeing(ws, id, [])
      this.onLeft(ws)
      if (!group.size && this.sockets.get(id) === group) {
        this.sockets.delete(id)
        this.came.delete(id)
        this.presence(id, false)
        this.onAbout(id, true)
      }
    })
  }
}

/** What a page said about itself, as far as it can be true. */
function aboutOf(a: any): About | null {
  const v = (x: unknown) => (typeof x === 'string' && /^\d[\w.+-]{0,19}$/.test(x) ? x : null), version = v(a?.version)
  return version ? { version, companion: v(a.companion), program: a.program ? { name: a.program.name === 'desktop' || a.program.name === 'rift' ? a.program.name : null, version: v(a.program.version) } : null } : null
}
export function friendIds(db: DB, id: number): number[] {
  return (db.prepare(`
    SELECT addressee id FROM friendships WHERE requester = ? AND accepted = 1
    UNION SELECT requester FROM friendships WHERE addressee = ? AND accepted = 1`).all(id, id) as any[]).map(r => r.id)
}
export function memberIds(db: DB, conversationId: number): number[] {
  return (db.prepare('SELECT user_id FROM members WHERE conversation_id = ?').all(conversationId) as any[]).map(r => r.user_id)
}
