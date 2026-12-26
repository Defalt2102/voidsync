/**
 * Sending pictures and links straight into a chat, from outside of a page: by the companion's right-click menu, and by the Windows program.
 * The companion gets a key of its own for it. It names a few chats, puts something into them and takes that back, and nothing else: it never
 * reads a message. A key belongs to the sign-in it was made with and ends with it, so also when the password changes elsewhere or an account is locked.
 */
import { createHash, randomBytes } from 'node:crypto'
import { Router, type NextFunction, type Request, type Response } from 'express'
import { z } from 'zod'
import type { DB } from './db.ts'
import { HttpError, parse, rateLimiter } from './http.ts'
import type { Hub } from './hub.ts'
import { idOf } from './joint.ts'
import { toMe } from './users.ts'
import { MAX_STACK, type Courier } from '../shared/types.ts'

const SHOWN = 4, UNDO = 15 * 60_000
const sha = (s: string) => createHash('sha256').update(s).digest('hex')
/** All that a key opens. */
const OPEN: [string, RegExp][] = [
  ['GET', /^\/carry$/], ['POST', /^\/carry\/\d+$/], ['DELETE', /^\/carry\/\d+\/\d+$/],
  ['POST', /^\/uploads$/], ['PUT', /^\/uploads\/[\da-f]{32}\/\d+$/], ['POST', /^\/conversations\/\d+\/files$/],
]

/** The chats someone can write in, newest first. */
export const latestChats = (db: DB, me: number, most: number) => db.prepare(`
      SELECT c.id, coalesce(nullif(n.nick, ''), u.display_name, c.name) name FROM members m JOIN conversations c ON c.id = m.conversation_id
        LEFT JOIN members o ON c.type = 'dm' AND o.conversation_id = c.id AND o.user_id != ?1 LEFT JOIN users u ON u.id = o.user_id LEFT JOIN notes n ON n.user_id = ?1 AND n.other = u.id
      WHERE m.user_id = ?1 AND c.desk_id IS NULL AND (c.type != 'dm' OR EXISTS (SELECT 1 FROM friendships WHERE accepted = 1 AND ((requester = ?1 AND addressee = u.id) OR (requester = u.id AND addressee = ?1))))
      ORDER BY coalesce((SELECT max(id) FROM messages WHERE conversation_id = c.id), 0) DESC, c.id DESC LIMIT ?2`).all(me, most) as unknown as { id: number; name: string }[]

export function couriers(db: DB, hub: Hub, uploads: Router) {
  db.exec(`CREATE TABLE IF NOT EXISTS couriers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session TEXT NOT NULL UNIQUE REFERENCES sessions(hash) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    hash TEXT UNIQUE, name TEXT NOT NULL, used INTEGER NOT NULL)`)
  const tell = (id: number) => hub.send([id], { t: 'couriers' })

  /* ---------- For people who are signed in ---------- */
  const keys = Router()
  keys.get('/couriers', (req, res) => {
    const all = db.prepare('SELECT * FROM couriers WHERE user_id = ? ORDER BY used DESC').all(req.user.id) as any[]
    res.json(all.map((c): Courier => ({ id: c.id, name: c.name, used: c.used, on: !!c.hash, here: c.session === req.sessionHash })))
  })
  const limitKeys = rateLimiter(30, 3600_000, 'That’s a lot of keys. Try again in an hour.')
  // One for each browser. Where someone disconnected it, only they connect it again.
  keys.post('/couriers', (req, res) => {
    const { name, again } = parse(z.object({ name: z.string().trim().min(1).max(60), again: z.boolean().default(false) }), req.body), old = db.prepare('SELECT hash FROM couriers WHERE session = ?').get(req.sessionHash) as any
    if (old && !old.hash && !again) return void res.json({ key: null })
    limitKeys(String(req.user.id))
    const key = randomBytes(32).toString('base64url')
    db.prepare('INSERT INTO couriers (session, user_id, hash, name, used) VALUES (?, ?, ?, ?, ?) ON CONFLICT(session) DO UPDATE SET hash = excluded.hash, name = excluded.name, used = excluded.used')
      .run(req.sessionHash, req.user.id, sha(key), name, Date.now())
    tell(req.user.id)
    res.status(201).json({ key })
  })
  keys.delete('/couriers/:id', (req, res) => {
    if (db.prepare('UPDATE couriers SET hash = NULL WHERE id = ? AND user_id = ?').run(idOf(req.params.id), req.user.id).changes) tell(req.user.id)
    res.status(204).end()
  })

  /* ---------- For the companion with its key, and the Windows program with its sign-in ---------- */
  const carry = Router(), limit = rateLimiter(20, 60_000, 'That’s a lot at once. Wait a moment and try again.')
  /** What went out this way lately, for taking it back. */
  const lately = new Map<number, { chat: number; user: number; at: number }>()
  carry.get('/carry', (req, res) => { res.json({ chats: latestChats(db, req.user.id, SHOWN) }) })
  // Either files that were uploaded for this chat, or an address. No words, so a key that got lost can't speak for anyone.
  const cargo = z.union([
    z.object({ files: z.array(z.string().regex(/^[\da-f]{32}$/)).min(1).max(MAX_STACK), explicit: z.boolean().default(false) }),
    z.object({ link: z.string().max(1500).regex(/^https?:\/\/[^\s<>"]+$/, 'That isn’t a link.') }),
  ])
  carry.post('/carry/:chat', (req, res) => {
    const p = parse(cargo, req.body), chat = idOf(req.params.chat), user = req.user.id, now = Date.now()
    limit(String(user))
    const { id } = 'link' in p ? hub.say(chat, user, p.link) : hub.say(chat, user, '', p)
    for (const [k, l] of lately) if (l.at < now - UNDO) lately.delete(k)
    lately.set(id, { chat, user, at: now })
    res.status(201).json({ message: id })
  })
  carry.delete('/carry/:chat/:message', (req, res) => {
    const id = idOf(req.params.message), l = lately.get(id)
    if (!l || l.user !== req.user.id || l.chat !== idOf(req.params.chat) || l.at < Date.now() - UNDO) throw new HttpError(404, 'That can’t be taken back here anymore. Delete it in the chat.')
    lately.delete(id)
    hub.unsay(l.chat, id, l.user)
    res.status(204).end()
  })

  /** Requests with a key. They come from an extension instead of a page, carry no cookie, and get no further than this. */
  const narrow = Router().use(uploads, carry)
  function door(req: Request, res: Response, next: NextFunction) {
    const key = req.headers.authorization?.match(/^Bearer ([\w-]{43})$/)?.[1]
    if (!key) return next()
    const row = db.prepare('SELECT u.*, c.session, c.id courier FROM couriers c JOIN sessions s ON s.hash = c.session JOIN users u ON u.id = c.user_id WHERE c.hash = ? AND s.expires > ? AND u.locked = 0 AND u.must_change = 0').get(sha(key), Date.now()) as any
    if (!row) throw new HttpError(401, 'This key doesn’t work anymore.')
    if (!OPEN.some(([m, p]) => m === req.method && p.test(req.path))) throw new HttpError(403, 'This key is only for sending something to a chat.')
    if (!hub.welcome(row.id)) throw new HttpError(503, 'VoidSync is closed right now.')
    db.prepare('UPDATE couriers SET used = ? WHERE id = ?').run(Date.now(), row.courier)
    req.user = toMe(row); req.sessionHash = row.session
    narrow(req, res, (e?: unknown) => next(e ?? new HttpError(404, 'There’s nothing at this address.')))
  }
  return { door, router: Router().use(keys, carry) }
}
