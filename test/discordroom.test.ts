import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import { WebSocket, WebSocketServer } from 'ws'
import { createApp } from '../server/app.ts'

/** VoidSync inside Discord: who gets in, with which cookie, and into which watchroom. */
const INSIDE = 'https://42.discordsays.com', real = globalThis.fetch, gate = new WebSocketServer({ port: 0 })
process.env.DISCORD_CLIENT_ID = '42'; process.env.DISCORD_CLIENT_SECRET = 'x'
let app: ReturnType<typeof createApp>, base = '', present: string[] = [], revoked = 0
const names: Record<string, string> = { '70000501': 'ann.b', '70000502': 'ann-b', '70000503': 'cy' }
before(async () => {
  globalThis.fetch = (async (url: any, init: any) => {
    const u = String(url)
    if (!u.startsWith('https://discord.com/api')) return real(url, init)
    if (u.endsWith('/revoke')) { revoked++; return Response.json({}) }
    if (u.endsWith('/oauth2/token')) { const code = new URLSearchParams(String(init.body)).get('code')!; return names[code] ? Response.json({ access_token: code, refresh_token: `new-${code}`, scope: 'identify' }) : Response.json({ error: 'invalid_grant' }, { status: 400 }) }
    if (u.endsWith('/users/@me')) { const id = init.headers.Authorization.slice(7); return Response.json({ id, username: names[id], global_name: null }) }
    if (u.endsWith('/applications/42/activity-instances/i-1-gc-7-8')) return Response.json({ location: { channel_id: '8' }, users: present })
    if (u.endsWith('/channels/8')) return Response.json({ name: 'lounge' })
    return Response.json({ code: 0 }, { status: 404 })
  }) as typeof fetch
  app = createApp({ dbPath: ':memory:', demo: true, discordToken: 't', discordGateway: `ws://localhost:${(gate.address() as AddressInfo).port}` })
  await new Promise<void>(r => app.server.listen(0, r))
  base = `http://localhost:${(app.server.address() as AddressInfo).port}`
})
after(() => { globalThis.fetch = real; delete process.env.DISCORD_CLIENT_ID; delete process.env.DISCORD_CLIENT_SECRET; app.server.close(); gate.close() })

async function call(method: string, path: string, body?: unknown, o: { cookie?: string; origin?: string } = {}) {
  const res = await real(`${base}/api${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { origin: o.origin ?? INSIDE, ...(o.cookie && { cookie: o.cookie }), ...(body !== undefined && { 'content-type': 'application/json' }) } })
  const text = await res.text(), set = res.headers.getSetCookie()[0] ?? ''
  return { status: res.status, body: text ? JSON.parse(text) : null, set, cookie: set.split(';')[0] }
}
const join = async (code: string) => { const a = await call('POST', '/discord/activity', { code }); return a.body.ticket ? call('POST', '/discord/activity/new', { ticket: a.body.ticket }) : a }

test('signing in works only for the page inside Discord, and with Discord’s word for it', async () => {
  for (const origin of ['https://43.discordsays.com', 'https://evil.example', base]) assert.equal((await call('POST', '/discord/activity', { code: '70000501' }, { origin })).status, 403, origin)
  assert.equal((await call('POST', '/discord/activity', { code: 'nope' })).status, 401)
  assert.equal((await call('POST', '/discord/activity/new', { ticket: 'nope' })).status, 410)
})

test('someone new is asked first, then comes back to the same account', async () => {
  const users = () => (app.db.prepare('SELECT count(*) n FROM users WHERE discord_id IS NOT NULL').get() as any).n
  const a = await call('POST', '/discord/activity', { code: '70000501' })
  assert.ok(a.body.ticket); assert.equal(a.set, ''); assert.equal(users(), 0)
  const b = await call('POST', '/discord/activity/new', { ticket: a.body.ticket })
  assert.equal(b.body.me.username, 'ann_b'); assert.equal(users(), 1)
  for (const part of ['HttpOnly', 'Secure', 'SameSite=None', 'Partitioned']) assert.ok(b.set.includes(part), part)
  assert.equal((await call('POST', '/discord/activity/new', { ticket: a.body.ticket })).status, 410)
  assert.equal((await call('GET', '/me', undefined, { cookie: b.cookie })).body.id, b.body.me.id)
  // The same name with other signs in it.
  assert.equal((await join('70000502')).body.me.username, 'ann_b2')
  const again = await call('POST', '/discord/activity', { code: '70000501' }, { cookie: b.cookie })
  assert.equal(again.body.me.id, b.body.me.id); assert.equal(users(), 2)
  assert.equal((await call('GET', '/me', undefined, { cookie: b.cookie })).body, null)
})

test('a link made on the website stays as it is, and locked accounts stay out', async () => {
  app.db.prepare("INSERT INTO users (username, display_name, hue, pass, created, discord_id, discord_name, discord_refresh, discord_friends) VALUES ('cyrus', 'Cyrus', 1, 'x:y', 1, '70000503', 'cy', 'old', 1)").run()
  assert.equal((await join('70000503')).body.me.username, 'cyrus')
  assert.deepEqual({ ...app.db.prepare("SELECT discord_refresh r, discord_friends f FROM users WHERE username = 'cyrus'").get() as any }, { r: 'old', f: 1 })
  assert.equal(revoked, 0)
  app.db.prepare("UPDATE users SET locked = 1 WHERE username = 'cyrus'").run()
  const no = await call('POST', '/discord/activity', { code: '70000503' })
  assert.equal(no.status, 403); assert.equal(no.set, '')
})

test('one watchroom for each channel, for those Discord says are there', async () => {
  const a = await join('70000501'), b = await join('70000502'), go = (cookie: string, instance = 'i-1-gc-7-8') => call('POST', '/discord/activity/room', { instance }, { cookie })
  present = ['70000501']
  const [one, two] = await Promise.all([go(a.cookie), go(a.cookie)])
  assert.equal(one.body.name, 'lounge on Discord'); assert.equal(one.body.id, two.body.id)
  assert.equal((await go(b.cookie)).status, 403)
  assert.equal((await go(b.cookie, 'i-9-gc-7-8')).status, 403)
  assert.equal((await go(b.cookie, '../../users')).status, 400)
  present = ['70000501', '70000502']
  const c = await go(b.cookie)
  assert.equal(c.body.id, one.body.id); assert.equal(c.body.members.length, 2)
  assert.equal((app.db.prepare('SELECT count(*) n FROM rooms').get() as any).n, 1)
})

test('live updates arrive inside Discord, and nowhere else', async () => {
  const { cookie } = await join('70000501')
  const opens = (origin: string) => new Promise<boolean>(done => { const ws = new WebSocket(`${base.replace('http', 'ws')}/ws`, { headers: { cookie, origin } }); ws.on('open', () => { ws.close(); done(true) }); ws.on('error', () => done(false)) })
  assert.equal(await opens(INSIDE), true)
  assert.equal(await opens('https://43.discordsays.com'), false)
})

test('only Discord may show the page in a frame, and only when it asks like Discord does', async t => {
  const headers = async (q: string) => { const r = await real(`${base}/${q}`); return { csp: r.headers.get('content-security-policy')!, x: r.headers.get('x-frame-options') } }
  if ((await real(base)).status === 404) return t.skip('there’s no build')
  const plain = await headers(''), inside = await headers('?frame_id=1&instance_id=i-1')
  assert.ok(plain.csp.includes("frame-ancestors 'none'")); assert.ok(plain.x)
  assert.ok(/frame-ancestors https:\/\/discord\.com [^;]*https:\/\/42\.discordsays\.com/.test(inside.csp)); assert.ok(!inside.csp.includes('*.discordsays')); assert.equal(inside.x, null)
  assert.ok(!plain.csp.includes('https://www.youtube.com')); assert.ok(inside.csp.includes('frame-src https://www.youtube.com '))
})
