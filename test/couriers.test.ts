/** What the companion's key for sending may do, and above all what it may not. See server/couriers.ts. */
import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import { createApp } from '../server/app.ts'

const { server, db } = createApp({ dbPath: ':memory:', demo: true, trustProxy: true })
let base = ''
before(async () => { await new Promise<void>(r => server.listen(0, r)); base = `http://localhost:${(server.address() as AddressInfo).port}/api` })
after(() => { server.close(); server.closeAllConnections() })

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
async function ask(method: string, path: string, headers: Record<string, string>, body?: unknown) {
  const raw = Buffer.isBuffer(body), res = await fetch(base + path, { method, headers: { ...(body !== undefined && { 'Content-Type': raw ? 'image/png' : 'application/json' }), ...headers }, body: body === undefined ? undefined : raw ? new Uint8Array(body) : JSON.stringify(body) })
  const text = await res.text()
  return { status: res.status, body: text ? JSON.parse(text) : null, cookie: res.headers.get('set-cookie')?.split(';')[0] ?? '' }
}
let n = 0
async function person(username: string) {
  const r = await ask('POST', '/auth/register', { 'x-forwarded-for': `10.1.0.${++n}` }, { username, password: 'correct horse' }), cookie = r.cookie
  return { id: r.body.id as number, cookie, call: (m: string, p: string, b?: unknown) => ask(m, p, { cookie }, b) }
}
type Person = Awaited<ReturnType<typeof person>>
async function befriend(a: Person, b: Person, name: string) {
  await a.call('POST', '/friends', { username: name })
  await b.call('POST', `/friends/${a.id}/accept`)
  return (await a.call('POST', '/conversations', { type: 'dm', userId: b.id })).body.id as number
}
/** As the extension asks: with its own origin, and without cookies. */
const using = (key: string) => (m: string, p: string, b?: unknown) => ask(m, p, { Authorization: `Bearer ${key}`, Origin: 'chrome-extension://abcdef' }, b)

test('a key names chats, sends to them and takes back', async () => {
  const a = await person('anna'), b = await person('ben'), chat = await befriend(a, b, 'ben')
  const group = (await a.call('POST', '/conversations', { type: 'group', name: 'Movies', members: [b.id] })).body.id
  const { key } = (await a.call('POST', '/couriers', { name: 'Firefox on Windows' })).body, k = using(key)
  await a.call('POST', `/conversations/${chat}/messages`, { body: 'psst, a secret' })
  await a.call('PUT', `/users/${b.id}/note`, { nick: 'Benny', note: '' })
  const { chats } = (await k('GET', '/carry')).body
  assert.deepEqual(chats, [{ id: chat, name: 'Benny' }, { id: group, name: 'Movies' }])

  const { id: file } = (await k('POST', `/conversations/${chat}/files?w=1&h=1`, PNG)).body
  const sent = await k('POST', `/carry/${chat}`, { files: [file], explicit: true })
  assert.equal(sent.status, 201)
  assert.deepEqual(Object.keys(sent.body), ['message'])
  const read = async () => (await b.call('GET', `/conversations/${chat}/messages`)).body as any[]
  const got = (await read()).at(-1)
  assert.equal(got.id, sent.body.message); assert.equal(got.userId, a.id); assert.equal(got.attachment.kind, 'image'); assert.equal(got.attachment.explicit, true)
  const link = await k('POST', `/carry/${group}`, { link: 'https://example.com/a' })
  assert.equal(link.status, 201)
  assert.equal((await k('GET', '/carry')).body.chats[0].id, group)
  assert.equal((await k('DELETE', `/carry/${chat}/${sent.body.message}`)).status, 204)
  assert.ok(!(await read()).some(m => m.id === sent.body.message))
  // Several as one message.
  const two = await Promise.all([1, 2].map(async () => (await k('POST', `/conversations/${chat}/files?w=1&h=1`, PNG)).body.id))
  assert.equal((await k('POST', `/carry/${chat}`, { files: two })).status, 201)
  assert.equal((await read()).at(-1).attachment.items.length, 2)
})

test('and nothing else', async () => {
  const a = await person('cleo'), b = await person('dora'), c = await person('eve_x'), chat = await befriend(a, b, 'dora'), other = await befriend(b, c, 'eve_x')
  const { id: mine } = (await a.call('POST', `/conversations/${chat}/messages`, { body: 'hello' })).body
  const k = using((await a.call('POST', '/couriers', { name: 'Chrome' })).body.key)
  for (const [m, p, body] of [
    ['GET', `/conversations/${chat}/messages`], ['GET', '/social'], ['GET', '/me'], ['PATCH', '/me', { displayName: 'x' }], ['GET', '/board'], ['GET', '/couriers'], ['POST', '/couriers', { name: 'x' }],
    ['POST', '/me/password', { password: 'another horse', current: 'correct horse' }], ['POST', `/conversations/${chat}/messages`, { body: 'words' }], ['DELETE', `/conversations/${chat}/messages/${mine}`], ['GET', '/files/' + 'a'.repeat(32)], ['POST', '/auth/logout'], ['DELETE', '/uploads/' + 'a'.repeat(32)],
  ] as [string, string, unknown?][]) assert.equal((await k(m, p, body)).status, 403, `${m} ${p}`)
  // No words, no chats of others, and only what went out this way comes back.
  assert.equal((await k('POST', `/carry/${chat}`, { link: 'https://a.example hi @dora' })).status, 400)
  assert.equal((await k('POST', `/carry/${chat}`, { body: 'words' })).status, 400)
  assert.equal((await k('POST', `/carry/${other}`, { link: 'https://a.example' })).status, 404)
  assert.equal((await k('DELETE', `/carry/${chat}/${mine}`)).status, 404)
  await a.call('DELETE', `/friends/${b.id}`)
  assert.deepEqual((await k('GET', '/carry')).body.chats, [])
  assert.equal((await k('POST', `/carry/${chat}`, { link: 'https://a.example' })).status, 403)
  // Without a key, other sites are still refused.
  assert.equal((await ask('POST', `/carry/${chat}`, { cookie: a.cookie, Origin: 'https://evil.example' }, { link: 'https://a.example' })).status, 403)
  assert.equal((await using('x'.repeat(43))('GET', '/carry')).status, 401)
})

test('it ends with the sign-in, or when it’s disconnected', async () => {
  const a = await person('fred'), make = async (p: { call: Person['call'] }) => (await p.call('POST', '/couriers', { name: 'Edge' })).body.key as string | null
  const signIn = async () => { const { cookie } = await ask('POST', '/auth/login', {}, { username: 'fred', password: 'correct horse' }); return { call: (m: string, p: string, b?: unknown) => ask(m, p, { cookie }, b) } }
  const works = async (key: string | null) => (await using(key!)('GET', '/carry')).status === 200
  const first = await make(a), fresh = await make(a)
  assert.ok(!(await works(first)) && await works(fresh), 'one for each browser')
  const [here] = (await a.call('GET', '/couriers')).body
  assert.equal(here.here, true); assert.ok(!JSON.stringify(here).includes(fresh!))
  await a.call('DELETE', `/couriers/${here.id}`)
  assert.ok(!(await works(fresh)))
  assert.equal(await make(a), null, 'doesn’t come back by itself')
  const again = (await a.call('POST', '/couriers', { name: 'Edge', again: true })).body.key
  assert.ok(await works(again))
  const b = await signIn(), c = await signIn(), kb = await make(b), kc = await make(c)
  await b.call('POST', '/auth/logout')
  assert.ok(!(await works(kb)) && await works(kc))
  await a.call('POST', '/me/password', { password: 'another horse', current: 'correct horse' })
  assert.ok(!(await works(kc)) && await works(again), 'the browser it was changed in stays signed in')
  db.prepare('UPDATE users SET locked = 1 WHERE id = ?').run(a.id)
  assert.ok(!(await works(again)))
})
