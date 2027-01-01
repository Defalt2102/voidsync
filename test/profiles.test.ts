/** Full profiles, circles, and the board that belongs to a group chat. */
import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import { createApp } from '../server/app.ts'

const { server } = createApp({ dbPath: ':memory:', demo: true, trustProxy: true })
let base = '', n = 0
before(async () => { await new Promise<void>(r => server.listen(0, r)); base = `http://localhost:${(server.address() as AddressInfo).port}/api` })
after(() => { server.close(); server.closeAllConnections() })
async function signUp(username: string) {
  let cookie = ''
  const call = async (method: string, path: string, body?: unknown, raw?: Uint8Array<ArrayBuffer>) => {
    const res = await fetch(base + path, { method, headers: { 'Content-Type': raw ? 'image/png' : 'application/json', cookie, 'x-forwarded-for': `10.2.0.${n}` }, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) })
    cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie
    const t = await res.text()
    return { status: res.status, body: t && res.headers.get('content-type')?.includes('json') ? JSON.parse(t) : null }
  }
  n++
  return { call, id: (await call('POST', '/auth/register', { username, password: 'correct horse' })).body.id as number }
}
type Person = Awaited<ReturnType<typeof signUp>>
const friends = async (a: Person, b: Person, name: string) => { await a.call('POST', '/friends', { username: name }); assert.ok((await b.call('POST', `/friends/${a.id}/accept`)).status < 300) }
const png = new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'))

test('a profile has what someone put there, for people they know', async () => {
  const a = await signUp('anna'), b = await signUp('bert'), c = await signUp('carl')
  await friends(a, b, 'bert')
  assert.equal((await a.call('PATCH', '/me', { pronouns: 'she/her', view: 'app' })).body.view, 'app')
  assert.equal((await a.call('GET', '/me')).body.view, 'app')
  const widgets = [{ id: 'w1', kind: 'watching' }, { id: 'w2', kind: 'text', title: 'Hi', text: 'There' }]
  assert.equal((await a.call('PUT', '/me/widgets', { widgets })).status, 200)
  assert.equal((await a.call('PUT', '/me/widgets', { widgets: [{ id: 'g', kind: 'game', name: 'X', text: '', image: 'https://evil.example/x.png' }] })).status, 400)
  await a.call('PUT', '/watchlist/7', { title: 'Show', cover: '', total: 12, state: 'watching', episode: 3 })
  await a.call('PUT', '/watchlist/8', { title: 'Later', cover: '', total: 12, state: 'planned', episode: 0 })
  const p = (await b.call('GET', `/users/${a.id}/profile`)).body
  assert.equal(p.pronouns, 'she/her'); assert.deepEqual(p.widgets, widgets); assert.deepEqual(p.shows.map((s: any) => [s.title, s.episode]), [['Show', 3]])
  // Without the widget, nobody learns what they watch.
  await a.call('PUT', '/me/widgets', { widgets: [] })
  assert.deepEqual((await b.call('GET', `/users/${a.id}/profile`)).body.shows, [])
  assert.equal((await c.call('GET', `/users/${a.id}/profile`)).status, 404)
})
test('a banner is there for others while it’s worn, and gone after', async () => {
  const a = await signUp('dora'), b = await signUp('emil')
  const url = (await a.call('PUT', '/me/cover', undefined, png)).body.banner
  assert.match(url, /^\/api\/files\/[0-9a-f]{32}$/); assert.equal((await b.call('GET', url.slice(4))).status, 200)
  const next = (await a.call('PUT', '/me/cover', undefined, png)).body.banner
  assert.notEqual(next, url); assert.equal((await b.call('GET', url.slice(4))).status, 404)
  assert.equal((await a.call('DELETE', '/me/cover')).body.banner, null); assert.equal((await b.call('GET', next.slice(4))).status, 404)
})
test('only the chosen circles see what someone does', async () => {
  const a = await signUp('fred'), b = await signUp('gina'), c = await signUp('hugo')
  await friends(a, b, 'gina'); await friends(a, c, 'hugo')
  await a.call('PUT', '/activity/shares', { shares: ['watched'] })
  await a.call('POST', '/activity/watched', { url: 'https://youtu.be/a', title: 'One' })
  const sees = async (p: Person) => [(await p.call('GET', '/activity')).body.length, (await p.call('GET', `/users/${a.id}/profile`)).body.activity.length]
  assert.deepEqual(await sees(b), [1, 1]); assert.deepEqual(await sees(c), [1, 1])
  const [close] = (await a.call('POST', '/circles', { name: 'Close' })).body
  assert.deepEqual((await a.call('PATCH', `/circles/${close.id}`, { people: [b.id, 9999] })).body[0].people, [b.id])
  assert.deepEqual((await a.call('PUT', '/activity/to', { to: [close.id] })).body.sharesTo, [close.id])
  assert.deepEqual(await sees(b), [1, 1]); assert.deepEqual(await sees(c), [0, 0])
  // Circles are nobody else's business.
  assert.equal((await b.call('PATCH', `/circles/${close.id}`, { name: 'Mine' })).status, 404); assert.equal((await b.call('PUT', '/activity/to', { to: [close.id] })).status, 404); assert.deepEqual((await b.call('GET', '/circles')).body, [])
  // Deleting the circle doesn't open it to everyone.
  await a.call('DELETE', `/circles/${close.id}`)
  assert.deepEqual(await sees(b), [0, 0]); await a.call('PUT', '/activity/to', { to: null }); assert.deepEqual(await sees(c), [1, 1])
})
test('friends see the anime someone watches, but nothing of an import', async () => {
  const a = await signUp('lena'), b = await signUp('mira')
  await friends(a, b, 'mira')
  const show = { title: 'Show', cover: '', total: 12, state: 'watching', episode: 0 }
  const put = (patch: object) => a.call('PUT', '/watchlist/7', { ...show, ...patch })
  const seen = async () => (await b.call('GET', '/activity')).body.map((e: any) => [e.title, e.state, e.episode])
  await put({ episode: 1 }); assert.deepEqual(await seen(), [])
  await a.call('PUT', '/activity/shares', { shares: ['anime'] })
  await put({ episode: 2 }); await put({ episode: 3 })
  assert.deepEqual(await seen(), [['Show', 'watching', 3]])
  // One back takes the news back.
  await put({ episode: 2 }); assert.deepEqual(await seen(), [])
  await a.call('POST', '/watchlist/import', { items: [{ ...show, id: 7, episode: 9, at: 1 }, { ...show, id: 9, state: 'finished', episode: 12, at: 2 }] })
  assert.deepEqual(await seen(), [])
  await put({ state: 'finished', episode: 12 }); assert.deepEqual(await seen(), [['Show', 'finished', 12]])
  await a.call('DELETE', '/watchlist/7'); assert.deepEqual(await seen(), [])
})
test('a group’s board has the same people as the group', async () => {
  const a = await signUp('ines'), b = await signUp('jan1'), c = await signUp('kim1')
  await friends(a, b, 'jan1'); await friends(a, c, 'kim1')
  const chat = (await a.call('POST', '/conversations', { type: 'group', name: 'Owls', members: [b.id] })).body.id, boards = async (p: Person) => (await p.call('GET', '/desks')).body.map((d: any) => [d.name, d.chat, d.members.length])
  assert.equal((await c.call('POST', `/conversations/${chat}/board`)).status, 404)
  const desk = (await b.call('POST', `/conversations/${chat}/board`)).body
  assert.equal((await a.call('POST', `/conversations/${chat}/board`)).body.id, desk.id); assert.equal(desk.ownerId, a.id)
  await a.call('POST', `/conversations/${chat}/members`, { members: [c.id] }); assert.deepEqual(await boards(c), [['Owls', chat, 3]])
  await a.call('PATCH', `/conversations/${chat}`, { name: 'Night owls' }); assert.deepEqual(await boards(b), [['Night owls', chat, 3]])
  await a.call('DELETE', `/conversations/${chat}/members/${b.id}`); assert.deepEqual(await boards(b), []); assert.equal((await b.call('GET', `/desks/${desk.id}/blocks`)).status, 404)
  // The group decides, not the board.
  assert.equal((await c.call('DELETE', `/desks/${desk.id}/members/${c.id}`)).status, 400); assert.equal((await b.call('POST', '/desks/join', { code: desk.code })).status, 400); assert.equal((await a.call('PATCH', `/desks/${desk.id}`, { name: 'No' })).status, 400)
  await a.call('POST', `/conversations/${chat}/leave`); await c.call('POST', `/conversations/${chat}/leave`); assert.deepEqual(await boards(c), [])
})
