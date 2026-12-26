import assert from 'node:assert/strict'
import { createDecipheriv, createECDH, createHmac, createPublicKey, verify } from 'node:crypto'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import { WebSocket } from 'ws'
import { createApp } from '../server/app.ts'
import { seal } from '../server/push.ts'

const { server, db, bell } = createApp({ dbPath: ':memory:', demo: true, trustProxy: true, pushService: /^http:\/\/localhost:\d+\// })
/** Stands in for a browser maker's service. */
const got: { path: string; headers: any; body: Buffer }[] = []
let answer = 201
const service = createServer((req, res) => { const parts: Buffer[] = []; req.on('data', d => parts.push(d)); req.on('end', () => { got.push({ path: req.url!, headers: req.headers, body: Buffer.concat(parts) }); res.writeHead(answer).end() }) })
let base = '', at = ''
before(async () => {
  await Promise.all([new Promise<void>(r => server.listen(0, r)), new Promise<void>(r => service.listen(0, r))])
  base = `http://localhost:${(server.address() as AddressInfo).port}`; at = `http://localhost:${(service.address() as AddressInfo).port}`
})
after(() => { for (const ws of sockets) ws.terminate(); for (const s of [server, service]) { s.close(); s.closeAllConnections() } })
const sockets: WebSocket[] = []
const wait = (ms = 120) => new Promise(r => setTimeout(r, ms))
/** For what arrives by itself, which takes longer on a busy machine. */
const until = async (there: () => boolean) => { for (let i = 0; i < 200 && !there(); i++) await wait(10) }

let people = 0
async function signUp(username: string) {
  let cookie = ''
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await fetch(`${base}/api${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'Content-Type': 'application/json', cookie, 'x-forwarded-for': `10.1.0.${people}`, origin: base } })
    const set = res.headers.get('set-cookie'); if (set) cookie = set.split(';')[0]
    const text = await res.text(); return { status: res.status, body: text ? JSON.parse(text) : null }
  }
  people++
  const r = await call('POST', '/auth/register', { username, password: 'correct horse' })
  const live = () => new Promise<{ ws: WebSocket; heard: any[] }>(ok => { const ws = new WebSocket(`${base.replace('http', 'ws')}/ws`, { headers: { cookie, origin: base } }), heard: any[] = []; sockets.push(ws); ws.on('message', m => heard.push(JSON.parse(String(m)))); ws.on('open', () => ok({ ws, heard })) })
  return { call, live, id: r.body.id as number, bell: async () => (await call('GET', '/notices')).body as any[] }
}
type Person = Awaited<ReturnType<typeof signUp>>
async function befriend(a: Person, b: Person, name: string) { await a.call('POST', '/friends', { username: name }); await b.call('POST', `/friends/${a.id}/accept`); return (await a.call('POST', '/conversations', { type: 'dm', userId: b.id })).body.id as number }

/** What a browser does with it. */
const hmac = (key: Buffer, data: Buffer) => createHmac('sha256', key).update(data).digest()
function browser() {
  const keys = createECDH('prime256v1'), auth = Buffer.from('0123456789abcdef'); keys.generateKeys()
  const open = (b: Buffer) => {
    const salt = b.subarray(0, 16), theirs = b.subarray(21, 86), data = b.subarray(86)
    const ikm = hmac(hmac(auth, keys.computeSecret(theirs)), Buffer.concat([Buffer.from('WebPush: info\0'), keys.getPublicKey(), theirs, Buffer.from([1])])), prk = hmac(salt, ikm)
    const d = createDecipheriv('aes-128-gcm', hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01')).subarray(0, 16), hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01')).subarray(0, 12))
    d.setAuthTag(data.subarray(-16)); const text = Buffer.concat([d.update(data.subarray(0, -16)), d.final()])
    assert.equal(text.at(-1), 2); return JSON.parse(text.subarray(0, -1).toString())
  }
  return { p256dh: keys.getPublicKey().toString('base64url'), auth: auth.toString('base64url'), open }
}

test('a push is sealed as in the example of RFC 8291', () => {
  const u = (s: string) => Buffer.from(s, 'base64url')
  assert.equal(seal('When I grow up, I want to be a watermelon', 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', 'BTBZMqHH6r4Tts7J_aSIgg', { key: u('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'), salt: u('DGv6ra1nlYgDCS1FRnbzlw') }).toString('base64url'),
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN')
})

test('pushes reach those who are away, and only them', async () => {
  const a = await signUp('push_a'), b = await signUp('push_b'), chat = await befriend(a, b, 'push_b'), phone = browser(), say = (body: string) => a.call('POST', `/conversations/${chat}/messages`, { body })
  const { key } = (await b.call('GET', '/push')).body, sub = { endpoint: `${at}/phone`, p256dh: phone.p256dh, auth: phone.auth, companion: false }
  assert.equal((await b.call('PUT', '/push', { ...sub, endpoint: 'https://evil.example/x' })).status, 400)
  assert.equal((await b.call('PUT', '/push', sub)).status, 204); got.length = 0
  await say('Are you there?'); await wait()
  assert.equal(got.length, 1); assert.deepEqual([got[0].path, got[0].headers['content-encoding'], got[0].headers.ttl], ['/phone', 'aes128gcm', '86400'])
  assert.deepEqual(phone.open(got[0].body), { title: 'push_a', body: 'Are you there?', tag: `chat:${chat}`, go: `chat:${chat}` })
  // Signed so that the service can tell who sent it.
  const [, jwt, k] = got[0].headers.authorization.match(/^vapid t=(\S+), k=(\S+)$/)!, [head, claims, sign] = jwt.split('.'), raw = Buffer.from(k, 'base64url'); assert.equal(k, key)
  const pub = createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: raw.subarray(1, 33).toString('base64url'), y: raw.subarray(33).toString('base64url') } })
  assert.ok(verify('sha256', Buffer.from(`${head}.${claims}`), { key: pub, dsaEncoding: 'ieee-p1363' }, Buffer.from(sign, 'base64url'))); assert.equal(JSON.parse(Buffer.from(claims, 'base64url').toString()).aud, at)
  // Looking at VoidSync, not to be disturbed, or muted.
  const { ws } = await b.live(); got.length = 0
  ws.send(JSON.stringify({ t: 'here', on: true })); await wait(); await say('one'); await wait(); assert.equal(got.length, 0)
  ws.send(JSON.stringify({ t: 'here', on: false })); await wait(); await say('two'); await wait(); assert.equal(got.length, 1)
  ws.send(JSON.stringify({ t: 'here', on: true })); await wait(); ws.close(); await wait(); await say('three'); await wait(); assert.equal(got.length, 2)
  await b.call('PATCH', '/me', { mode: 'dnd' }); await say('four'); await wait(); assert.equal(got.length, 2); await b.call('PATCH', '/me', { mode: 'on' })
  await b.call('PUT', `/conversations/${chat}/mute`, { muted: 'pings' }); await say('five'); await wait(); assert.equal(got.length, 2)
  await say('@push_b six'); await wait(); assert.equal(got.length, 3); assert.equal(phone.open(got[2].body).title, 'push_a pinged you')
  // Turned off in the browser: forgotten. Signing out ends it too.
  answer = 410; await say('@push_b seven'); await wait(); answer = 201; await say('@push_b eight'); await wait(); assert.equal(got.length, 4)
  await b.call('PUT', '/push', sub); assert.equal((db.prepare('SELECT count(*) n FROM push_subs').get() as any).n, 1)
  await b.call('POST', '/auth/logout'); assert.equal((db.prepare('SELECT count(*) n FROM push_subs').get() as any).n, 0)
})

test('the bell: requests, groups, pings, invitations', async () => {
  const a = await signUp('bell_a'), b = await signUp('bell_b'), c = await signUp('bell_c'), lines = async (p: Person) => (await p.bell()).map(n => [n.kind, n.user?.username, n.what, n.count, n.seen])
  await a.call('POST', '/friends', { username: 'bell_b' }); assert.deepEqual(await lines(b), [['request', 'bell_a', '', 1, false]])
  await a.call('DELETE', `/friends/${b.id}`); assert.deepEqual(await lines(b), [])
  await befriend(a, b, 'bell_b'); assert.deepEqual([await lines(a), await lines(b)], [[['friend', 'bell_b', '', 1, false]], []]); await befriend(a, c, 'bell_c')
  const { heard } = await b.live(), group = (await a.call('POST', '/conversations', { type: 'group', name: 'Crew', members: [b.id] })).body.id, say = (body: string, attachment?: object) => a.call('POST', `/conversations/${group}/messages`, { body, ...(attachment && { attachment }) })
  await a.call('POST', `/conversations/${group}/members`, { members: [b.id, c.id] }); assert.deepEqual([await lines(b), await lines(c)], [[['group', 'bell_a', 'Crew', 1, false]], [['group', 'bell_a', 'Crew', 1, false]]])
  await say('no ping'); const m = (await say('@bell_b hi')).body; await say('@bell_b again'); const last = () => heard.findLast(e => e.t === 'notice')?.notice.count; await until(() => last() === 2); assert.deepEqual((await lines(b))[0], ['ping', 'bell_a', 'Crew', 2, false]); assert.equal(last(), 2)
  // Reading the chat takes care of it.
  await b.call('POST', `/conversations/${group}/read`); assert.deepEqual((await lines(b)).map(l => l[4]), [true, true]); await say('@bell_b new'); assert.deepEqual((await lines(b))[0].slice(3), [1, false])
  await a.call('DELETE', `/conversations/${group}/messages/${m.id}`); assert.deepEqual((await lines(b)).map(l => l[0]), ['group'])
  const list = (await a.call('POST', '/lists', { name: 'Snacks' })).body; await say('', { list: list.id }); assert.deepEqual((await b.bell())[0], { ...(await b.bell())[0], kind: 'invite', what: 'Snacks', text: 'Checklist', go: `chat:${group}` })
  await b.call('POST', '/notices/seen'); assert.ok((await b.bell()).every(n => n.seen)); await b.call('DELETE', `/notices?key=${encodeURIComponent(`group:${group}`)}`); assert.equal((await b.bell()).length, 1); await b.call('DELETE', '/notices'); assert.equal((await b.bell()).length, 0)
  // Muted, or blocked.
  await b.call('PUT', `/conversations/${group}/mute`, { muted: 'all' }); await say('@bell_b psst'); assert.equal((await b.bell()).length, 0); await say('@bell_c yo'); assert.equal((await c.bell())[0].kind, 'ping')
  assert.ok((await c.call('PUT', `/users/${a.id}/block`)).status < 300); assert.equal((await c.bell()).length, 0)
})

test('reminders come true without a page, and once', async () => {
  const a = await signUp('rem_a'), pc = browser(), phone = browser(), soon = Date.now() + 60_000, r = (id: string, o = {}) => ({ id, at: soon, title: 'Stream', text: 'Now', ...o })
  await a.call('PUT', '/push', { endpoint: `${at}/pc`, p256dh: pc.p256dh, auth: pc.auth, companion: true }); await a.call('PUT', '/push', { endpoint: `${at}/ph`, p256dh: phone.p256dh, auth: phone.auth, companion: false })
  assert.equal((await a.call('PUT', '/reminders', { list: [r('x', { url: 'javascript:alert(1)' })] })).status, 400)
  await a.call('PUT', '/reminders', { list: [r('old', { at: Date.now() - 5 }), r('https://www.youtube.com/watch?v=1', { url: 'https://www.youtube.com/watch?v=1' }), r('gone')], episodes: [r('episode-5-3', { title: 'Show, episode 3' })] })
  await a.call('PUT', '/reminders', { list: [r('https://www.youtube.com/watch?v=1', { url: 'https://www.youtube.com/watch?v=1' }), r('countdown-4')] })
  got.length = 0; bell.due(); assert.equal((await a.bell()).length, 0)
  db.prepare('UPDATE reminders SET at = at - 61000').run(); bell.due(); bell.due(); await wait()
  assert.deepEqual((await a.bell()).map(n => [n.key, n.go]).sort(), [['remind:countdown-4', 'block:countdown'], ['remind:episode-5', 'block:watchlist'], ['remind:https://www.youtube.com/watch?v=1', 'watch:https://www.youtube.com/watch?v=1']])
  // The computer's companion shows them itself, and episodes nobody asked for stay under the bell.
  assert.deepEqual(got.map(g => g.path), ['/ph', '/ph']); assert.ok(got.every(g => phone.open(g.body).title === 'Stream'))
})
