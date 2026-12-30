/** VoidMonitor: a private address an admin turns on, where Claude asks how VoidSync and Voidlink are doing and who's here. It speaks MCP, answers only that one question and changes nothing. Whoever has the address can ask, so it holds a long key. */
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { Router, type NextFunction, type Request, type Response } from 'express'
import { z } from 'zod'
import type { DB } from './db.ts'
import { HttpError, parse, rateLimiter } from './http.ts'
import type { Hub } from './hub.ts'
import { ELSEWHERE, findUser } from './users.ts'

/** Public totals of the sister project. A fixed address, see docs/outside.md. */
const VOIDLINK = 'https://nuggetguild.com/v1/stats'
const MINUTE = 60_000, KEPT = 24 * 60, SPOKEN = ['2025-11-25', '2025-06-18', '2025-03-26']
const TOOL = { name: 'status', title: 'Status of VoidSync and Voidlink', description: 'Whether VoidSync and Voidlink are up, their numbers, who is on VoidSync right now, how many are on Voidlink, and the last 24 hours.', inputSchema: { type: 'object', properties: {}, additionalProperties: false }, annotations: { readOnlyHint: true, openWorldHint: false } }
const Totals = z.object({ data: z.object({ users: z.number(), apps: z.number(), commands: z.number(), event_listeners: z.number(), executions_last_month: z.number(), /** Older versions of Voidlink don't say. */ online: z.number().optional() }) })
type Look = { at: number; up: boolean; ms: number | null; error: string | null; totals: z.infer<typeof Totals>['data'] | null }

export function monitor(db: DB, hub: Hub, o: { version: () => string | null; closed: () => string | null; changed: () => void; voidlink?: string }) {
  const started = Date.now()
  let key: string | null = (db.prepare("SELECT value FROM settings WHERE key = 'monitor'").get() as any)?.value ?? null
  let look: Look | null = null, asking: Promise<Look> | null = null
  /** One a minute: when, people on VoidSync, people on Voidlink, how long Voidlink took. Null is unknown, or down for the last one. */
  const past: [number, number, number | null, number | null][] = []

  /** How Voidlink is doing, asked at most every 20 seconds no matter who wants to know. */
  function voidlink(): Promise<Look> {
    if (look && Date.now() - look.at < 20_000) return Promise.resolve(look)
    return asking ??= (async () => {
      const at = Date.now()
      try {
        const r = await fetch(o.voidlink ?? VOIDLINK, { redirect: 'error', signal: AbortSignal.timeout(8000) })
        if (!r.ok) { await r.body?.cancel(); return look = { at, up: false, ms: null, error: `Answered with error ${r.status}`, totals: null } }
        const body = Totals.safeParse(await r.json().catch(() => null))
        return look = body.success ? { at, up: true, ms: Date.now() - at, error: null, totals: body.data.data } : { at, up: false, ms: null, error: 'Answered with something unexpected', totals: null }
      } catch (e) { return look = { at, up: false, ms: null, error: (e as Error).name === 'TimeoutError' ? 'No answer within 8 seconds' : 'Can’t be reached', totals: null } }
      finally { asking = null }
    })()
  }
  async function note() {
    if (!key) return
    const v = await voidlink()
    past.push([Date.now(), hub.here().length, v.totals?.online ?? null, v.ms])
    if (past.length > KEPT) past.shift()
  }
  const timer = setInterval(() => void note(), MINUTE)
  timer.unref()

  async function status() {
    const v = await voidlink(), t = v.totals
    const online = hub.here().flatMap(id => { const u = findUser(db, id); return u ? [{ name: u.display_name as string, username: u.username as string, ...hub.visit(id) }] : [] }).sort((a, b) => a.since - b.since)
    // Every fifth minute is enough for a chart, but a failed one is always worth showing.
    const history = past.filter((p, i) => (past.length - 1 - i) % 5 === 0 || p[3] === null)
    return {
      at: Date.now(),
      voidsync: { version: o.version(), started, maintenance: o.closed(), accounts: (db.prepare('SELECT count(*) n FROM users WHERE username != ?').get(ELSEWHERE) as any).n as number, online },
      voidlink: { up: v.up, ms: v.ms, checked: v.at, error: v.error, online: t?.online ?? null, totals: t && { users: t.users, apps: t.apps, commands: t.commands, listeners: t.event_listeners, runs: t.executions_last_month } },
      history,
    }
  }

  const limit = rateLimiter(120, MINUTE, 'Too many questions at once. Wait a minute.')
  const right = (given: unknown) => typeof given === 'string' && !!key && given.length === key.length && timingSafeEqual(Buffer.from(given), Buffer.from(key))
  /** Stands before the checks for sign-ins and maintenance: the key is all that counts here. */
  const door = Router()
  door.all('/monitor/:key/mcp', async (req: Request, res: Response, next: NextFunction) => {
    // The same as for an address that doesn't exist.
    if (!/^[\w-]{43}$/.test(String(req.params.key)) || !right(req.params.key)) return next(new HttpError(404, 'There’s nothing here.'))
    res.set('Cache-Control', 'no-store')
    // It never has anything to say by itself, and no sessions to end.
    if (req.method !== 'POST') return void res.set('Allow', 'POST').status(405).end()
    limit('monitor')
    const m = req.body as { id?: unknown; method?: unknown; params?: any } | undefined
    if (!m || Array.isArray(m) || typeof m.method !== 'string') return void res.status(400).json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid request' } })
    if (m.id === undefined) return void res.status(202).end()
    const say = (result: unknown) => void res.json({ jsonrpc: '2.0', id: m.id, result }), no = (code: number, message: string) => void res.json({ jsonrpc: '2.0', id: m.id, error: { code, message } })
    if (m.method === 'initialize') return say({ protocolVersion: SPOKEN.includes(m.params?.protocolVersion) ? m.params.protocolVersion : SPOKEN[1], capabilities: { tools: {} }, serverInfo: { name: 'VoidMonitor', version: o.version() ?? '0' } })
    if (m.method === 'ping') return say({})
    if (m.method === 'tools/list') return say({ tools: [TOOL] })
    if (m.method === 'tools/call') return m.params?.name === TOOL.name ? say({ content: [{ type: 'text', text: JSON.stringify(await status()) }] }) : no(-32602, 'Unknown tool')
    no(-32601, 'Method not found')
  })

  /** Under /admin, which only admins get to, see admin.ts. Turning it on again makes a new address, and the old one stops working. */
  const router = Router()
  router.put('/admin/monitor', (req, res) => {
    const { on } = parse(z.object({ on: z.boolean() }), req.body)
    key = on ? randomBytes(32).toString('base64url') : null
    if (key) { db.prepare("INSERT OR REPLACE INTO settings VALUES ('monitor', ?)").run(key); if (!past.length) void note() }
    else { db.prepare("DELETE FROM settings WHERE key = 'monitor'").run(); past.length = 0 }
    o.changed()
    res.status(204).end()
  })
  return { door, router, /** Where it is, for admins. */ path: () => key && `/api/monitor/${key}/mcp`, stop: () => clearInterval(timer) }
}
