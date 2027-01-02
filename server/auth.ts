import { readFileSync } from 'node:fs'
import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { Router, type NextFunction, type Request, type Response } from 'express'
import { z } from 'zod'
import { BACKS, SKINS, MAX_BLUR, MAX_CLEAR, MAX_DIM } from '../shared/look.ts'
import { EVERYONE } from '../shared/mentions.ts'
import { readFlair, writeFlair } from '../shared/flair.ts'
import type { DB } from './db.ts'
import { HttpError, parse, rateLimiter } from './http.ts'
import { dayOfYear, toMe } from './users.ts'
import type { Me } from '../shared/types.ts'

const COOKIE = 'voidsync_session'
/** The same inside Discord, where a frame only keeps cookies of its own kind. */
const FRAMED = 'voidsync_discord'
const TTL = 30 * 24 * 3600_000
const scryptAsync = promisify(scrypt) as (p: string, s: Buffer, n: number) => Promise<Buffer>
const sha = (s: string) => createHash('sha256').update(s).digest('hex')

export async function hashPassword(password: string) {
  const salt = randomBytes(16)
  return `${salt.toString('hex')}:${(await scryptAsync(password, salt, 64)).toString('hex')}`
}
async function checkPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(':')
  return timingSafeEqual(await scryptAsync(password, Buffer.from(salt, 'hex'), 64), Buffer.from(hash, 'hex'))
}
/** Compared against when a username is unknown, so both cases take the same time. */
const decoy = hashPassword(randomBytes(12).toString('hex'))

function readCookie(header = '', name = COOKIE) {
  for (const part of header.split(';')) {
    const i = part.indexOf('=')
    if (part.slice(0, i).trim() === name) return part.slice(i + 1).trim()
  }
}

/** Finds the signed-in user behind a Cookie header. Used by both HTTP and WebSocket. */
export function sessionFrom(db: DB, cookieHeader?: string) {
  const own = readCookie(cookieHeader), token = own ?? readCookie(cookieHeader, FRAMED)
  if (!token) return null
  const hash = sha(token)
  const row = db.prepare(
    'SELECT u.*, s.expires FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.hash = ? AND s.expires > ? AND u.locked = 0',
  ).get(hash, Date.now()) as any
  return row ? { user: toMe(row), hash, token, expires: row.expires as number, framed: !own } : null
}

const credentials = z.object({
  username: z.string({ error: 'Enter a username.' }).trim()
    .regex(/^[A-Za-z0-9_]{3,20}$/, 'Usernames are 3 to 20 letters, numbers or underscores.'),
  password: z.string({ error: 'Enter a password.' })
    .min(8, 'Passwords need at least 8 characters.').max(200, 'That password is too long.'),
})
const picOf = z.object({ file: z.string().regex(/^[0-9a-f]{32}$/).nullable(), folder: z.union([z.literal('all'), z.number().int().positive(), z.string().regex(/^a\d{1,12}$/)]).nullable(), every: z.number().int().min(1).max(1440), blur: z.number().min(0).max(MAX_BLUR), dim: z.number().min(0).max(MAX_DIM) })
export const lookOf = z.object({ back: z.enum(BACKS), clear: z.number().min(0).max(MAX_CLEAR), round: z.number().min(0.2).max(2), text: z.number().min(0.8).max(1.5), calm: z.boolean(), skin: z.enum(SKINS).default('plain'), tint: z.tuple([z.number().min(0).max(360), z.number().min(0).max(2)]).nullable().default(null) , pic: picOf.nullable().default(null) })
const profile = z.object({
  displayName: z.string().trim().min(1, 'Your display name can’t be empty.').max(32, 'Keep your display name under 32 characters.').optional(),
  hue: z.number().int().min(0).max(359).optional(),
  theme: z.enum(['dark', 'light']).optional(),
  accent: z.number().int().min(0).max(359).optional(),
  look: lookOf.optional(),
  explicit: z.boolean().optional(),
  offered: z.boolean().optional(),
  mode: z.enum(['on', 'away', 'dnd']).optional(),
  status: z.string().trim().max(80, 'Keep your status under 80 characters.').optional(),
  statusUntil: z.number().int().max(8.64e15).nullable().optional(),
  birthday: dayOfYear.nullable().optional(),
  progress: z.boolean().optional(),
  bio: z.string().trim().max(300, 'Keep it under 300 characters.').optional(),
  view: z.enum(['canvas', 'app']).optional(),
  flair: z.string().max(200).transform(f => writeFlair(readFlair(f))).optional(),
  pronouns: z.string().trim().max(24, 'Keep your pronouns under 24 characters.').optional(),
  watching: z.boolean().optional(),
  seen: z.string().regex(/^\d{1,4}\.\d{1,4}\.\d{1,4}$/).optional(),
})

export function auth(db: DB, on: { signOut: (hash: string) => void; change: (me: Me, seenByOthers: 'look' | 'all' | null) => void; joined: () => void; closed: () => string | null }) {
  const router = Router()
  const limitLogin = rateLimiter(10, 15 * 60_000, 'Too many attempts. Wait 15 minutes and try again.')
  const limitRegister = rateLimiter(10, 3600_000, 'Too many new accounts from this address. Try again in an hour.')

  const setCookie = (req: Request, res: Response, token: string, framed = false) => framed
    ? res.cookie(FRAMED, token, { httpOnly: true, sameSite: 'none', secure: true, partitioned: true, maxAge: TTL, path: '/' })
    : res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge: TTL, path: '/' })

  function start(req: Request, res: Response, userId: number, framed = false) {
    const token = randomBytes(32).toString('base64url')
    db.prepare('DELETE FROM sessions WHERE expires < ?').run(Date.now())
    db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(sha(token), userId, Date.now() + TTL)
    setCookie(req, res, token, framed)
  }
  /** Signs someone in inside Discord. Whoever was signed in there before no longer is. */
  function enter(req: Request, res: Response, userId: number) {
    const s = sessionFrom(db, req.headers.cookie)
    if (s?.framed) { db.prepare('DELETE FROM sessions WHERE hash = ?').run(s.hash); on.signOut(s.hash) }
    start(req, res, userId, true)
  }

  const signedIn = (req: Request, res: Response, next: NextFunction) => {
    const s = sessionFrom(db, req.headers.cookie)
    if (!s) throw new HttpError(401, 'Sign in to continue.')
    // Sliding expiry: active people stay signed in.
    if (s.expires - Date.now() < TTL / 2) {
      db.prepare('UPDATE sessions SET expires = ? WHERE hash = ?').run(Date.now() + TTL, s.hash)
      setCookie(req, res, s.token, s.framed)
    }
    req.user = s.user
    req.sessionHash = s.hash
    next()
  }
  const requireUser = [signedIn, (req: Request, _res: Response, next: NextFunction) => {
    if (req.user.mustChange) throw new HttpError(403, 'Choose a new password first.')
    next()
  }]

  // Someone new has nothing to catch up on.
  const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version as string
  router.post('/auth/register', async (req, res) => {
    const { username, password } = parse(credentials, req.body)
    limitRegister(req.ip ?? '')
    const pass = await hashPassword(password)
    if (username.toLowerCase() === EVERYONE || db.prepare('SELECT 1 FROM users WHERE username = ?').get(username)) throw new HttpError(409, 'That username is taken.')
    const row = db.prepare(
      'INSERT INTO users (username, display_name, hue, pass, created, seen_version) VALUES (?, ?, ?, ?, ?, ?) RETURNING *',
    ).get(username, username, randomInt(360), pass, Date.now(), VERSION) as any
    start(req, res, row.id)
    on.joined()
    res.status(201).json(toMe(row))
  })

  router.post('/auth/login', async (req, res) => {
    const { username, password } = parse(z.object({ username: z.string().max(100), password: z.string().max(200) }), req.body)
    limitLogin(`${req.ip}|${username.toLowerCase()}`)
    const row = db.prepare('SELECT * FROM users WHERE username = ?').get(username.trim()) as any
    const ok = await checkPassword(password, row?.pass ?? (await decoy))
    if (!row || !ok) throw new HttpError(401, 'Username or password is wrong.')
    // Only said to someone who knows the password.
    if (row.locked) throw new HttpError(403, 'This account is locked. Ask the person who runs this VoidSync.')
    if (on.closed() !== null && !row.admin) throw new HttpError(503, on.closed()!)
    start(req, res, row.id)
    res.json(toMe(row))
  })

  router.post('/auth/logout', (req, res) => {
    const s = sessionFrom(db, req.headers.cookie)
    if (s) {
      db.prepare('DELETE FROM sessions WHERE hash = ?').run(s.hash)
      on.signOut(s.hash)
    }
    res.clearCookie(COOKIE, { path: '/' }).status(204).end()
  })

  // 200 with null rather than 401: being signed out is a normal state on first load.
  router.get('/me', (req, res) => { res.json(sessionFrom(db, req.headers.cookie)?.user ?? null) })

  /** Your own choice, which takes the current one, or after a reset: the temporary password is swapped for one nobody else knows. */
  router.post('/me/password', signedIn, async (req, res) => {
    const { password, current } = parse(credentials.pick({ password: true }).extend({ current: z.string().max(200).optional() }), req.body)
    limitLogin(`password|${req.user.id}`)
    const before = (db.prepare('SELECT pass FROM users WHERE id = ?').get(req.user.id) as any).pass
    if (!req.user.mustChange && !(await checkPassword(current ?? '', before))) throw new HttpError(403, 'That isn’t your current password.')
    if (await checkPassword(password, before)) throw new HttpError(400, `Choose a different password than the ${req.user.mustChange ? 'temporary' : 'current'} one.`)
    const pass = await hashPassword(password)
    // Unless it was reset once more in the meantime.
    const row = db.prepare('UPDATE users SET pass = ?, must_change = 0 WHERE id = ? AND pass = ? RETURNING *').get(pass, req.user.id, before) as any
    if (!row) throw new HttpError(409, 'Your password was just reset again. Sign in with the newest one.')
    // Everywhere else has to sign in again.
    for (const s of db.prepare('DELETE FROM sessions WHERE user_id = ? AND hash != ? RETURNING hash').all(req.user.id, req.sessionHash) as any[]) on.signOut(s.hash)
    on.joined()
    res.json(toMe(row))
  })

  router.patch('/me', requireUser, (req: Request, res: Response) => {
    const p = parse(profile, req.body)
    if (p.statusUntil && p.statusUntil <= Date.now()) throw new HttpError(400, 'That time is already over.')
    const m = { ...req.user, ...p }
    if (!m.status) m.statusUntil = null
    db.prepare('UPDATE users SET display_name = ?, hue = ?, theme = ?, accent = ?, look = ?, seen_version = ?, explicit = ?, mode = ?, status = ?, status_until = ?, bio = ?, watching = ?, discord_offered = ?, birthday = ?, progress = ?, view = ?, pronouns = ?, flair = ? WHERE id = ?').run(m.displayName, m.hue, m.theme, m.accent, JSON.stringify(m.look), m.seen, m.explicit ? 1 : 0, m.mode, m.status, m.statusUntil, m.bio, m.watching ? 1 : 0, m.offered ? 1 : 0, m.birthday, m.progress ? 1 : 0, m.view, m.pronouns, m.flair, m.id)
    const seen = Object.keys(p).filter(k => !['theme', 'accent', 'look', 'explicit', 'seen', 'offered', 'view'].includes(k))
    on.change(m, !seen.length ? null : seen.some(k => ['watching', 'birthday', 'progress'].includes(k)) ? 'all' : 'look')
    res.json(m)
  })

  return { router, requireUser, enter }
}
