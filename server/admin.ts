/** What admins can do: reset passwords, lock accounts, close VoidSync for maintenance. Who is one is decided by link-admin.ts. */
import { randomInt } from 'node:crypto'
import { Router, type NextFunction, type Request, type Response } from 'express'
import { z } from 'zod'
import { hashPassword, sessionFrom } from './auth.ts'
import { tx, type DB } from './db.ts'
import { discordReady } from './discord.ts'
import { HttpError, parse } from './http.ts'
import type { Hub } from './hub.ts'
import { ELSEWHERE, findUser, toMe, toUser } from './users.ts'
import type { AdminView, DesktopView, IssuesView } from '../shared/types.ts'

const DEFAULT = 'VoidSync is being worked on. It’ll be back soon.'
// Without letters that look alike.
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789'
const temporary = () => Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join('')).join('-')

export function admin(db: DB, hub: Hub) {
  const saved = db.prepare("SELECT value FROM settings WHERE key = 'maintenance'").get() as any
  /** The message people see while VoidSync is closed, or null. */
  let closed: string | null = saved?.value ?? null
  /** Set by app.ts: whether YouTube takes a key. Null if it can't be reached. */
  const hooks = { works: async (_key: string): Promise<boolean | null> => null, /** See desktop.ts. */ desktop: (): DesktopView => ({ on: false, version: null, trouble: null }), /** See issues.ts. */ issues: (): IssuesView => ({ on: false, slug: null, repo: '', trouble: null }), /** See monitor.ts. */ monitor: (): string | null => null }
  /** Finds songs for people without the companion, see songs.ts. Only the server ever uses it. */
  let youtube: string | null = (db.prepare("SELECT value FROM settings WHERE key = 'youtube'").get() as any)?.value ?? null
  let spotify: string | null = (db.prepare("SELECT value FROM settings WHERE key = 'spotify'").get() as any)?.value ?? null
  /** Discord lets the owner's app read friends lists, which it has to be asked for. Only the owner can know. */
  let discordFriends = !!db.prepare("SELECT 1 FROM settings WHERE key = 'discord-friends'").get()
  const admins = () => (db.prepare('SELECT id FROM users WHERE admin = 1').all() as any[]).map(r => r.id as number)
  const changed = () => hub.send(admins(), { t: 'admin' })

  hub.welcome = id => closed === null || !!findUser(db, id)?.admin

  /** Closed means closed for everyone but admins. Signing in stays open, or no admin could get back in. */
  const gate = (req: Request, _res: Response, next: NextFunction) => {
    if (closed !== null && !['/auth/login', '/auth/logout'].includes(req.path) && !sessionFrom(db, req.headers.cookie)?.user.admin) throw new HttpError(503, closed)
    next()
  }

  // Someone linked by link-admin.ts, which is a program of its own, sees it right away.
  const version = () => (db.prepare('PRAGMA data_version').get() as any).data_version
  let last = version()
  const look = setInterval(() => {
    if (last === (last = version())) return
    for (const id of hub.here()) { const row = findUser(db, id); if (row) hub.send([id], { t: 'me', me: toMe(row) }) }
  }, 2000)
  look.unref()

  const router = Router()
  router.use('/admin', (req, _res, next) => { if (!req.user.admin) throw new HttpError(403, 'Only admins can do this.'); next() })
  const target = (req: Request) => {
    const row = findUser(db, Number(req.params.id))
    if (!row) throw new HttpError(404, 'That account doesn’t exist.')
    if (row.admin) throw new HttpError(403, 'Admin accounts can’t be changed here.')
    return row
  }
  const signOut = (id: number, why: string) => { db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id); hub.dropUser(id, why) }

  router.get('/admin', (_req, res) => {
    const users = (db.prepare('SELECT * FROM users WHERE username != ? ORDER BY display_name COLLATE NOCASE').all(ELSEWHERE) as any[]).map(r => ({ ...toUser(r), created: r.created, admin: !!r.admin, locked: !!r.locked, waiting: !!r.must_change }))
    res.json({ users, maintenance: closed, spotify, youtube: !!youtube, desktop: hooks.desktop(), issues: hooks.issues(), monitor: hooks.monitor(), discordFriends: discordReady() ? discordFriends : null } satisfies AdminView)
  })
  router.post('/admin/users/:id/password', async (req, res) => {
    const { id } = target(req), password = temporary(), pass = await hashPassword(password)
    tx(db, () => { target(req); db.prepare('UPDATE users SET pass = ?, must_change = 1 WHERE id = ?').run(pass, id) })
    signOut(id, 'Your password was reset. Ask the person who runs this VoidSync for the new one.')
    changed()
    res.json({ password })
  })
  router.put('/admin/users/:id/lock', (req, res) => {
    const { on } = parse(z.object({ on: z.boolean() }), req.body), { id } = target(req)
    db.prepare('UPDATE users SET locked = ? WHERE id = ?').run(on ? 1 : 0, id)
    if (on) signOut(id, 'Your account was locked.')
    changed()
    res.status(204).end()
  })
  // Not a secret: browsers show it to Spotify when someone links their account.
  router.put('/admin/spotify', (req, res) => {
    const { client } = parse(z.object({ client: z.string().trim().regex(/^[0-9a-f]{32}$/i, 'A client ID has 32 letters and digits. It’s on your app’s page in the Spotify dashboard.').nullable() }), req.body)
    spotify = client
    if (client === null) db.prepare("DELETE FROM settings WHERE key = 'spotify'").run()
    else db.prepare("INSERT OR REPLACE INTO settings VALUES ('spotify', ?)").run(client)
    hub.all({ t: 'spotify', client })
    changed()
    res.status(204).end()
  })
  router.put('/admin/discord-friends', (req, res) => {
    discordFriends = parse(z.object({ on: z.boolean() }), req.body).on
    if (discordFriends) db.prepare("INSERT OR REPLACE INTO settings VALUES ('discord-friends', '1')").run()
    // Who knows whom on Discord isn't needed any more then. Turned on again, it's read anew.
    else db.exec("DELETE FROM settings WHERE key = 'discord-friends'; DELETE FROM discord_pals")
    hub.all({ t: 'discord-friends', on: discordFriends })
    hub.all({ t: 'social', only: 'chats' })
    changed()
    res.status(204).end()
  })
  router.put('/admin/youtube', async (req, res) => {
    const { key } = parse(z.object({ key: z.string().trim().regex(/^[\w-]{30,60}$/, 'That doesn’t look like an API key. It’s about 39 letters and digits, and begins with AIza.').nullable() }), req.body)
    if (key && await hooks.works(key) === false) throw new HttpError(400, 'YouTube doesn’t accept this key. Check that “YouTube Data API v3” is turned on for it.')
    youtube = key
    if (key === null) db.prepare("DELETE FROM settings WHERE key = 'youtube'").run()
    else db.prepare("INSERT OR REPLACE INTO settings VALUES ('youtube', ?)").run(key)
    hub.all({ t: 'songs', on: !!key })
    changed()
    res.status(204).end()
  })
  router.put('/admin/maintenance', (req, res) => {
    const { on, message } = parse(z.object({ on: z.boolean(), message: z.string().trim().max(200, 'Keep the message under 200 characters.').optional() }), req.body)
    closed = on ? message || DEFAULT : null
    if (closed === null) db.prepare("DELETE FROM settings WHERE key = 'maintenance'").run()
    else db.prepare("INSERT OR REPLACE INTO settings VALUES ('maintenance', ?)").run(closed)
    hub.all({ t: 'maintenance', message: closed })
    hub.clear()
    changed()
    res.status(204).end()
  })
  return { router, gate, changed, closed: () => closed, spotify: () => spotify, youtube: () => youtube, discordFriends: () => discordFriends && discordReady(), hooks, stop: () => clearInterval(look) }
}
