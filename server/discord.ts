/** Linking a Discord account: banner, picture, and which friends from there are here too. People are told what's kept in web/src/components/DiscordData.tsx, so change both together. */
import { randomBytes } from 'node:crypto'
import { Router, type Request } from 'express'
import { z } from 'zod'
import { tx, type DB } from './db.ts'
import { HttpError, parse, rateLimiter } from './http.ts'
import type { Hub } from './hub.ts'
import { fetchImage, passOn } from './image.ts'
import { findUser, toMe } from './users.ts'
import type { Me } from '../shared/types.ts'

const API = 'https://discord.com/api'
const HOUR = 3600_000
/** Discord only gives it to apps it granted access to its Social SDK, see the admin panel. */
const FRIENDS = 'relationships.read'
export const discordReady = () => !!(process.env.DISCORD_CLIENT_ID && process.env.DISCORD_CLIENT_SECRET)
class Revoked extends Error {}

async function call(path: string, init: RequestInit) {
  let res: Response
  try { res = await fetch(API + path, { ...init, signal: AbortSignal.timeout(12_000) }) } catch { throw new HttpError(502, 'Can’t reach Discord right now.') }
  const body: any = await res.json().catch(() => null)
  if (body?.error === 'invalid_grant') throw new Revoked()
  if (!res.ok) {
    console.warn(`[Discord] HTTP ${res.status} from ${path}`, body?.error ?? '')
    throw new HttpError(502, 'Discord refused the request.')
  }
  return body
}
export const form = (path: string, fields: Record<string, string>) => call(path, {
  method: 'POST', body: new URLSearchParams({ client_id: process.env.DISCORD_CLIENT_ID!, client_secret: process.env.DISCORD_CLIENT_SECRET!, ...fields }),
})
const profile = z.object({
  id: z.string().regex(/^\d{5,25}$/), username: z.string(), global_name: z.string().nullish(),
  banner: z.string().regex(/^\w{10,60}$/).nullish().catch(null), avatar: z.string().regex(/^\w{10,60}$/).nullish().catch(null), accent_color: z.number().int().min(0).max(0xffffff).nullish().catch(null),
})
export async function whoIs(tokens: any, ask: boolean) {
  const as = { headers: { Authorization: `Bearer ${tokens.access_token}` } }, may = String(tokens.scope ?? '').split(' ').includes(FRIENDS)
  // Null if it's turned off here, we may not see them, or can't right now. 1 is a friend, the others are requests and blocks.
  const friends = may && ask ? z.array(z.object({ id: z.string(), type: z.number() })).nullable().catch(null).parse(await call('/v10/users/@me/relationships', as).catch(() => null))?.filter(f => f.type === 1).map(f => f.id) ?? null : null
  return { ...profile.parse(await call('/v10/users/@me', as)), refresh: String(tokens.refresh_token), may, friends }
}

export function discord(db: DB, hub: Hub, changed: (me: Me) => void, askFriends: () => boolean) {
  const r = Router()
  const limit = rateLimiter(20, HOUR, 'Too many attempts. Try again in an hour.')
  const limitPicture = rateLimiter(20, HOUR, 'That’s a lot of tries. Take a break and try again in an hour.')
  const states = new Map<string, { session: string; expires: number }>()
  const redirect = (req: Request) => `${(process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '')}/api/discord/callback`
  const palsOf = (id: number) => (db.prepare('SELECT other id FROM discord_pals WHERE user_id = ?1 UNION SELECT user_id FROM discord_pals WHERE other = ?1').all(id) as any[]).map(p => p.id as number)
  /** Keeps which friends from Discord are here too. The rest of the list is forgotten at once. The newest list of the two counts. */
  function meet(id: number, friends: string[]) {
    const before = palsOf(id), now = (db.prepare('SELECT id FROM users WHERE id != ? AND discord_id IN (SELECT value FROM json_each(?))').all(id, JSON.stringify(friends)) as any[]).map(u => u.id as number)
    const differ = [...before.filter(x => !now.includes(x)), ...now.filter(x => !before.includes(x))]
    if (!differ.length) return
    tx(db, () => {
      db.prepare('DELETE FROM discord_pals WHERE user_id = ?1 OR other = ?1').run(id)
      for (const other of now) db.prepare('INSERT INTO discord_pals VALUES (?, ?)').run(id, other)
    })
    hub.send([id, ...differ], { t: 'social', only: 'chats' })
  }

  function store(id: number, p: Awaited<ReturnType<typeof whoIs>>) {
    const was = findUser(db, id)
    db.prepare('UPDATE users SET discord_id = ?, discord_name = ?, discord_banner = ?, discord_avatar = ?, discord_accent = ?, discord_refresh = ?, discord_synced = ?, discord_friends = ? WHERE id = ?')
      .run(p.id, p.global_name || p.username, p.banner ?? null, p.avatar ?? null, p.accent_color ?? null, p.refresh, Date.now(), p.may ? 1 : 0, id)
    const now = findUser(db, id)
    if (['discord_name', 'discord_banner', 'discord_accent'].some(k => now[k] !== was[k])) changed(toMe(now))
    if (p.friends) meet(id, p.friends)
  }
  function unlink(id: number) {
    db.prepare('UPDATE users SET discord_id = NULL, discord_name = NULL, discord_banner = NULL, discord_avatar = NULL, discord_accent = NULL, discord_refresh = NULL, discord_friends = 0 WHERE id = ?').run(id)
    changed(toMe(findUser(db, id)))
    meet(id, [])
  }

  r.post('/discord/link', (req, res) => {
    if (!discordReady()) throw new HttpError(503, 'Discord isn’t set up on this server yet.')
    limit(String(req.user.id))
    for (const [k, s] of states) if (s.expires < Date.now()) states.delete(k)
    const state = randomBytes(24).toString('base64url')
    states.set(state, { session: req.sessionHash, expires: Date.now() + 10 * 60_000 })
    res.json({ url: `https://discord.com/oauth2/authorize?${new URLSearchParams({ response_type: 'code', client_id: process.env.DISCORD_CLIENT_ID!, scope: askFriends() ? `identify ${FRIENDS}` : 'identify', state, redirect_uri: redirect(req) })}` })
  })

  // Discord sends the browser back here. Whatever happens, it ends up on the canvas with a result to show.
  r.get('/discord/callback', async (req, res) => {
    const { code, state } = req.query
    const known = states.get(String(state))
    states.delete(String(state))
    const back = (result: string) => res.redirect(303, `/?discord=${result}`)
    if (known?.session !== req.sessionHash || known.expires < Date.now()) return back('expired')
    if (typeof code !== 'string') return back('cancelled')
    try {
      const p = await whoIs(await form('/oauth2/token', { grant_type: 'authorization_code', code, redirect_uri: redirect(req) }), askFriends())
      if (db.prepare('SELECT 1 FROM users WHERE discord_id = ? AND id != ?').get(p.id, req.user.id)) return back('taken')
      store(req.user.id, p)
      hub.send([req.user.id], { t: 'social', only: 'chats' })
      back('linked')
    } catch (e) {
      console.warn('[Discord] Linking failed:', (e as Error).message || 'the code was refused')
      back('failed')
    }
  })

  r.delete('/discord', (req, res) => {
    const token = findUser(db, req.user.id).discord_refresh
    unlink(req.user.id)
    if (token && discordReady()) void form('/oauth2/token/revoke', { token }).catch(() => {})
    res.status(204).end()
  })

  r.get('/users/:id/banner', async (req, res) => {
    const u = findUser(db, parse(z.coerce.number().int().positive(), req.params.id))
    if (!u?.discord_banner) throw new HttpError(404, 'There’s no banner here.')
    const kind = u.discord_banner.startsWith('a_') ? 'gif' : 'webp'
    const img = await fetchImage('Discord', 'https://cdn.discordapp.com', `https://cdn.discordapp.com/banners/${u.discord_id}/${u.discord_banner}.${kind}?size=600`)
    res.set({ 'Content-Type': img.type, 'Cache-Control': 'private, max-age=604800, immutable' })
    await passOn(img.body, res)
  })

  /** Your own Discord picture, for choosing it as yours here. It's asked for anew, as it may have changed since. */
  r.get('/discord/avatar', async (req, res) => {
    limitPicture(String(req.user.id))
    const before = findUser(db, req.user.id)
    if (before.discord_id === null) throw new HttpError(404, 'Link Discord first.')
    if (discordReady() && before.discord_synced < Date.now() - 60_000) await refresh(before.id).catch(() => {})
    const u = findUser(db, req.user.id)
    if (u.discord_id === null) throw new HttpError(409, 'Discord ended the link. Link it again to use your picture.')
    if (!u.discord_avatar) throw new HttpError(404, 'Your Discord account has no picture of its own.')
    const kind = u.discord_avatar.startsWith('a_') ? 'gif' : 'png'
    const img = await fetchImage('Discord', 'https://cdn.discordapp.com', `https://cdn.discordapp.com/avatars/${u.discord_id}/${u.discord_avatar}.${kind}?size=512`)
    res.set({ 'Content-Type': img.type, 'Cache-Control': 'no-store' })
    await passOn(img.body, res)
  })

  /** One at a time per person: a refresh token works only once, and using it twice would end the link. */
  const refreshing = new Map<number, Promise<void>>()
  function refresh(id: number) {
    const job = refreshing.get(id) ?? renew(id).finally(() => refreshing.delete(id))
    refreshing.set(id, job)
    return job
  }
  async function renew(id: number) {
    const u = findUser(db, id)
    if (!u?.discord_refresh) return
    try {
      const tokens = await form('/oauth2/token', { grant_type: 'refresh_token', refresh_token: u.discord_refresh })
      // The old token is spent, so keep the new one even if the next step fails.
      db.prepare('UPDATE users SET discord_refresh = ?, discord_synced = ? WHERE id = ? AND discord_id IS NOT NULL').run(String(tokens.refresh_token), Date.now(), id)
      const p = await whoIs(tokens, askFriends())
      if (findUser(db, id)?.discord_id === p.id) store(id, p)
    } catch (e) { if (e instanceof Revoked && findUser(db, id)?.discord_refresh === u.discord_refresh) unlink(id); else throw e }
  }
  /** Picks up new banners and names while people are online. */
  async function sync() {
    if (!discordReady()) return
    const due = db.prepare('SELECT id FROM users WHERE discord_id IS NOT NULL AND discord_synced < ?').all(Date.now() - HOUR) as any[]
    for (const u of due.filter(u => hub.online(u.id))) await refresh(u.id).catch(() => {})
  }
  setInterval(() => void sync(), 5 * 60_000).unref()
  return { router: r, sync, store }
}
