/**
 * A watchroom inside Discord. VoidSync's page opens there as an “Activity”: a frame that Discord's own proxy loads from this server.
 * Whoever opens it signs in with their Discord account, and everyone in the same channel lands in the same watchroom.
 * The page's side is web/src/components/InDiscord.tsx. Setting it up: docs/discord-activity.md.
 */
import { randomBytes, randomInt } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { Router, type Request, type Response } from 'express'
import { z } from 'zod'
import { EVERYONE } from '../shared/mentions.ts'
import { hashPassword } from './auth.ts'
import { tx, type DB } from './db.ts'
import { discordReady, form, whoIs } from './discord.ts'
import { Refused, type Line } from './gateway.ts'
import { HttpError, insideDiscord, parse, rateLimiter } from './http.ts'
import type { Hub } from './hub.ts'
import { newCode } from './joint.ts'
import { originOf } from './page.ts'
import { findUser, toMe } from './users.ts'

const MINUTE = 60_000
type Who = Awaited<ReturnType<typeof whoIs>>

/** Lets Discord, and nobody else, show the page in a frame. Only when it's asked for the way Discord does. */
export function framed(req: Request, res: Response) {
  const id = process.env.DISCORD_CLIENT_ID, csp = res.getHeader('Content-Security-Policy')
  if (!id || !/^\d+$/.test(id) || !req.query.frame_id || !req.query.instance_id || typeof csp !== 'string') return
  res.removeHeader('X-Frame-Options')
  res.setHeader('Content-Security-Policy', csp.replace("frame-ancestors 'none'", `frame-ancestors https://discord.com https://ptb.discord.com https://canary.discord.com https://${id}.discordsays.com`)
    // The player's address there, see YOUTUBE in web/src/lib/discordframe.ts.
    .replace('frame-src ', 'frame-src https://www.youtube.com '))
}

const roomOf = (db: DB, channel: string) => (db.prepare('SELECT room_id id FROM discord_rooms WHERE channel = ?').get(channel) as any)?.id as number | undefined
/** The one watchroom of a channel, made by whoever needs it first. */
export function channelRoom(db: DB, channel: string, name: unknown, me: number) {
  return roomOf(db, channel) ?? tx(db, () => {
    const { id } = db.prepare('INSERT INTO rooms (name, code, owner_id, created) VALUES (?, ?, ?, ?) RETURNING id').get(typeof name === 'string' && name ? `${name} on Discord`.slice(0, 60) : 'Watchroom on Discord', newCode(), me, Date.now()) as any
    db.prepare('INSERT INTO room_members VALUES (?, ?)').run(id, me)
    db.prepare('INSERT INTO discord_rooms VALUES (?, ?)').run(channel, id)
    return id as number
  })
}

export function discordRoom(db: DB, hub: Hub, line: Line, o: { enter: (req: Request, res: Response, userId: number) => void; store: (id: number, p: Who) => void; closed: () => string | null; joined: () => void }) {
  const door = Router(), router = Router()
  // Everyone arrives through Discord's proxy, so counting by address would count them all together.
  const limit = rateLimiter(120, MINUTE, 'A lot of people are coming in right now. Wait a moment and try again.'), limitNew = rateLimiter(60, 60 * MINUTE, 'Too many new accounts right now. Try again in an hour.'), limitRoom = rateLimiter(20, MINUTE, 'That’s a lot of tries. Wait a moment and try again.')
  /** People without an account here who are deciding whether to make one. */
  const asking = new Map<string, { who: Who; until: number }>()
  const known = (discord: string) => db.prepare('SELECT * FROM users WHERE discord_id = ?').get(discord) as any
  const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version as string

  /** Only for the page inside Discord: the cookie it gets shouldn't exist anywhere else. */
  const only = (req: Request) => { if (!insideDiscord(req.headers.origin)) throw new HttpError(403, 'This only works inside Discord.') }
  function letIn(req: Request, res: Response, row: any) {
    if (row.locked) throw new HttpError(403, 'This account is locked. Ask the person who runs this VoidSync.')
    if (o.closed() !== null && !row.admin) throw new HttpError(503, o.closed()!)
    o.enter(req, res, row.id)
    res.json({ me: toMe(findUser(db, row.id)) })
  }

  door.get('/discord/activity', (req, res) => {
    res.json({ client: discordReady() && line.on ? process.env.DISCORD_CLIENT_ID : null, home: (process.env.PUBLIC_URL || originOf(req.headers.host, req.secure, req.get('x-forwarded-proto'))).replace(/\/+$/, '') })
  })
  door.post('/discord/activity', async (req, res) => {
    only(req)
    if (!discordReady()) throw new HttpError(503, 'Discord isn’t set up on this server yet.')
    const { code } = parse(z.object({ code: z.string().min(1).max(200) }), req.body)
    limit('')
    let who: Who
    // Who it is comes from Discord itself, never from the page.
    try { who = await whoIs(await form('/oauth2/token', { grant_type: 'authorization_code', code }), false) } catch (e) { if (e instanceof HttpError) throw e; throw new HttpError(401, 'Discord didn’t confirm who you are. Try again.') }
    const row = known(who.id)
    // Linked already: that link and what it may see stay as they are.
    if (row) return letIn(req, res, row)
    for (const [k, a] of asking) if (a.until < Date.now()) asking.delete(k)
    const ticket = randomBytes(24).toString('base64url')
    asking.set(ticket, { who, until: Date.now() + 10 * MINUTE })
    res.json({ ticket, name: who.global_name || who.username })
  })
  door.post('/discord/activity/new', async (req, res) => {
    only(req)
    const { ticket } = parse(z.object({ ticket: z.string().max(100) }), req.body), a = asking.get(ticket)
    asking.delete(ticket)
    if (!a || a.until < Date.now()) throw new HttpError(410, 'That took too long. Try again.')
    if (o.closed() !== null) throw new HttpError(503, o.closed()!)
    limitNew('')
    // Nobody knows this password. They come in through Discord, and an admin can give them one for the website.
    const pass = await hashPassword(randomBytes(32).toString('hex')), { who } = a
    if (!known(who.id)) {
      const id = tx(db, () => (db.prepare('INSERT INTO users (username, display_name, hue, pass, created, seen_version, discord_offered) VALUES (?, ?, ?, ?, ?, ?, 1) RETURNING id')
        .get(freeName(who.username), (who.global_name || who.username).trim().slice(0, 32) || 'Someone', randomInt(360), pass, Date.now(), VERSION) as any).id as number)
      o.store(id, who)
      o.joined()
    }
    letIn(req, res, known(who.id))
  })
  /** Their name on Discord as a username here, with a number if it's taken. */
  function freeName(name: string) {
    const base = name.replace(/[^A-Za-z0-9_]/g, '_').slice(0, 16).padEnd(3, '_')
    for (let n = 1; ; n++) {
      const it = n === 1 ? base : `${base}${n}`
      if (it.toLowerCase() !== EVERYONE && !db.prepare('SELECT 1 FROM users WHERE username = ?').get(it)) return it
    }
  }

  /** Where someone has VoidSync open on Discord. It's Discord that says so, as a page could claim anything. */
  async function channelOf(instance: string, discord: string): Promise<string> {
    for (let n = 0; ; n++) {
      const it = await line.ask('GET', `/applications/${process.env.DISCORD_CLIENT_ID}/activity-instances/${instance}`).catch(e => { if (e instanceof Refused && e.final) return null; throw e })
      if (it?.users?.includes(discord) && /^\d+$/.test(it.location?.channel_id)) return it.location.channel_id
      // Someone who just came in may not be on Discord's list yet.
      if (n === 3) throw new HttpError(403, 'Discord doesn’t say that you’re in this channel. Close VoidSync there and open it again.')
      await new Promise(r => setTimeout(r, 700))
    }
  }
  router.post('/discord/activity/room', async (req, res) => {
    const { instance } = parse(z.object({ instance: z.string().regex(/^[\w-]{5,200}$/) }), req.body), me = req.user.id, discord = findUser(db, me).discord_id
    limitRoom(String(me))
    if (!discord) throw new HttpError(400, 'Link Discord first.')
    const channel = await channelOf(instance, discord)
    // The bot only knows channels of servers it's on.
    const id = roomOf(db, channel) ?? channelRoom(db, channel, await line.ask('GET', `/channels/${channel}`).then(c => c?.name, () => null), me)
    res.json(hub.adders.room(id, me))
  })
  return { door, router }
}
