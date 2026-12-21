/** Linking a Discord account: banner, and suggestions of other people who linked theirs. */
import { randomBytes } from 'node:crypto'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { Router, type Request } from 'express'
import { z } from 'zod'
import type { DB } from './db.ts'
import { HttpError, parse, rateLimiter } from './http.ts'
import type { Hub } from './hub.ts'
import { fetchImage } from './sources/image.ts'
import { findUser, toMe } from './users.ts'
import type { Me } from '../shared/types.ts'

const API = 'https://discord.com/api'
const HOUR = 3600_000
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
const form = (path: string, fields: Record<string, string>) => call(path, {
  method: 'POST', body: new URLSearchParams({ client_id: process.env.DISCORD_CLIENT_ID!, client_secret: process.env.DISCORD_CLIENT_SECRET!, ...fields }),
})
const profile = z.object({
  id: z.string().regex(/^\d{5,25}$/), username: z.string(), global_name: z.string().nullish(),
  banner: z.string().regex(/^\w{10,60}$/).nullish().catch(null), accent_color: z.number().int().min(0).max(0xffffff).nullish().catch(null),
})
async function whoIs(tokens: any) {
  return { ...profile.parse(await call('/v10/users/@me', { headers: { Authorization: `Bearer ${tokens.access_token}` } })), refresh: String(tokens.refresh_token) }
}

export function discord(db: DB, hub: Hub, changed: (me: Me) => void) {
  const r = Router()
  const limit = rateLimiter(20, HOUR, 'Too many attempts. Try again in an hour.')
  const states = new Map<string, { session: string; expires: number }>()
  const redirect = (req: Request) => `${(process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '')}/api/discord/callback`
  /** Everyone's suggestions depend on who is linked. */
  const linkedChanged = () => hub.send((db.prepare('SELECT id FROM users WHERE discord_id IS NOT NULL').all() as any[]).map(u => u.id), { t: 'social' })

  function store(id: number, p: Awaited<ReturnType<typeof whoIs>>) {
    db.prepare('UPDATE users SET discord_id = ?, discord_name = ?, discord_banner = ?, discord_accent = ?, discord_refresh = ?, discord_synced = ? WHERE id = ?')
      .run(p.id, p.global_name || p.username, p.banner ?? null, p.accent_color ?? null, p.refresh, Date.now(), id)
    changed(toMe(findUser(db, id)))
  }
  function unlink(id: number) {
    db.prepare('UPDATE users SET discord_id = NULL, discord_name = NULL, discord_banner = NULL, discord_accent = NULL, discord_refresh = NULL WHERE id = ?').run(id)
    changed(toMe(findUser(db, id)))
    linkedChanged()
  }

  r.post('/discord/link', (req, res) => {
    if (!discordReady()) throw new HttpError(503, 'Discord isn’t set up on this server yet.')
    limit(String(req.user.id))
    for (const [k, s] of states) if (s.expires < Date.now()) states.delete(k)
    const state = randomBytes(24).toString('base64url')
    states.set(state, { session: req.sessionHash, expires: Date.now() + 10 * 60_000 })
    res.json({ url: `https://discord.com/oauth2/authorize?${new URLSearchParams({ response_type: 'code', client_id: process.env.DISCORD_CLIENT_ID!, scope: 'identify', state, redirect_uri: redirect(req) })}` })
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
      const p = await whoIs(await form('/oauth2/token', { grant_type: 'authorization_code', code, redirect_uri: redirect(req) }))
      if (db.prepare('SELECT 1 FROM users WHERE discord_id = ? AND id != ?').get(p.id, req.user.id)) return back('taken')
      store(req.user.id, p)
      linkedChanged()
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
    await pipeline(Readable.fromWeb(img.body as any), res).catch(() => {})
  })

  /** Picks up new banners and names while people are online. */
  async function sync() {
    if (!discordReady()) return
    const due = db.prepare('SELECT id, discord_refresh FROM users WHERE discord_id IS NOT NULL AND discord_synced < ?').all(Date.now() - HOUR) as any[]
    for (const u of due.filter(u => hub.online(u.id))) {
      try {
        const tokens = await form('/oauth2/token', { grant_type: 'refresh_token', refresh_token: u.discord_refresh })
        // The old token is spent, so keep the new one even if the next step fails.
        db.prepare('UPDATE users SET discord_refresh = ?, discord_synced = ? WHERE id = ? AND discord_id IS NOT NULL').run(String(tokens.refresh_token), Date.now(), u.id)
        const p = await whoIs(tokens)
        if (findUser(db, u.id)?.discord_id === p.id) store(u.id, p)
      } catch (e) { if (e instanceof Revoked && findUser(db, u.id)?.discord_refresh === u.discord_refresh) unlink(u.id) }
    }
  }
  setInterval(() => void sync(), 5 * 60_000).unref()
  return { router: r, sync }
}
