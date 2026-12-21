import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import { WebSocket } from 'ws'
import { createApp } from '../server/app.ts'

const { server, db } = createApp({ dbPath: ':memory:', demo: true })
let base = ''
before(async () => {
  await new Promise<void>(r => server.listen(0, r))
  base = `http://localhost:${(server.address() as AddressInfo).port}`
})
after(() => { server.close(); server.closeAllConnections() })

function client() {
  let cookie = ''
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const res = await fetch(`${base}/api${path}`, {
      method, body: body === undefined ? undefined : JSON.stringify(body),
      headers: { 'Content-Type': 'application/json', cookie, ...headers },
    })
    const set = res.headers.get('set-cookie')
    if (set) cookie = set.split(';')[0]
    const text = await res.text()
    return { status: res.status, set, body: text ? JSON.parse(text) : null }
  }
  return { call, cookie: () => cookie }
}
async function signUp(username: string) {
  const c = client()
  const r = await c.call('POST', '/auth/register', { username, password: 'correct horse' })
  assert.equal(r.status, 201)
  return { ...c, id: r.body.id as number, set: r.set! }
}

test('accounts: cookie session, wrong password, logout', async () => {
  const a = await signUp('ada')
  assert.match(a.set, /HttpOnly/)
  assert.match(a.set, /SameSite=Lax/)
  assert.equal((await a.call('GET', '/me')).body.username, 'ada')
  assert.equal((await client().call('POST', '/auth/register', { username: 'ADA', password: 'correct horse' })).status, 409)
  assert.equal((await client().call('POST', '/auth/login', { username: 'ada', password: 'nope nope' })).status, 401)
  assert.equal((await client().call('POST', '/auth/login', { username: 'Ada', password: 'correct horse' })).status, 200)
  const old = a.cookie()
  await a.call('POST', '/auth/logout')
  assert.equal((await client().call('GET', '/board', undefined, { cookie: old })).status, 401)
})

test('cross-site writes and signed-out reads are refused', async () => {
  const a = await signUp('csrf')
  assert.equal((await a.call('PATCH', '/board', { upsert: [], remove: [] }, { origin: 'https://evil.example' })).status, 403)
  assert.equal((await client().call('GET', '/feed/danbooru')).status, 401)
})

test('board, follows and saves persist per user', async () => {
  const a = await signUp('board_a'), b = await signUp('board_b')
  const blocks = [{ id: 'x', type: 'note', x: 0, y: 24, w: 300, h: 200, z: 1, config: { text: 'hi' } }]
  const patch = (upsert: object[], remove: string[] = []) => a.call('PATCH', '/board', { upsert, remove })
  assert.equal((await patch(blocks)).status, 204)
  assert.deepEqual((await a.call('GET', '/board')).body, blocks)
  assert.deepEqual((await b.call('GET', '/board')).body, [])
  assert.equal((await patch([{ ...blocks[0], type: 'evil' }])).status, 400)
  assert.equal((await patch([{ ...blocks[0], id: 'y' }], ['x'])).status, 204)
  assert.deepEqual((await a.call('GET', '/board')).body.map((x: any) => x.id), ['y'])
  await a.call('PUT', '/follows', { source: 'danbooru', value: 'moon', label: 'moon' })
  assert.equal((await a.call('GET', '/follows')).body.length, 1)
  await a.call('DELETE', '/follows', { source: 'danbooru', value: 'moon' })
  assert.equal((await a.call('GET', '/follows')).body.length, 0)
  const art = (await a.call('GET', '/feed/danbooru?q=moon')).body.items[0]
  assert.equal((await a.call('PUT', '/saves', art)).status, 204)
  assert.equal((await a.call('PUT', '/saves', { ...art, url: 'javascript:alert(1)' })).status, 400)
  assert.deepEqual((await a.call('GET', '/saves')).body, [art])
})

test('friends, private chats and groups', async () => {
  const a = await signUp('chat_a'), b = await signUp('chat_b'), c = await signUp('chat_c')
  const social = async (u: typeof a) => (await u.call('GET', '/social')).body

  assert.equal((await a.call('POST', '/conversations', { type: 'dm', userId: b.id })).status, 403, 'strangers cannot open a chat')
  await a.call('POST', '/friends', { username: 'chat_b' })
  assert.equal((await social(b)).incoming[0].id, a.id)
  assert.equal((await a.call('POST', `/friends/${b.id}/accept`)).status, 404, 'you cannot accept your own request')
  assert.equal((await b.call('POST', `/friends/${a.id}/accept`)).status, 204)

  const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie: b.cookie() } })
  await new Promise(r => ws.once('open', r))
  assert.equal((await social(a)).friends[0].online, true)
  const event = new Promise<any>(r => ws.on('message', d => { const e = JSON.parse(String(d)); if (e.t === 'message') r(e) }))

  const dm = (await a.call('POST', '/conversations', { type: 'dm', userId: b.id })).body.id
  assert.equal((await b.call('POST', '/conversations', { type: 'dm', userId: a.id })).body.id, dm, 'one private chat per pair')
  assert.equal((await a.call('POST', `/conversations/${dm}/messages`, { body: 'hello void' })).status, 201)
  assert.equal((await event).message.body, 'hello void')
  assert.equal((await social(b)).conversations[0].unread, 1)
  await b.call('POST', `/conversations/${dm}/read`)
  assert.equal((await social(b)).conversations[0].unread, 0)
  assert.equal((await c.call('GET', `/conversations/${dm}/messages`)).status, 404, 'outsiders cannot read')
  assert.equal((await c.call('POST', `/conversations/${dm}/messages`, { body: 'x' })).status, 404)

  assert.equal((await a.call('POST', '/conversations', { type: 'group', name: 'G', members: [c.id] })).status, 403)
  const g = (await a.call('POST', '/conversations', { type: 'group', name: 'Orbit', members: [b.id] })).body.id
  assert.equal((await b.call('PATCH', `/conversations/${g}`, { name: 'Mine' })).status, 403)
  await a.call('POST', `/conversations/${g}/leave`)
  assert.equal((await social(b)).conversations.find((x: any) => x.id === g).ownerId, b.id, 'ownership passes on')
  await b.call('POST', `/conversations/${g}/leave`)
  assert.equal(db.prepare('SELECT count(*) n FROM conversations WHERE id = ?').get(g)!.n, 0)

  await b.call('DELETE', `/friends/${a.id}`)
  assert.equal((await a.call('POST', `/conversations/${dm}/messages`, { body: 'still there?' })).status, 403)
  const closed = new Promise<number>(r => ws.once('close', r))
  await b.call('POST', '/auth/logout')
  assert.equal(await closed, 4001)
})

test('websocket refuses strangers and foreign pages', async () => {
  const a = await signUp('ws_a')
  for (const headers of [{}, { cookie: a.cookie(), origin: 'https://evil.example' }]) {
    const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: headers as any })
    await new Promise<void>((ok, no) => { ws.once('error', () => ok()); ws.once('open', () => no(new Error('connected'))) })
  }
})

test('changes and feeds arrive live on every open tab', async () => {
  const a = await signUp('live_a')
  const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie: a.cookie() } })
  await new Promise(r => ws.once('open', r))
  const events: any[] = []
  ws.on('message', d => events.push(JSON.parse(String(d))))
  const got = async (t: string) => {
    for (let i = 0; i < 100; i++) { const e = events.find(e => e.t === t); if (e) return e; await new Promise(r => setTimeout(r, 20)) }
    assert.fail(`no ${t} event`)
  }
  await a.call('PATCH', '/board', { upsert: [], remove: ['gone'] }, { 'x-client': 'tab1' })
  assert.deepEqual(await got('board'), { t: 'board', patch: { upsert: [], remove: ['gone'] }, origin: 'tab1' })
  await a.call('PUT', '/follows', { source: 'pixiv', value: '11', label: 'x' })
  assert.equal((await got('follow')).on, true)
  await a.call('PATCH', '/me', { theme: 'light' })
  assert.equal((await got('me')).me.theme, 'light')
  ws.send(JSON.stringify({ t: 'watch', feeds: ['danbooru?q=moon', 'nonsense?q=1'] }))
  const feed = await got('feed')
  assert.equal(feed.feed, 'danbooru?q=moon')
  assert.equal(feed.page.items.length, 24)
  ws.close()
})
