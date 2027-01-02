import { asToday, oneList } from './onelist.ts'
import { DatabaseSync, type StatementSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { inWords } from '../shared/emotes.ts'

export type DB = DatabaseSync
export const fold = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()

export function openDb(path: string): DB {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 4000;
    -- With WAL, this never harms the database. Only a power cut may take the last moments before it.
    PRAGMA synchronous = NORMAL;
    PRAGMA cache_size = -16000;
    PRAGMA temp_store = MEMORY;

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      display_name TEXT NOT NULL,
      hue INTEGER NOT NULL,
      pass TEXT NOT NULL,
      theme TEXT NOT NULL DEFAULT 'dark',
      created INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS blocks (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      id TEXT NOT NULL, data TEXT NOT NULL,
      PRIMARY KEY (user_id, id)
    );
    CREATE TABLE IF NOT EXISTS boards (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      id TEXT NOT NULL, name TEXT NOT NULL,
      PRIMARY KEY (user_id, id)
    );
    CREATE TABLE IF NOT EXISTS follows (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      source TEXT NOT NULL, value TEXT NOT NULL, label TEXT NOT NULL,
      created INTEGER NOT NULL,
      PRIMARY KEY (user_id, source, value)
    );
    CREATE TABLE IF NOT EXISTS saves (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      key TEXT NOT NULL, data TEXT NOT NULL, created INTEGER NOT NULL,
      PRIMARY KEY (user_id, key)
    );
    CREATE TABLE IF NOT EXISTS folders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS folders_user ON folders(user_id);
    CREATE TABLE IF NOT EXISTS friendships (
      requester INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      addressee INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      accepted INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (requester, addressee)
    );
    CREATE INDEX IF NOT EXISTS friendships_addressee ON friendships(addressee);
    CREATE TABLE IF NOT EXISTS conversations (
      id INTEGER PRIMARY KEY,
      type TEXT NOT NULL,
      name TEXT,
      owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      dm_key TEXT UNIQUE,
      created INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS members (
      conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      last_read INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (conversation_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS members_user ON members(user_id);
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      created INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS messages_conversation ON messages(conversation_id, id);
    CREATE TABLE IF NOT EXISTS files (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      conversation_id INTEGER REFERENCES conversations(id) ON DELETE CASCADE,
      type TEXT NOT NULL, size INTEGER NOT NULL, w INTEGER NOT NULL, h INTEGER NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS files_user ON files(user_id);
    -- Guest links, see guests.ts.
    CREATE TABLE IF NOT EXISTS guest_links (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, board TEXT NOT NULL, until INTEGER NOT NULL);
    -- The Finance Planner, see finance.ts.
    CREATE TABLE IF NOT EXISTS finance (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, id TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (user_id, id));
    -- Note Delivery, see captures.ts.
    CREATE TABLE IF NOT EXISTS captures (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, text TEXT NOT NULL, at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS captures_user ON captures(user_id);
    CREATE TABLE IF NOT EXISTS gifs (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      id TEXT NOT NULL, data TEXT NOT NULL, created INTEGER NOT NULL,
      PRIMARY KEY (user_id, id)
    );
    CREATE TABLE IF NOT EXISTS reactions (
      message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      emoji TEXT NOT NULL,
      PRIMARY KEY (message_id, user_id, emoji)
    );
    CREATE TABLE IF NOT EXISTS lists (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL, code TEXT NOT NULL UNIQUE,
      owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS list_members (
      list_id INTEGER NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      PRIMARY KEY (list_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS list_members_user ON list_members(user_id);
    CREATE TABLE IF NOT EXISTS list_items (
      list_id INTEGER NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
      id TEXT NOT NULL, text TEXT NOT NULL,
      done INTEGER NOT NULL DEFAULT 0,
      done_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      pos REAL NOT NULL, rev INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY (list_id, id)
    );
    CREATE TABLE IF NOT EXISTS rooms (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL, code TEXT NOT NULL UNIQUE,
      owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created INTEGER NOT NULL,
      state TEXT, queue TEXT NOT NULL DEFAULT '[]'
    );
    CREATE TABLE IF NOT EXISTS room_members (
      room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      PRIMARY KEY (room_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS room_members_user ON room_members(user_id);
    CREATE TABLE IF NOT EXISTS room_notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL, attachment TEXT, created INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS room_notes_room ON room_notes(room_id, id);
    CREATE TABLE IF NOT EXISTS votes (
      message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      choice INTEGER NOT NULL,
      PRIMARY KEY (message_id, user_id, choice)
    );
    CREATE TABLE IF NOT EXISTS barred (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      other INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      PRIMARY KEY (user_id, other)
    );
    CREATE INDEX IF NOT EXISTS barred_other ON barred(other);
    CREATE TABLE IF NOT EXISTS notes (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      other INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      nick TEXT NOT NULL, note TEXT NOT NULL,
      PRIMARY KEY (user_id, other)
    );
    CREATE TABLE IF NOT EXISTS albums (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL, code TEXT NOT NULL UNIQUE,
      owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS album_members (
      album_id INTEGER NOT NULL REFERENCES albums(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      PRIMARY KEY (album_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS album_members_user ON album_members(user_id);
    CREATE TABLE IF NOT EXISTS album_arts (
      album_id INTEGER NOT NULL REFERENCES albums(id) ON DELETE CASCADE,
      key TEXT NOT NULL, data TEXT NOT NULL,
      by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created INTEGER NOT NULL,
      PRIMARY KEY (album_id, key)
    );
    ${['drawing', 'countdown', 'game', 'desk', 'gallery', 'tier'].map(k => `CREATE TABLE IF NOT EXISTS ${k}s (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL, code TEXT NOT NULL UNIQUE,
      owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS ${k}_members (
      ${k}_id INTEGER NOT NULL REFERENCES ${k}s(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      PRIMARY KEY (${k}_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS ${k}_members_user ON ${k}_members(user_id);`).join('\n    ')}
    CREATE TABLE IF NOT EXISTS gallery_pics (
      gallery_id INTEGER NOT NULL REFERENCES gallerys(id) ON DELETE CASCADE,
      id TEXT NOT NULL, data TEXT NOT NULL, pos REAL NOT NULL,
      by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      PRIMARY KEY (gallery_id, id)
    );
    CREATE TABLE IF NOT EXISTS tier_items (
      tier_id INTEGER NOT NULL REFERENCES tiers(id) ON DELETE CASCADE,
      id TEXT NOT NULL, data TEXT NOT NULL, row TEXT, pos REAL NOT NULL,
      by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      PRIMARY KEY (tier_id, id)
    );
    CREATE TABLE IF NOT EXISTS watched (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      id INTEGER NOT NULL, title TEXT NOT NULL, cover TEXT NOT NULL, total INTEGER,
      state TEXT NOT NULL, episode INTEGER NOT NULL, at INTEGER NOT NULL,
      PRIMARY KEY (user_id, id)
    );
    CREATE TABLE IF NOT EXISTS desk_blocks (
      desk_id INTEGER NOT NULL REFERENCES desks(id) ON DELETE CASCADE,
      id TEXT NOT NULL, data TEXT NOT NULL, by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      PRIMARY KEY (desk_id, id)
    );
    CREATE TABLE IF NOT EXISTS templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL, code TEXT NOT NULL UNIQUE, data TEXT NOT NULL, created INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS templates_user ON templates(user_id);
    CREATE TABLE IF NOT EXISTS themes (
      id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL, code TEXT NOT NULL UNIQUE, data TEXT NOT NULL, open INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sticker_packs (
      id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL, created INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS stickers (
      id TEXT PRIMARY KEY, pack_id INTEGER NOT NULL REFERENCES sticker_packs(id) ON DELETE CASCADE,
      name TEXT NOT NULL, w INTEGER NOT NULL, h INTEGER NOT NULL, gone INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS sticker_keeps (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, pack_id INTEGER NOT NULL REFERENCES sticker_packs(id) ON DELETE CASCADE,
      created INTEGER NOT NULL, PRIMARY KEY (user_id, pack_id)
    );
    CREATE TABLE IF NOT EXISTS strokes (
      n INTEGER PRIMARY KEY AUTOINCREMENT,
      drawing_id INTEGER NOT NULL REFERENCES drawings(id) ON DELETE CASCADE,
      id TEXT NOT NULL, by INTEGER REFERENCES users(id) ON DELETE SET NULL, data TEXT NOT NULL,
      UNIQUE (drawing_id, id)
    );
    CREATE TABLE IF NOT EXISTS activity (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL, key TEXT NOT NULL, data TEXT NOT NULL, created INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS activity_user ON activity(user_id, kind, key);
    CREATE TABLE IF NOT EXISTS discord_bots (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, block TEXT NOT NULL,
      token TEXT, app TEXT, bot TEXT, channel TEXT, channel_name TEXT, guild TEXT,
      every INTEGER NOT NULL DEFAULT 60, sort TEXT NOT NULL DEFAULT 'random', again INTEGER NOT NULL DEFAULT 0, running INTEGER NOT NULL DEFAULT 0,
      last INTEGER, next INTEGER, trying TEXT, sent INTEGER NOT NULL DEFAULT 0, post TEXT, error TEXT, gone INTEGER,
      PRIMARY KEY (user_id, block)
    );
    CREATE TABLE IF NOT EXISTS discord_posts (
      user_id INTEGER NOT NULL, block TEXT NOT NULL, key TEXT NOT NULL,
      PRIMARY KEY (user_id, block, key), FOREIGN KEY (user_id, block) REFERENCES discord_bots(user_id, block) ON DELETE CASCADE
    );
    -- What the bell shows, see notices.ts. The same key again is counted, not repeated.
    CREATE TABLE IF NOT EXISTS notices (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      key TEXT NOT NULL, kind TEXT NOT NULL,
      by_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      what TEXT NOT NULL, text TEXT NOT NULL, go TEXT NOT NULL,
      created INTEGER NOT NULL, count INTEGER NOT NULL DEFAULT 1, seen INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, key)
    );
    CREATE TABLE IF NOT EXISTS reminders (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      id TEXT NOT NULL, at INTEGER NOT NULL, title TEXT NOT NULL, text TEXT NOT NULL, url TEXT, quiet INTEGER NOT NULL,
      PRIMARY KEY (user_id, id)
    );
    CREATE INDEX IF NOT EXISTS reminders_at ON reminders(at);
    -- Browsers that want to be told while VoidSync is closed, see push.ts. Signing out ends it.
    CREATE TABLE IF NOT EXISTS push_subs (
      endpoint TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      session TEXT NOT NULL REFERENCES sessions(hash) ON DELETE CASCADE,
      p256dh TEXT NOT NULL, auth TEXT NOT NULL, origin TEXT NOT NULL, companion INTEGER NOT NULL, created INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS push_subs_user ON push_subs(user_id);
    CREATE INDEX IF NOT EXISTS push_subs_session ON push_subs(session);
    -- Birthdays someone entered for themselves, see people.ts.
    CREATE TABLE IF NOT EXISTS own_birthdays (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL, day TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS own_birthdays_user ON own_birthdays(user_id);
    -- Stable Diffusion blocks, see forge.ts. "place" is whose board and which block, "gone" since when that block is missing.
    CREATE TABLE IF NOT EXISTS forges (place TEXT PRIMARY KEY, data TEXT NOT NULL, gone INTEGER) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `)
  // Columns added after 1.0. Older databases get them on the next start.
  const add = (table: string, columns: Record<string, string>) => {
    const has = new Set((db.prepare(`PRAGMA table_info(${table})`).all() as any[]).map(c => c.name))
    for (const [name, type] of Object.entries(columns)) if (!has.has(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`)
  }
  add('users', { birthday: 'TEXT', progress: 'INTEGER NOT NULL DEFAULT 1', look: 'TEXT', accent: 'INTEGER NOT NULL DEFAULT 300', admin: 'INTEGER NOT NULL DEFAULT 0', locked: 'INTEGER NOT NULL DEFAULT 0', must_change: 'INTEGER NOT NULL DEFAULT 0', receipts: 'INTEGER NOT NULL DEFAULT 1', mode: "TEXT NOT NULL DEFAULT 'on'", status: "TEXT NOT NULL DEFAULT ''", /* When the status goes away by itself. */ status_until: 'INTEGER', /* See focus.ts. */ focus_until: 'INTEGER', focus_text: "TEXT NOT NULL DEFAULT ''", focus_group: 'INTEGER', focus_since: 'INTEGER', /* Friends they asked along. */ focus_asked: "TEXT NOT NULL DEFAULT '[]'", bio: "TEXT NOT NULL DEFAULT ''", watching: 'INTEGER NOT NULL DEFAULT 0', shares: "TEXT NOT NULL DEFAULT ''", explicit: 'INTEGER NOT NULL DEFAULT 0', seen_version: 'TEXT', avatar: 'TEXT', discord_id: 'TEXT', discord_name: 'TEXT', discord_banner: 'TEXT', discord_avatar: 'TEXT', discord_offered: 'INTEGER NOT NULL DEFAULT 0', discord_accent: 'INTEGER', discord_refresh: 'TEXT', discord_synced: 'INTEGER', /* Whether Discord lets us read their friends list. */ discord_friends: 'INTEGER NOT NULL DEFAULT 0' })
  add('users', { /* How VoidSync is laid out: the canvas, or Application mode. */ view: "TEXT NOT NULL DEFAULT 'canvas'", pronouns: "TEXT NOT NULL DEFAULT ''", /* What's on someone's profile, see profiles.ts. */ widgets: 'TEXT', cover: 'TEXT', /* The last song on a radio, only for those who show it there. */ heard: 'TEXT', /* The circles that see their activity. Empty means all friends. */ shares_to: 'TEXT', /* When they saw the popup about Application mode, see pitch.ts. */ pitched: 'INTEGER NOT NULL DEFAULT 0', /* The same for importing from MyAnimeList. */ mal_told: 'INTEGER NOT NULL DEFAULT 0' })
  add('users', { /* Decoration, effect, frame and name style, see shared/flair.ts. */ flair: 'TEXT' })
  add('conversations', { /* A group's own picture, a file. */ picture: 'TEXT' })
  add('desks', { /* The board of a group chat, see desks.ts. */ chat_id: 'INTEGER REFERENCES conversations(id) ON DELETE CASCADE' })
  db.exec(`CREATE TABLE IF NOT EXISTS circles (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS circle_people (circle_id INTEGER NOT NULL REFERENCES circles(id) ON DELETE CASCADE, other INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, PRIMARY KEY (circle_id, other)) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS circles_of ON circles(user_id); CREATE UNIQUE INDEX IF NOT EXISTS desk_of_chat ON desks(chat_id);`)
  add('messages', { attachment: 'TEXT', reply_to: 'INTEGER', mentions: 'TEXT', everyone: 'INTEGER', edited: 'INTEGER', pinned: 'INTEGER', /* Written on Discord, see bridge.ts: by whom, as JSON. */ outside: 'TEXT' })
  add('room_notes', { reply_to: 'INTEGER' })
  add('saves', { folder: 'INTEGER REFERENCES folders(id) ON DELETE SET NULL' })
  add('folders', { sfw: 'INTEGER NOT NULL DEFAULT 0', auto: 'TEXT' })
  add('albums', { sfw: 'INTEGER NOT NULL DEFAULT 0' })
  add('rooms', { radio: 'INTEGER NOT NULL DEFAULT 0', jam: 'TEXT', rules: 'TEXT', stations: 'TEXT', /* The radio of a shared board, see radio.ts. */ desk_id: 'INTEGER REFERENCES desks(id) ON DELETE CASCADE' })
  add('countdowns', { at: 'INTEGER', yearly: 'INTEGER NOT NULL DEFAULT 0' })
  // Which block a gallery belongs to, on which shared board (none for people's own), and since when that block is gone.
  add('gallerys', { block: 'TEXT', desk_id: 'INTEGER REFERENCES desks(id) ON DELETE CASCADE', gone: 'INTEGER' })
  // `desk_id`: chats shared boards had until 1.85. They're deleted when the server starts, see onelist.ts.
  // `closed` groups: only the owner adds people. `code` lets others join.
  add('conversations', { desk_id: 'INTEGER REFERENCES desks(id) ON DELETE CASCADE', code: 'TEXT', closed: 'INTEGER NOT NULL DEFAULT 0' })
  add('files', { gallery_id: 'INTEGER REFERENCES gallerys(id) ON DELETE CASCADE', room_id: 'INTEGER REFERENCES rooms(id) ON DELETE CASCADE', /* `back` for a background, `sticker` for a sticker. */ role: 'TEXT', /* What it was called on the computer it came from. */ name: 'TEXT' })
  add('games', { state: 'TEXT' })
  add('tiers', { rows: 'TEXT' })
  add('members', { favorite: 'INTEGER NOT NULL DEFAULT 0', muted: 'INTEGER NOT NULL DEFAULT 0' })
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_discord ON users(discord_id)')
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS rooms_desk ON rooms(desk_id)')
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS conversations_desk ON conversations(desk_id)')
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS conversations_code ON conversations(code)')
  // Friends on Discord who are both here, see discord.ts. Nobody else from those lists is kept.
  db.exec('CREATE TABLE IF NOT EXISTS discord_pals (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, other INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, PRIMARY KEY (user_id, other))')
  // What people were last here with, only while VoidMonitor is on, see monitor.ts.
  db.exec('CREATE TABLE IF NOT EXISTS last_pages (user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, seen INTEGER NOT NULL, pages TEXT NOT NULL)')
  add('last_pages', { /* When their visit began, and when they last had VoidSync in front and used it. */ came: 'INTEGER', active: 'INTEGER' })
  // Its last 24 hours, one line a minute.
  db.exec('CREATE TABLE IF NOT EXISTS monitor_past (at INTEGER PRIMARY KEY, sync INTEGER NOT NULL, link INTEGER, ms INTEGER)')
  // The watchroom of a channel on Discord, see discordroom.ts.
  db.exec('CREATE TABLE IF NOT EXISTS discord_rooms (channel TEXT PRIMARY KEY, room_id INTEGER NOT NULL UNIQUE REFERENCES rooms(id) ON DELETE CASCADE)')
  // The card of “/watch” in a channel, see discordwatch.ts. `token` is the command's and works for 15 minutes. `said` is what it shows, `at` since when. It outlives its room, to say that it's gone.
  db.exec('CREATE TABLE IF NOT EXISTS discord_cards (channel TEXT PRIMARY KEY, message TEXT NOT NULL, room_id INTEGER NOT NULL, app TEXT NOT NULL, token TEXT NOT NULL, made INTEGER NOT NULL, at INTEGER NOT NULL, said TEXT NOT NULL)')
  // Finding words in chats: capitals and accents don't matter, and emotes count as their names.
  db.function('holds', { deterministic: true }, (text: any, q: any) => (text && fold(inWords(String(text))).includes(String(q)) ? 1 : 0))
  // What's looked for when something goes, which would otherwise mean reading a whole table.
  db.exec(`
    CREATE INDEX IF NOT EXISTS messages_reply ON messages(reply_to) WHERE reply_to IS NOT NULL;
    CREATE INDEX IF NOT EXISTS files_conversation ON files(conversation_id) WHERE conversation_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS files_gallery ON files(gallery_id) WHERE gallery_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS files_room ON files(room_id) WHERE room_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS gallerys_owner ON gallerys(owner_id);
    CREATE INDEX IF NOT EXISTS gallerys_desk ON gallerys(desk_id) WHERE desk_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS stickers_pack ON stickers(pack_id);
    CREATE INDEX IF NOT EXISTS saves_folder ON saves(folder) WHERE folder IS NOT NULL;`)
  tx(db, () => { oneList(db); asToday(db) })
  remember(db)
  return db
}

/** Getting a statement ready costs more than running most of them, so each stays ready for the next time. */
const READY = 600
function remember(db: DB) {
  const ready = new Map<string, StatementSync>(), prepare = db.prepare.bind(db)
  db.prepare = (sql: string, ...more: []) => {
    const had = ready.get(sql)
    if (had) return had
    const made = prepare(sql, ...more)
    // Those with a list of changing length in them come in many kinds. The oldest go.
    if (ready.size >= READY) ready.delete(ready.keys().next().value!)
    ready.set(sql, made)
    return made
  }
}

/** Runs fn in a transaction. fn must be synchronous. */
export function tx<T>(db: DB, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const out = fn()
    db.exec('COMMIT')
    return out
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
