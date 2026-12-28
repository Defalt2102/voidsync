/**
 * Taking over an anime list from MyAnimeList. People sign in on MyAnimeList's own page, in a small window. With the pass that gives, the server reads
 * their list once and forgets the pass: nothing of the sign-in is stored. MyAnimeList's API answers no browsers, which is why it goes through here.
 * The app it takes is the owner's. Its client ID is entered in the admin panel and isn't a secret.
 */
import { randomBytes } from 'node:crypto'
import { Router, type Request } from 'express'
import { z } from 'zod'
import type { DB } from './db.ts'
import { HttpError, parse, rateLimiter } from './http.ts'
import type { Hub } from './hub.ts'
import type { MalShow } from '../shared/types.ts'

const SITE = 'https://myanimelist.net/v1/oauth2', LIST = 'https://api.myanimelist.net/v2/users/@me/animelist'
const SOON = 10 * 60_000, PAGE = 1000, PAGES = 10
const page = z.object({
  data: z.array(z.object({ node: z.object({ id: z.number().int().positive(), title: z.string() }), list_status: z.object({ status: z.string(), num_episodes_watched: z.number().int().min(0).catch(0), updated_at: z.string().catch('') }).optional() })),
  paging: z.object({ next: z.string().optional() }).optional(),
})

export function mal(db: DB, hub: Hub, changed: () => void, get: typeof fetch = fetch) {
  const r = Router(), limit = rateLimiter(15, 3600_000, 'Too many attempts. Try again in an hour.')
  let client: string | null = (db.prepare("SELECT value FROM settings WHERE key = 'mal'").get() as any)?.value ?? null
  const states = new Map<string, { session: string; verifier: string; expires: number }>(), lists = new Map<string, { shows: MalShow[]; expires: number }>()
  const back = (req: Request) => `${(process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '')}/api/mal/callback`
  const tidy = () => { for (const m of [states, lists]) for (const [k, v] of m) if (v.expires < Date.now()) m.delete(k) }

  async function ask(url: string, init: RequestInit): Promise<any> {
    const res = await get(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(20_000) }), body = await res.json().catch(() => null) as any
    if (!res.ok) throw new Error(`HTTP ${res.status} ${typeof body?.error === 'string' ? body.error.slice(0, 60) : ''}`.trim())
    return body
  }
  async function read(token: string): Promise<MalShow[]> {
    const out: MalShow[] = []
    for (let i = 0; i < PAGES; i++) {
      // Without `nsfw`, it leaves out more than what's for adults. Those are sorted out when AniList is asked, see web/src/lib/mal.ts.
      const p = page.parse(await ask(`${LIST}?${new URLSearchParams({ fields: 'list_status', limit: String(PAGE), offset: String(i * PAGE), nsfw: 'true' })}`, { headers: { Authorization: `Bearer ${token}` } }))
      for (const { node, list_status: s } of p.data) if (s) out.push({ id: node.id, title: node.title.slice(0, 200), status: s.status, episode: Math.min(10_000, s.num_episodes_watched), at: Math.min(Date.now(), Date.parse(s.updated_at) || 0) })
      if (!p.paging?.next) break
    }
    return out
  }

  r.get('/admin/mal', (req, res) => { res.json({ client, back: back(req) }) })
  r.put('/admin/mal', (req, res) => {
    const { client: next } = parse(z.object({ client: z.string().trim().regex(/^[0-9a-f]{32}$/i, 'A client ID has 32 letters and digits. It’s on your app’s page at MyAnimeList.').nullable() }), req.body)
    client = next
    if (client === null) db.prepare("DELETE FROM settings WHERE key = 'mal'").run()
    else db.prepare("INSERT OR REPLACE INTO settings VALUES ('mal', ?)").run(client)
    hub.all({ t: 'mal', on: !!client }); changed()
    res.status(204).end()
  })

  r.post('/mal/start', (req, res) => {
    if (!client) throw new HttpError(503, 'MyAnimeList isn’t set up on this server yet.')
    limit(String(req.user.id)); tidy()
    // MyAnimeList only knows the plain kind of challenge, which is the verifier itself.
    const state = randomBytes(24).toString('base64url'), verifier = randomBytes(48).toString('base64url')
    lists.delete(req.sessionHash)
    states.set(state, { session: req.sessionHash, verifier, expires: Date.now() + SOON })
    res.json({ url: `${SITE}/authorize?${new URLSearchParams({ response_type: 'code', client_id: client, state, code_challenge: verifier, code_challenge_method: 'plain', redirect_uri: back(req) })}` })
  })
  // MyAnimeList sends the small window back here. It then tells the page that opened it, see web/public/mal.js.
  r.get('/mal/callback', async (req, res) => {
    const { code, state } = req.query, known = states.get(String(state)), end = (result: string) => res.redirect(303, `/mal.html?${result}`)
    states.delete(String(state))
    if (known?.session !== req.sessionHash || known.expires < Date.now() || !client) return end('expired')
    if (typeof code !== 'string') return end('cancelled')
    try {
      const pass = await ask(`${SITE}/token`, { method: 'POST', body: new URLSearchParams({ client_id: client, grant_type: 'authorization_code', code, code_verifier: known.verifier, redirect_uri: back(req) }) })
      lists.set(req.sessionHash, { shows: await read(String(pass.access_token)), expires: Date.now() + SOON })
      // They know about it now, so the popup that tells people doesn't come. See pitch.ts.
      db.prepare('UPDATE users SET mal_told = ? WHERE id = ?').run(Date.now(), req.user.id)
      end('ready')
    } catch (e) {
      console.warn('[MyAnimeList] Reading a list failed:', (e as Error).message.slice(0, 300))
      end(/invalid_client|HTTP 401/.test((e as Error).message) ? 'refused' : 'failed')
    }
  })
  r.get('/mal/list', (req, res) => {
    tidy()
    const got = lists.get(req.sessionHash)
    if (!got) throw new HttpError(404, 'Your list isn’t here anymore. Sign in to MyAnimeList again.')
    lists.delete(req.sessionHash)
    res.json(got.shows)
  })
  return { router: r, on: () => !!client }
}
