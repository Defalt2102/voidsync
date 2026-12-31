import assert from 'node:assert/strict'
import { PIECE } from '../shared/media.ts'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import { WebSocket } from 'ws'
import { from, listIn } from '../web/src/lib/playlist.ts'
import { createApp } from '../server/app.ts'

const { server, db } = createApp({ dbPath: ':memory:', demo: true, trustProxy: true })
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
let people = 0
async function signUp(username: string) {
  const c = client()
  // Every account from its own address, so the sign-up limit stays out of the way.
  const r = await c.call('POST', '/auth/register', { username, password: 'correct horse' }, { 'x-forwarded-for': `10.0.0.${++people}` })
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
  // Folders: your own only, and deleting one keeps what's inside.
  const f = (await a.call('POST', '/folders', { name: ' Moons ' })).body, put = (u: typeof a, folder: number | null) => u.call('PUT', `/saves/${encodeURIComponent(art.key)}/folder`, { folder }).then(r => r.status)
  assert.equal(f.name, 'Moons')
  assert.deepEqual([await put(a, f.id), await put(b, f.id), await put(a, 999)], [204, 404, 404])
  assert.deepEqual((await a.call('GET', '/folders')).body, { folders: [f], places: { [art.key]: f.id } })
  assert.equal((await b.call('PATCH', `/folders/${f.id}`, { name: 'Mine' })).status, 404)
  await b.call('DELETE', `/folders/${f.id}`)
  assert.equal((await a.call('GET', '/folders')).body.folders.length, 1)
  await a.call('PUT', '/saves', art)
  assert.equal((await a.call('GET', '/folders')).body.places[art.key], f.id)
  // Many at once: only your own, and what's gone is passed over.
  const many = (u: typeof a, folder: number | null) => u.call('PUT', '/places', { keys: [art.key, 'danbooru:gone'], folder }).then(r => r.status), places = () => a.call('GET', '/folders').then(r => r.body.places)
  assert.deepEqual([await many(a, null), await places()], [204, {}])
  assert.deepEqual([await many(b, f.id), await many(b, null), await many(a, f.id), await places()], [404, 204, 204, { [art.key]: f.id }])
  assert.equal((await a.call('PUT', '/places', { keys: [], folder: f.id })).status, 400)
  await a.call('DELETE', `/folders/${f.id}`)
  assert.deepEqual([(await a.call('GET', '/folders')).body, (await a.call('GET', '/saves')).body], [{ folders: [], places: {} }, [art]])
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

test('a picture that stays on its website can be sent, and never deletes a file', async () => {
  const a = await signUp('away_a'), b = await signUp('away_b')
  await a.call('POST', '/friends', { username: 'away_b' }); await b.call('POST', `/friends/${a.id}/accept`)
  const dm = (await a.call('POST', '/conversations', { type: 'dm', userId: b.id })).body.id, at = `/conversations/${dm}/messages`, away = (src: string) => ({ away: { src, w: 40, h: 30, title: 'Sky' } })
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
  const up = await fetch(`${base}/api/conversations/${dm}/files?w=1&h=1`, { method: 'POST', body: png, headers: { cookie: b.cookie(), 'Content-Type': 'application/octet-stream' } }).then(r => r.json()) as any
  assert.equal((await b.call('POST', at, { attachment: { file: up.id } })).status, 201)
  const m = await a.call('POST', at, { attachment: { ...away(`https://pics.example/${up.id}`), explicit: true } })
  assert.deepEqual([m.status, m.body.attachment.kind, m.body.attachment.src, m.body.attachment.explicit], [201, 'image', `https://pics.example/${up.id}`, true])
  assert.equal((await a.call('DELETE', `${at}/${m.body.id}`)).status, 204)
  await new Promise(r => setTimeout(r, 50))
  assert.equal((await fetch(`${base}/api/files/${up.id}`, { headers: { cookie: b.cookie() } })).status, 200, 'the other person’s file is still there')
  assert.equal((await a.call('POST', at, { attachment: { stack: [away('https://pics.example/a.png'), away('https://pics.example/b.png')] } })).body.attachment.items.length, 2)
  for (const bad of ['http://pics.example/a.png', 'javascript:alert(1)', '/api/files/x', 'https://x.example/"><b>']) assert.equal((await a.call('POST', at, { attachment: away(bad) })).status, 400, bad)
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

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkSPj/HwAEaQJq8p1KZQAAAABJRU5ErkJggg==', 'base64')
type Client = Awaited<ReturnType<typeof signUp>>
const raw = (c: Client, method: string, path: string, body?: Buffer | string) => fetch(`${base}/api${path}`, { method, body: body as any, headers: { cookie: c.cookie(), 'Content-Type': 'image/png' } })
async function befriend(a: Client, b: Client) {
  const name = async (c: Client) => (await c.call('GET', '/me')).body.username
  await a.call('POST', '/friends', { username: await name(b) }); await b.call('POST', '/friends', { username: await name(a) })
  return (await a.call('POST', '/conversations', { type: 'dm', userId: b.id })).body.id as number
}

test('shared files: only members see them, content decides the type, each is sent once', async () => {
  const a = await signUp('file_a'), b = await signUp('file_b'), c = await signUp('file_c')
  const chat = await befriend(a, b)
  const up = await raw(a, 'POST', `/conversations/${chat}/files?w=1&h=1`, PNG)
  assert.equal(up.status, 201)
  const { id } = await up.json() as { id: string }
  assert.equal((await raw(a, 'POST', `/conversations/${chat}/files?w=1&h=1`, '<svg onload=alert(1)>')).status, 415)
  assert.equal((await raw(c, 'POST', `/conversations/${chat}/files?w=1&h=1`, PNG)).status, 404)
  assert.equal((await b.call('POST', `/conversations/${chat}/messages`, { attachment: { file: id } })).status, 400)
  const sent = await a.call('POST', `/conversations/${chat}/messages`, { attachment: { file: id } })
  assert.equal(sent.body.attachment.kind, 'image')
  assert.equal((await a.call('POST', `/conversations/${chat}/messages`, { attachment: { file: id } })).status, 400)
  const seen = await raw(b, 'GET', `/files/${id}`)
  assert.equal(seen.headers.get('content-type'), 'image/png')
  assert.deepEqual(Buffer.from(await seen.arrayBuffer()), PNG)
  assert.equal((await raw(c, 'GET', `/files/${id}`)).status, 404)
})

test('a file keeps its name for whoever saves it', async () => {
  const a = await signUp('name_a'), b = await signUp('name_b'), chat = await befriend(a, b)
  const said = async (q: string) => { const { id } = await (await raw(a, 'POST', `/conversations/${chat}/files?w=1&h=1${q}`, PNG)).json() as { id: string }; await a.call('POST', `/conversations/${chat}/messages`, { attachment: { file: id } }); return (await fetch(`${base}/api/files/${id}`, { headers: { cookie: b.cookie() } })).headers.get('content-disposition') }
  assert.equal(await said(`&name=${encodeURIComponent("Mond (über) K's.jpeg")}`), "inline; filename*=UTF-8''Mond%20%28%C3%BCber%29%20K%27s.png")
  assert.equal(await said(''), null); assert.equal(await said('&name=image.png'), null); assert.equal(await said('&name=a&name=b'), null)
})

test('several pictures in one message: all or none are taken, and they go with it', async () => {
  const a = await signUp('stack_a'), b = await signUp('stack_b'), chat = await befriend(a, b)
  const up = async () => ((await (await raw(a, 'POST', `/conversations/${chat}/files?w=1&h=1`, PNG)).json()) as { id: string }).id
  const one = await up(), two = await up(), send = (stack: object[]) => a.call('POST', `/conversations/${chat}/messages`, { attachment: { stack } })
  assert.equal((await send([{ file: one }])).status, 400)
  assert.equal((await send([{ file: one }, { file: 'f'.repeat(32) }])).status, 400)
  const { status, body } = await send([{ file: one, explicit: true }, { file: two }])
  assert.equal(status, 201)
  assert.deepEqual(body.attachment.items.map((i: any) => [i.kind, i.src, !!i.explicit]), [['image', `/api/files/${one}`, true], ['image', `/api/files/${two}`, false]])
  assert.equal((await b.call('GET', `/conversations/${chat}/find?what=media`)).body.length, 1)
  // A video among pictures counts for both, a title that only looks like one doesn't.
  const kinds = async () => Promise.all(['pictures', 'videos', 'gifs'].map(w => b.call('GET', `/conversations/${chat}/find?what=${w}`).then(r => r.body.length)))
  assert.deepEqual(await kinds(), [1, 0, 0])
  const art = { key: 'danbooru:9', source: 'danbooru', title: '"video":"http://x"', artist: '', artistKey: '', tags: [], thumb: 'https://cdn.donmai.us/a.jpg', full: 'https://cdn.donmai.us/b.jpg', w: 10, h: 10, url: 'https://danbooru.donmai.us/posts/9', createdAt: '' }
  assert.equal((await a.call('POST', `/conversations/${chat}/messages`, { attachment: { art } })).status, 201)
  assert.deepEqual(await kinds(), [2, 0, 0])
  assert.equal((await a.call('POST', `/conversations/${chat}/messages`, { attachment: { art: { ...art, video: 'https://cdn.donmai.us/c.mp4' } } })).status, 201)
  assert.deepEqual(await kinds(), [3, 1, 0])
  assert.equal((await a.call('DELETE', `/conversations/${chat}/messages/${body.id}`)).status, 204)
  await new Promise(r => setTimeout(r, 50))
  assert.deepEqual(await Promise.all([one, two].map(id => raw(b, 'GET', `/files/${id}`).then(r => r.status))), [404, 404])
})

test('notes in Note Delivery belong to whoever wrote them', async () => {
  const a = await signUp('carrier_a'), b = await signUp('carrier_b')
  const one = await a.call('POST', '/captures', { text: '  Call the dentist ' })
  assert.deepEqual([one.status, one.body.text], [201, 'Call the dentist'])
  assert.equal((await a.call('POST', '/captures', { text: ' ' })).status, 400)
  assert.equal((await b.call('PUT', `/captures/${one.body.id}`, { text: 'x' })).status, 404)
  await b.call('DELETE', `/captures/${one.body.id}`)
  assert.equal((await a.call('PUT', `/captures/${one.body.id}`, { text: 'Tomorrow' })).status, 204)
  // Put back, it keeps its place.
  await a.call('POST', '/captures', { text: 'Older', at: 1000 })
  assert.deepEqual((await a.call('GET', '/captures')).body.map((c: any) => c.text), ['Tomorrow', 'Older'])
  assert.deepEqual((await b.call('GET', '/captures')).body, [])
})

test('finances stay with whoever wrote them down', async () => {
  const a = await signUp('money_a'), b = await signUp('money_b'), bill = { kind: 'bill', name: 'Rent', amount: 80000, every: 'month', day: '2027-01-01', since: '2026-12', group: 'home', remind: true }
  assert.equal((await a.call('PUT', '/finance/x1', bill)).status, 204)
  assert.equal((await a.call('PUT', '/finance/x1', { ...bill, amount: 81000 })).status, 204)
  for (const wrong of [{ ...bill, amount: 0 }, { ...bill, day: '2027-13-01' }, { ...bill, group: 'secret' }, { kind: 'loan' }]) assert.equal((await a.call('PUT', '/finance/x2', wrong)).status, 400)
  assert.equal((await b.call('PUT', '/finance/x1', { kind: 'setup', currency: 'EUR' })).status, 204)
  await b.call('DELETE', '/finance/x1')
  assert.deepEqual((await a.call('GET', '/finance')).body, [{ id: 'x1', ...bill, amount: 81000 }])
  assert.deepEqual((await b.call('GET', '/finance')).body, [])
})

test('gifs and artwork only come from their own sites', async () => {
  const a = await signUp('gif_a'), b = await signUp('gif_b')
  const chat = await befriend(a, b)
  const gif = { id: 'cat', title: 'Cat', src: 'https://static.klipy.com/a.webp', thumb: 'https://static.klipy.com/b.webp', w: 10, h: 10 }
  const send = (attachment: object) => a.call('POST', `/conversations/${chat}/messages`, { attachment }).then(r => r.status)
  assert.equal(await send({ gif }), 201)
  assert.equal(await send({ gif: { ...gif, src: 'https://klipy.com.evil.example/a.webp' } }), 400)
  const art = { key: 'danbooru:1', source: 'danbooru', title: 'Moon', artist: 'kim', artistKey: 'kim', tags: ['moon', 'night_sky'], thumb: 'https://cdn.donmai.us/a.jpg', full: 'https://cdn.donmai.us/b.jpg', w: 10, h: 20, url: 'https://danbooru.donmai.us/posts/1', createdAt: '' }
  assert.equal(await send({ art }), 201)
  assert.equal(await send({ art: { ...art, full: 'https://evil.example/a.jpg' } }), 400)
  assert.equal(await send({ art: { ...art, url: 'https://evil.example/' } }), 400)
  // The other side gets the whole post, tags included.
  const got = (await b.call('GET', `/conversations/${chat}/messages`)).body.at(-1).attachment
  assert.deepEqual(got.art, art)
  assert.equal(got.src, art.thumb)
  assert.equal((await a.call('PUT', '/gifs', gif)).status, 204)
  assert.deepEqual((await a.call('GET', '/gifs')).body, [gif])
  await a.call('DELETE', '/gifs/cat')
  assert.deepEqual((await a.call('GET', '/gifs')).body, [])
})

test('a group’s owner gives it a picture that only its members can load', async () => {
  const [a, b, c] = [await signUp('gpic_a'), await signUp('gpic_b'), await signUp('gpic_c')]
  await befriend(a, b)
  const { id } = (await a.call('POST', '/conversations', { type: 'group', name: 'Orbit', members: [b.id] })).body, path = `/conversations/${id}/picture`
  const seen = async (x: Client) => (await x.call('GET', '/social')).body.conversations.find((g: any) => g.id === id)?.picture
  assert.equal(await seen(b), null)
  for (const x of [b, c]) assert.ok([403, 404].includes((await raw(x, 'PUT', path, PNG)).status))
  assert.equal((await raw(a, 'PUT', path, 'not a picture')).status, 415)
  assert.equal((await raw(a, 'PUT', path, PNG)).status, 204)
  const one = await seen(b)
  assert.equal((await raw(b, 'GET', one.slice(4))).status, 200)
  assert.equal((await raw(c, 'GET', one.slice(4))).status, 404)
  // It isn't one of the owner's earlier profile pictures.
  assert.deepEqual((await a.call('GET', '/me/avatars')).body, [])
  assert.equal((await raw(a, 'PUT', path, PNG)).status, 204)
  assert.notEqual(await seen(b), one)
  assert.equal((await raw(a, 'GET', one.slice(4))).status, 404)
  assert.equal((await b.call('DELETE', path)).status, 403)
  assert.equal((await a.call('DELETE', path)).status, 204)
  assert.equal(await seen(b), null)
})

test('avatars replace each other, and only their owner sees earlier ones', async () => {
  const a = await signUp('face_a'), b = await signUp('face_b')
  const one = await (await raw(a, 'PUT', '/me/avatar', PNG)).json() as any
  assert.equal((await raw(b, 'GET', one.avatar.slice(4))).status, 200)
  const two = await (await raw(a, 'PUT', '/me/avatar', PNG)).json() as any
  assert.notEqual(two.avatar, one.avatar)
  assert.equal((await raw(b, 'GET', one.avatar.slice(4))).status, 404)
  assert.equal((await raw(a, 'GET', one.avatar.slice(4))).status, 200)
  assert.equal((await (await raw(a, 'DELETE', '/me/avatar')).json() as any).avatar, null)
  const past = async () => (await a.call('GET', '/me/avatars')).body as string[]
  assert.deepEqual(await past(), [two.avatar, one.avatar])
  const id = one.avatar.split('/').at(-1)
  assert.equal((await b.call('PUT', `/me/avatar/${id}`)).status, 404)
  assert.equal((await b.call('DELETE', `/me/avatars/${id}`)).status, 404)
  assert.equal((await a.call('PUT', `/me/avatar/${id}`)).body.avatar, one.avatar)
  assert.deepEqual(await past(), [two.avatar])
  // The one being worn isn't an earlier one.
  assert.equal((await a.call('DELETE', `/me/avatars/${id}`)).status, 404)
  assert.equal((await a.call('DELETE', `/me/avatars/${two.avatar.split('/').at(-1)}`)).status, 204)
  assert.equal((await raw(a, 'GET', two.avatar.slice(4))).status, 404)
  for (let i = 0; i < 12; i++) await raw(a, 'PUT', '/me/avatar', PNG)
  assert.equal((await past()).length, 10)
  assert.equal((await raw(a, 'GET', one.avatar.slice(4))).status, 404)
})

test('discord: linking needs the same session, gives a banner, and suggests only friends from there', async t => {
  process.env.DISCORD_CLIENT_ID = '1'; process.env.DISCORD_CLIENT_SECRET = 'x'
  t.after(() => { delete process.env.DISCORD_CLIENT_ID; delete process.env.DISCORD_CLIENT_SECRET })
  const real = globalThis.fetch
  let who = '100001', face = '0123456789abcdef', tokens = 0, lists = 0, scope = 'identify'
  /** Who is friends with whom on Discord. 100004 isn't here. */
  const pals: Record<string, { id: string; type: number }[]> = { 100001: [{ id: '100002', type: 1 }, { id: '100003', type: 3 }, { id: '100004', type: 1 }], 100002: [{ id: '100001', type: 1 }], 100003: [] }
  const asked: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: any, init: any) => {
    const u = String(url)
    if (u.endsWith('/oauth2/token') && ++tokens) return Response.json({ access_token: 'a', refresh_token: 'r', scope })
    if (u.endsWith('/users/@me/relationships') && ++lists) return Response.json(pals[who])
    if (u.endsWith('/users/@me')) return Response.json({ id: who, username: `d${who}`, global_name: null, banner: who === '100001' ? 'a_0123456789abcdef' : null, avatar: who === '100001' ? face : null, accent_color: 0xff })
    if (u.startsWith('https://cdn.discordapp.com/')) { asked.push(u); return new Response(PNG, { headers: { 'content-type': 'image/png' } }) }
    return real(url, init)
  })
  const a = await signUp('disc_a'), b = await signUp('disc_b'), c = await signUp('disc_c')
  const state = async (x: Client) => new URL((await x.call('POST', '/discord/link')).body.url).searchParams.get('state')
  const finish = async (x: Client, s: string | null) => (await real(`${base}/api/discord/callback?code=1&state=${s}`, { redirect: 'manual', headers: { cookie: x.cookie() } })).headers.get('location')
  assert.equal(await finish(b, await state(a)), '/?discord=expired')
  assert.equal(await finish(a, await state(a)), '/?discord=linked')
  assert.equal(await finish(b, await state(b)), '/?discord=taken')
  who = '100002'
  assert.equal(await finish(b, await state(b)), '/?discord=linked')
  const suggested = async (x: Client) => (await x.call('GET', '/social')).body.suggested.map((u: any) => u.username)
  // Being linked isn't enough, and without Discord's permission nobody is suggested.
  assert.deepEqual([await suggested(a), await suggested(b)], [[], []])
  assert.ok(!(await a.call('POST', '/discord/link')).body.url.includes('relationships'))
  db.prepare('UPDATE users SET admin = 1 WHERE id = ?').run(c.id)
  assert.equal((await a.call('PUT', '/admin/discord-friends', { on: true })).status, 403)
  assert.equal((await c.call('PUT', '/admin/discord-friends', { on: true })).status, 204)
  assert.equal((await a.call('GET', '/social')).body.askDiscord, true)
  assert.ok((await a.call('POST', '/discord/link')).body.url.includes('identify+relationships.read'))
  // One of the two lists is enough. Requests and people who aren't friends there don't count.
  scope = 'relationships.read identify'; who = '100003'
  await finish(c, await state(c))
  who = '100001'
  await finish(a, await state(a))
  assert.deepEqual([await suggested(a), await suggested(b), await suggested(c)], [['disc_b'], ['disc_a'], []])
  assert.equal((await a.call('GET', '/social')).body.askDiscord, false)
  assert.equal((await a.call('GET', `/users/${b.id}/card`)).status, 200)
  assert.equal((await a.call('GET', `/users/${c.id}/card`)).status, 404)
  assert.equal((db.prepare('SELECT count(*) n FROM discord_pals').get() as any).n, 1)
  // Not friends there anymore.
  pals[100002] = []; who = '100002'
  await finish(b, await state(b))
  assert.deepEqual([await suggested(a), await suggested(b)], [[], []])
  pals[100002] = [{ id: '100001', type: 1 }]
  await finish(b, await state(b))
  assert.deepEqual(await suggested(a), ['disc_b'])
  await c.call('PUT', '/admin/discord-friends', { on: false })
  assert.deepEqual(await suggested(a), [])
  // Turned off, nothing stays and the list isn't read, even from those who allowed it.
  assert.equal((db.prepare('SELECT count(*) n FROM discord_pals').get() as any).n, 0)
  const reads = lists
  await finish(b, await state(b))
  assert.equal(lists, reads)
  await c.call('PUT', '/admin/discord-friends', { on: true })
  await finish(b, await state(b))
  assert.deepEqual([lists - reads, await suggested(a)], [1, ['disc_b']])
  await c.call('DELETE', '/discord')
  assert.equal((await a.call('GET', '/me')).body.banner, `/api/users/${a.id}/banner?v=a_0123456789abcdef`)
  assert.equal((await b.call('GET', '/me')).body.banner, '#0000ff')
  // Their picture, only for themselves, and a changed one is noticed. Asking twice at once spends the token once.
  who = '100001'
  assert.deepEqual([(await raw(a, 'GET', '/discord/avatar')).status, asked.at(-1)], [200, 'https://cdn.discordapp.com/avatars/100001/0123456789abcdef.png?size=512'])
  face = 'a_fedcba9876543210'; const now = Date.now(), before = tokens
  t.mock.method(Date, 'now', () => now + 120_000)
  await Promise.all([raw(a, 'GET', '/discord/avatar'), raw(a, 'GET', '/discord/avatar')])
  assert.deepEqual([tokens - before, asked.at(-1)], [1, 'https://cdn.discordapp.com/avatars/100001/a_fedcba9876543210.gif?size=512'])
  who = '100002'
  assert.equal((await raw(b, 'GET', '/discord/avatar')).status, 404)
  assert.equal((await raw(c, 'GET', '/discord/avatar')).status, 404)
  // The benefits are shown once.
  assert.equal((await c.call('GET', '/me')).body.offered, false)
  await c.call('PATCH', '/me', { offered: true })
  assert.equal((await c.call('GET', '/me')).body.offered, true)
  await b.call('DELETE', '/discord')
  assert.deepEqual(await suggested(a), [])
  await c.call('PUT', '/admin/discord-friends', { on: false })
})

test('groups: codes, who may add people, removing them, a new owner, and tidying up', async () => {
  const a = await signUp('crowd_a'), b = await signUp('crowd_b'), c = await signUp('crowd_c'), d = await signUp('crowd_d')
  await befriend(a, b); await befriend(b, d)
  const { id } = (await a.call('POST', '/conversations', { type: 'group', name: 'Karaoke', members: [b.id] })).body, path = `/conversations/${id}`
  const seen = async (x: Client) => (await x.call('GET', '/social')).body.conversations.find((g: any) => g.id === id)
  // By code, without being anyone's friend. Only the owner makes one.
  assert.equal((await b.call('POST', `${path}/code`)).status, 403)
  const { code } = (await a.call('POST', `${path}/code`)).body
  assert.equal((await b.call('GET', '/social')).body.conversations.find((g: any) => g.id === id).code, code)
  assert.equal((await c.call('POST', '/conversations/join', { code: 'AAAA-AAAA' })).status, 404)
  assert.deepEqual((await c.call('POST', '/conversations/join', { code: code.toLowerCase().replace('-', '') })).body, { id })
  assert.equal((await seen(c)).members.length, 3)
  // Closed: others neither add people nor see the code.
  assert.equal((await b.call('PATCH', path, { closed: true })).status, 403)
  await a.call('PATCH', path, { closed: true })
  assert.equal((await b.call('POST', `${path}/members`, { members: [d.id] })).status, 403)
  assert.deepEqual([(await seen(b)).code, (await seen(a)).code], [null, code])
  await a.call('PATCH', path, { closed: false })
  assert.equal((await b.call('POST', `${path}/members`, { members: [d.id] })).status, 204)
  // The owner deletes what others wrote, they don't.
  const say = async (x: Client) => (await x.call('POST', `${path}/messages`, { body: 'Hi' })).body.id
  const one = await say(c), two = await say(a)
  assert.equal((await c.call('DELETE', `${path}/messages/${two}`)).status, 403)
  assert.equal((await a.call('DELETE', `${path}/messages/${one}`)).status, 204)
  // Removed, and the code they know is worthless.
  assert.equal((await b.call('DELETE', `${path}/members/${c.id}`)).status, 403)
  assert.equal((await a.call('DELETE', `${path}/members/${a.id}`)).status, 400)
  assert.equal((await a.call('DELETE', `${path}/members/${c.id}`)).status, 204)
  assert.equal(await seen(c), undefined)
  assert.equal((await c.call('POST', '/conversations/join', { code })).status, 404)
  assert.equal((await c.call('GET', `${path}/messages`)).status, 404)
  // Handing it over.
  assert.equal((await a.call('PATCH', path, { owner: c.id })).status, 404)
  await a.call('PATCH', path, { owner: d.id })
  assert.equal((await seen(a)).ownerId, d.id)
  assert.equal((await a.call('PATCH', path, { name: 'Mine' })).status, 403)
  await d.call('DELETE', `${path}/code`)
  assert.equal((await seen(d)).code, null)
  // Without a word, it goes to whoever has been there longest.
  await d.call('POST', `${path}/leave`)
  assert.equal((await seen(b)).ownerId, a.id)
})

test('replies carry the original, and only from the same chat', async () => {
  const a = await signUp('reply_a'), b = await signUp('reply_b'), c = await signUp('reply_c')
  const chat = await befriend(a, b), other = await befriend(a, c)
  const say = (who: Client, to: number, body: object) => who.call('POST', `/conversations/${to}/messages`, body)
  const first = (await say(a, chat, { body: 'Lunch?' })).body, secret = (await say(a, other, { body: 'Secret' })).body
  assert.deepEqual((await say(b, chat, { body: 'Yes', replyTo: first.id })).body.reply, { id: first.id, userId: a.id, body: 'Lunch?', kind: null })
  assert.equal((await say(b, chat, { body: 'Hm', replyTo: secret.id })).status, 404)
  for (let i = 0; i < 4; i++) await say(a, chat, { body: `${i}` })
  const back = (await a.call('GET', `/conversations/${chat}/messages?from=${first.id}`)).body
  assert.equal(back.length, 6)
  assert.equal(back[1].reply.body, 'Lunch?')
})

test('reactions: one per person and emoji, only real emoji, only members', async () => {
  const a = await signUp('react_a'), b = await signUp('react_b'), c = await signUp('react_c')
  const chat = await befriend(a, b)
  const m = (await a.call('POST', `/conversations/${chat}/messages`, { body: 'Hi' })).body
  const react = (who: Client, emoji: string, method = 'PUT') => who.call(method, `/conversations/${chat}/messages/${m.id}/reactions`, { emoji }).then(r => r.status)
  assert.deepEqual([await react(a, '❤️'), await react(b, '❤️'), await react(b, '❤️'), await react(b, '👨‍👩‍👧'), await react(b, 'hi'), await react(b, '❤️❤️'), await react(c, '❤️')], [204, 204, 204, 204, 400, 400, 404])
  const now = async () => (await a.call('GET', `/conversations/${chat}/messages`)).body[0].reactions
  assert.deepEqual(await now(), [{ emoji: '❤️', users: [a.id, b.id] }, { emoji: '👨‍👩‍👧', users: [b.id] }])
  assert.equal(await react(a, '❤️', 'DELETE'), 204)
  assert.deepEqual((await now())[0], { emoji: '❤️', users: [b.id] })
  await a.call('DELETE', `/friends/${b.id}`)
  assert.equal(await react(b, '🔥'), 403)
})

test('the emoji picker only offers what the server takes', async () => {
  const groups = (await import('../web/src/lib/emoji.json', { with: { type: 'json' } })).default as any[]
  const one = new RegExp('^\\p{RGI_Emoji}$', 'v')
  assert.ok(groups.flatMap(g => g.items).every(([e]: [string]) => one.test(e)))
})

test('checklists: joining by code, live changes, owner rights', async () => {
  const a = await signUp('list_a'), b = await signUp('list_b'), c = await signUp('list_c')
  const list = (await a.call('POST', '/lists', { name: 'Trip' })).body, at = `/lists/${list.id}`
  assert.match(list.code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/)
  assert.equal((await b.call('POST', `${at}/items`, { id: 'aaaaaaaa', text: 'x', pos: 1 })).status, 404)
  assert.equal((await b.call('POST', '/lists/join', { code: 'AAAA-AAAA' })).status, 404)
  assert.equal((await b.call('POST', '/lists/join', { code: ` ${list.code.toLowerCase().replace('-', ' ')}` })).body.members.length, 2)

  const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie: a.cookie() } }), events: any[] = []
  await new Promise(r => ws.once('open', r))
  ws.on('message', d => events.push(JSON.parse(String(d))))
  assert.equal((await b.call('POST', `${at}/items`, { id: 'aaaaaaaa', text: 'Tickets', pos: 1 })).status, 201)
  const done = (await b.call('PATCH', `${at}/items/aaaaaaaa`, { done: true })).body
  assert.deepEqual(done, { id: 'aaaaaaaa', text: 'Tickets', done: true, by: b.id, pos: 1, rev: 2 })
  // Changing the text doesn't change who checked it.
  assert.equal((await a.call('PATCH', `${at}/items/aaaaaaaa`, { text: 'Train tickets' })).body.by, b.id)
  assert.equal((await a.call('PATCH', `${at}/items/bbbbbbbb`, { done: true })).status, 404)
  await new Promise(r => setTimeout(r, 50))
  assert.deepEqual(events.filter(e => e.t === 'list-item').map(e => e.item.rev), [1, 2, 3])
  ws.close()

  assert.equal((await b.call('POST', `${at}/code`)).status, 403)
  assert.equal((await b.call('DELETE', `${at}/members/${a.id}`)).status, 403)
  assert.equal((await a.call('POST', `${at}/code`)).status, 204)
  assert.equal((await c.call('POST', '/lists/join', { code: list.code })).status, 404)
  // Sharing in a chat needs a place on the list.
  const chat = await befriend(a, c)
  assert.equal((await c.call('POST', `/conversations/${chat}/messages`, { attachment: { list: list.id } })).status, 404)
  const sent = (await a.call('POST', `/conversations/${chat}/messages`, { attachment: { list: list.id } })).body.attachment
  assert.equal((await c.call('POST', '/lists/join', { code: sent.code })).status, 200)
  assert.equal((await a.call('DELETE', `${at}/members/${c.id}`)).status, 204)
  assert.equal((await c.call('GET', '/lists')).body.length, 0)
  await a.call('DELETE', `${at}/members/${a.id}`)
  assert.equal((await b.call('GET', '/lists')).body[0].ownerId, b.id)
  await b.call('DELETE', `${at}/done`)
  assert.equal((await b.call('GET', '/lists')).body[0].items.length, 0)
})

test('watchroom chat: members only, live, with pictures that go too', async () => {
  const a = await signUp('talk_a'), b = await signUp('talk_b'), c = await signUp('talk_c')
  const room = (await a.call('POST', '/rooms', { name: 'Movie night' })).body, at = `/rooms/${room.id}`
  await b.call('POST', '/rooms/join', { code: room.code })
  const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie: b.cookie() } }), events: any[] = []
  await new Promise(r => ws.once('open', r))
  ws.on('message', d => events.push(JSON.parse(String(d))))
  assert.equal((await c.call('POST', `${at}/notes`, { body: 'hi' })).status, 404)
  assert.equal((await c.call('GET', `${at}/notes`)).status, 404)
  assert.equal((await a.call('POST', `${at}/notes`, { body: '  ' })).status, 400)
  const first = (await a.call('POST', `${at}/notes`, { body: 'Popcorn' })).body
  await new Promise(r => setTimeout(r, 50))
  const heard = events.find(e => e.t === 'room-note')
  assert.deepEqual([heard.room, heard.note, heard.from.username], [room.id, first, 'talk_a'])

  assert.equal((await raw(c, 'POST', `${at}/files?w=1&h=1`, PNG)).status, 404)
  const { id: file } = await (await raw(b, 'POST', `${at}/files?w=1&h=1`, PNG)).json() as { id: string }
  assert.equal((await a.call('POST', `${at}/notes`, { attachment: { file } })).status, 400)
  const pic = (await b.call('POST', `${at}/notes`, { attachment: { file, explicit: true } })).body
  assert.deepEqual(pic.attachment, { kind: 'image', src: `/api/files/${file}`, w: 1, h: 1, title: '', explicit: true })
  assert.equal((await raw(a, 'GET', `/files/${file}`)).status, 200)
  assert.equal((await raw(c, 'GET', `/files/${file}`)).status, 404)
  // It isn't one of their earlier profile pictures.
  assert.deepEqual((await b.call('GET', '/me/avatars')).body, [])

  assert.equal((await b.call('DELETE', `${at}/notes/${first.id}`)).status, 403)
  // The owner keeps the room tidy.
  assert.equal((await a.call('DELETE', `${at}/notes/${pic.id}`)).status, 204)
  assert.equal((await raw(b, 'GET', `/files/${file}`)).status, 404)
  await b.call('POST', `${at}/notes`, { body: 'Bye' })
  await b.call('DELETE', `${at}/members/${b.id}`)
  const left = (await a.call('GET', `${at}/notes`)).body
  assert.deepEqual([left.notes.map((n: any) => n.body), left.people.map((p: any) => p.username)], [['Popcorn', 'Bye'], ['talk_a', 'talk_b']])
  ws.close()
})

test('watchrooms: one clock for everyone, and only members steer', async () => {
  const a = await signUp('room_a'), b = await signUp('room_b'), c = await signUp('room_c')
  const room = (await a.call('POST', '/rooms', { name: 'Movie night' })).body, at = `/rooms/${room.id}`
  assert.equal(room.state.video, null)
  assert.equal((await c.call('POST', `${at}/videos`, { url: 'https://youtu.be/aaaaaaaaaaa', later: false })).status, 404)
  await b.call('POST', '/rooms/join', { code: room.code })
  const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie: b.cookie() } }), events: any[] = []
  await new Promise(r => ws.once('open', r))
  ws.on('message', d => events.push(JSON.parse(String(d))))
  const outsider = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie: c.cookie() } })
  await new Promise(r => outsider.once('open', r))
  for (const w of [ws, outsider]) w.send(JSON.stringify({ t: 'rooms', ids: [room.id] }))
  await new Promise(r => setTimeout(r, 50))
  const get = async () => (await a.call('GET', '/rooms')).body[0]
  assert.deepEqual((await get()).here, [b.id])

  assert.equal((await a.call('POST', `${at}/videos`, { url: 'javascript:alert(1)', later: false })).status, 400)
  // "Later" with nothing on plays right away.
  for (const n of ['a', 'b', 'c']) await a.call('POST', `${at}/videos`, { url: `https://youtu.be/${n.repeat(11)}`, later: true })
  const r = await get(), first = r.state.video.id
  assert.deepEqual([r.state.playing, r.queue.length], [true, 2])
  const did = { video: first, playing: false, pos: 61.5, rate: 1, at: Date.now() }
  assert.equal((await b.call('POST', `${at}/play`, did)).body.pos, 61.5)
  assert.equal((await c.call('POST', `${at}/play`, did)).status, 404)
  // Everyone's video ends, and it still goes on by one.
  await Promise.all([a, b, a].map(x => x.call('POST', `${at}/next`, { from: first, ended: true })))
  const then = await get()
  assert.deepEqual([then.state.video.url.at(-1), then.queue.length, then.state.playing, then.state.pos], ['b', 1, true, 0])
  // A late word about the old video changes nothing.
  assert.equal((await b.call('POST', `${at}/play`, did)).body.rev, then.state.rev)
  await new Promise(r => setTimeout(r, 50))
  assert.equal(events.filter(e => e.t === 'room-state').at(-1).state.pos, 61.5)

  const chat = await befriend(a, c), sent = (await a.call('POST', `/conversations/${chat}/messages`, { attachment: { room: room.id } })).body.attachment
  assert.deepEqual(sent, { kind: 'room', room: room.id, code: room.code, title: 'Movie night' })
  assert.equal((await a.call('DELETE', `${at}/members/${b.id}`)).status, 204)
  assert.deepEqual((await get()).here, [])
  ws.close(); outsider.close()
})

test('watchrooms: a whole playlist goes into the list', async () => {
  const a = await signUp('queuer_a'), c = await signUp('queuer_c'), room = (await a.call('POST', '/rooms', { name: 'Lists' })).body, at = `/rooms/${room.id}`
  const of = (n: number, name: string) => Array.from({ length: n }, (_, i) => ({ url: `https://www.youtube.com/watch?v=${name}${String(i).padStart(10, '0')}`, title: `${name}${i}` }))
  const now = async () => { const r = (await a.call('GET', '/rooms')).body[0]; return [r.state.video?.title, r.queue.map((v: any) => v.title)] }
  assert.equal((await c.call('POST', `${at}/list`, { videos: of(1, 'x'), later: true })).status, 404)
  assert.equal((await a.call('POST', `${at}/list`, { videos: [{ url: 'javascript:alert(1)' }], later: true })).status, 400)
  assert.equal((await a.call('POST', `${at}/list`, { videos: of(3, 'a'), later: true })).body.added, 3)
  assert.deepEqual(await now(), ['a0', ['a1', 'a2']])
  await a.call('POST', `${at}/list`, { videos: of(2, 'b'), later: true })
  assert.deepEqual(await now(), ['a0', ['a1', 'a2', 'b0', 'b1']])
  // Right away: before what was waiting.
  await a.call('POST', `${at}/list`, { videos: of(2, 'c'), later: false })
  assert.deepEqual(await now(), ['c0', ['c1', 'a1', 'a2', 'b0', 'b1']])
  assert.equal((await a.call('POST', `${at}/list`, { videos: of(300, 'd'), later: true })).body.added, 295)
  assert.equal((await a.call('POST', `${at}/list`, { videos: of(1, 'e'), later: true })).status, 400)
  assert.equal((await c.call('DELETE', `${at}/list`)).status, 404)
  await a.call('DELETE', `${at}/list`); assert.deepEqual(await now(), ['c0', []])
})

test('playlists: which links are one, and where it begins', () => {
  const l = 'PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI', v = 'jNQXAC9IVRw'
  for (const u of [`https://www.youtube.com/watch?v=${v}&list=${l}&index=4`, `https://youtu.be/${v}?list=${l}`, `https://music.youtube.com/watch?v=${v}&list=${l}`]) assert.deepEqual(listIn(u), { list: l, video: v })
  assert.deepEqual(listIn(`https://m.youtube.com/playlist?list=${l}`), { list: l, video: null })
  assert.equal(listIn(`https://www.youtube.com/channel/UC${'a'.repeat(22)}`)!.list, `UU${'a'.repeat(22)}`)
  for (const u of [`https://youtu.be/${v}`, `https://vimeo.com/1?list=${l}`, 'nope']) assert.equal(listIn(u), null)
  assert.deepEqual(from(['a', 'b', 'c'], 'b'), ['b', 'c', 'a']); assert.deepEqual(from(['a', 'b'], null), ['a', 'b']); assert.deepEqual(from(['a', 'b'], 'z'), ['z', 'a', 'b'])
})

test('chats: only a group’s owner pings everyone', async () => {
  const a = await signUp('ev_a'), b = await signUp('ev_b'), c = await signUp('ev_c')
  for (const [n, x] of [['ev_b', b], ['ev_c', c]] as const) { await a.call('POST', '/friends', { username: n }); await x.call('POST', `/friends/${a.id}/accept`) }
  const id = (await a.call('POST', '/conversations', { type: 'group', name: 'G', members: [b.id, c.id] })).body.id, dm = (await a.call('POST', '/conversations', { type: 'dm', userId: b.id })).body.id
  const say = async (who: typeof a, body: string, to = id) => { const m = (await who.call('POST', `/conversations/${to}/messages`, { body })).body; return [m.mentions, m.everyone ?? false] }
  assert.deepEqual(await say(a, 'Hey @Everyone!'), [[b.id, c.id], true])
  assert.deepEqual([await say(b, '@everyone'), await say(a, 'x@everyone @everyones'), await say(a, '@everyone', dm), await say(a, '@ev_b')], [[[], false], [[], false], [[], false], [[b.id], false]])
  const pings = async (who: typeof a) => (await who.call('GET', '/social')).body.conversations.find((x: any) => x.id === id).pings
  assert.deepEqual([await pings(a), await pings(b), await pings(c)], [0, 1, 1])
  // Whoever blocked them isn't pinged, and editing follows the text. The next owner may do it too.
  await c.call('PUT', `/users/${a.id}/block`); const [ids] = await say(a, '@everyone'); await c.call('DELETE', `/users/${a.id}/block`)
  assert.deepEqual(ids, [b.id])
  const m = (await a.call('POST', `/conversations/${id}/messages`, { body: '@everyone' })).body; await a.call('PATCH', `/conversations/${id}/messages/${m.id}`, { body: 'nobody' })
  const now = (await b.call('GET', `/conversations/${id}/messages`)).body.at(-1); assert.deepEqual([now.mentions, now.everyone], [[], undefined])
  assert.equal((await a.call('POST', `/conversations/${id}/leave`)).status, 204); const next = (await b.call('GET', '/social')).body.conversations.find((x: any) => x.id === id).ownerId
  assert.deepEqual([(await say(b, '@everyone'))[1], (await say(c, '@everyone'))[1]], [next === b.id, next === c.id])
  assert.equal((await client().call('POST', '/auth/register', { username: 'Everyone', password: 'correct horse' }, { 'x-forwarded-for': '10.9.0.1' })).status, 409)
})
test('chats: pings reach only who is meant, and favourites are your own', async () => {
  const a = await signUp('ping_a'), b = await signUp('ping_b'), c = await signUp('ping_c')
  for (const x of [b, c]) { await a.call('POST', '/friends', { username: x === b ? 'ping_b' : 'ping_c' }); await x.call('POST', `/friends/${a.id}/accept`) }
  const { id } = (await a.call('POST', '/conversations', { type: 'group', name: 'G', members: [b.id, c.id] })).body
  const say = async (body: string) => (await a.call('POST', `/conversations/${id}/messages`, { body })).body.mentions
  assert.deepEqual(await say('hey @PING_B, look'), [b.id])
  assert.deepEqual(await say('no@ping_b.com https://x.com/@ping_c @ping_bb @ping_a @csrf'), [])
  const chat = async (u: typeof a) => (await u.call('GET', '/social')).body.conversations[0]
  assert.deepEqual([(await chat(b)).unread, (await chat(b)).pings, (await chat(c)).pings], [2, 1, 0])
  assert.equal((await b.call('PUT', `/conversations/${id}/favorite`, { on: true })).status, 204)
  assert.deepEqual([(await chat(b)).favorite, (await chat(a)).favorite], [true, false])
  await b.call('POST', `/conversations/${id}/read`)
  assert.equal((await chat(b)).pings, 0)
  assert.equal((await (await signUp('ping_d')).call('PUT', `/conversations/${id}/favorite`, { on: true })).status, 404)
  // Someone added later joins with the usual defaults.
  const d = await signUp('ping_e'); await a.call('POST', '/friends', { username: 'ping_e' }); await d.call('POST', `/friends/${a.id}/accept`)
  assert.equal((await a.call('POST', `/conversations/${id}/members`, { members: [d.id] })).status, 204)
  assert.deepEqual([(await chat(d)).unread, (await chat(d)).favorite], [0, false])
})

test('deleting messages: only your own, for everyone, with the file', async () => {
  const a = await signUp('del_a'), b = await signUp('del_b'), c = await signUp('del_c')
  const chat = await befriend(a, b), at = `/conversations/${chat}/messages`
  await a.call('POST', at, { body: 'stays' })
  const { id: file } = await (await raw(a, 'POST', `/conversations/${chat}/files?w=1&h=1`, PNG)).json() as { id: string }
  const m = (await a.call('POST', at, { body: 'oops', attachment: { file, explicit: true } })).body
  assert.equal(m.attachment.explicit, true)
  await b.call('POST', `${at}`, { body: 'what?', replyTo: m.id })
  await b.call('PUT', `${at}/${m.id}/reactions`, { emoji: '👍' })
  assert.equal((await b.call('DELETE', `${at}/${m.id}`)).status, 403)
  assert.equal((await c.call('DELETE', `${at}/${m.id}`)).status, 404)
  const got: any[] = [], ws = new WebSocket(`${base.replace('http', 'ws')}/ws`, { headers: { cookie: b.cookie(), origin: base } })
  ws.on('message', d => got.push(JSON.parse(String(d))))
  await new Promise(r => ws.once('open', r))
  assert.equal((await a.call('DELETE', `${at}/${m.id}`)).status, 204)
  assert.equal((await a.call('DELETE', `${at}/${m.id}`)).status, 204)
  const left = (await b.call('GET', at)).body as any[]
  assert.deepEqual(left.map(x => [x.body, x.reply]), [['stays', null], ['what?', null]])
  assert.equal((await raw(a, 'GET', `/files/${file}`)).status, 404)
  await new Promise(r => setTimeout(r, 50))
  assert.ok(got.some(e => e.t === 'message-gone' && e.messageId === m.id))
  // The list shows what's last now, and doesn't count what's gone.
  const last = (await a.call('POST', at, { body: 'gone soon' })).body
  await a.call('DELETE', `${at}/${last.id}`)
  const seen = (await b.call('GET', '/social')).body.conversations[0]
  assert.equal(seen.last.body, 'what?')
  assert.equal(seen.unread, 0)
  ws.close()
})

test('explicit pictures: the setting is private, the mark travels with the message', async () => {
  const a = await signUp('exp_a'), b = await signUp('exp_b'), chat = await befriend(a, b)
  assert.equal((await a.call('GET', '/me')).body.explicit, false)
  assert.equal((await a.call('PATCH', '/me', { explicit: true })).body.explicit, true)
  assert.equal((await a.call('PATCH', '/me', { hue: 9 })).body.explicit, true)
  const got: any[] = [], ws = new WebSocket(`${base.replace('http', 'ws')}/ws`, { headers: { cookie: b.cookie(), origin: base } })
  ws.on('message', d => got.push(JSON.parse(String(d))))
  await new Promise(r => ws.once('open', r))
  const art = { key: 'danbooru:1', source: 'danbooru', title: 't', artist: 'x', artistKey: 'x', tags: [], thumb: 'https://cdn.donmai.us/a.jpg', full: 'https://cdn.donmai.us/a.jpg', url: 'https://danbooru.donmai.us/posts/1', w: 1, h: 1, createdAt: '', explicit: true }
  const m = (await a.call('POST', `/conversations/${chat}/messages`, { attachment: { art } })).body
  assert.equal(m.attachment.explicit, true)
  assert.equal(m.attachment.art.explicit, true)
  await new Promise(r => setTimeout(r, 50))
  assert.equal('explicit' in got.find(e => e.t === 'message').from, false)
  assert.ok(!JSON.stringify((await b.call('GET', '/social')).body.friends).includes('explicit'))
  ws.close()
})

test('presence reaches everyone in a group, friends or not', async () => {
  const a = await signUp('pre_a'), b = await signUp('pre_b'), c = await signUp('pre_c'), d = await signUp('pre_d')
  await befriend(a, b); await befriend(a, c)
  const open = async (who: typeof a, got: any[] = []) => {
    const ws = new WebSocket(`${base.replace('http', 'ws')}/ws`, { headers: { cookie: who.cookie(), origin: base } })
    ws.on('message', x => got.push(JSON.parse(String(x))))
    await new Promise(r => ws.once('open', r))
    return ws
  }
  assert.equal((await a.call('POST', '/conversations', { type: 'group', name: 'G', members: [b.id, c.id] })).status, 201)
  const got: any[] = [], strange: any[] = [], wb = await open(b, got), wd = await open(d, strange), wc = await open(c)
  await new Promise(r => setTimeout(r, 50))
  assert.ok(got.some(e => e.t === 'presence' && e.userId === c.id && e.online))
  assert.deepEqual((await b.call('GET', '/social')).body.online, [c.id])
  assert.ok(!strange.some(e => e.t === 'presence' && e.userId === c.id))
  wc.close()
  await new Promise(r => setTimeout(r, 200))
  assert.deepEqual((await b.call('GET', '/social')).body.online, [])
  wb.close(); wd.close()
})

test('admins: resets, locks and maintenance, and nobody else', async () => {
  const boss = await signUp('boss'), u = await signUp('victim'), other = await signUp('second_boss')
  const login = (username: string, password: string) => { const c = client(); return c.call('POST', '/auth/login', { username, password }).then(r => ({ ...c, ...r })) }
  const listen = async (c: { cookie: () => string }) => {
    const ws = new WebSocket(`${base.replace('http', 'ws')}/ws`, { headers: { cookie: c.cookie() } }), got: any[] = []
    let code = 0, refused = false
    ws.on('message', m => got.push(JSON.parse(String(m)))); ws.on('close', c => { code = c }); ws.on('error', () => { refused = true })
    await new Promise(r => { ws.once('open', r); ws.once('error', r) })
    return { got, refused: () => refused, code: () => code, close: () => ws.close() }
  }
  const until = async (ok: () => unknown) => { for (let i = 0; i < 100 && !ok(); i++) await new Promise(r => setTimeout(r, 20)); assert.ok(ok()) }
  // Not through the website, whatever is sent.
  assert.equal((await u.call('PATCH', '/me', { admin: true, hue: 3 })).body.admin, false)
  for (const [m, p, b] of [['GET', '/admin'], ['POST', `/admin/users/${boss.id}/password`], ['PUT', `/admin/users/${boss.id}/lock`, { on: true }], ['PUT', '/admin/maintenance', { on: true }]] as const) {
    assert.equal((await u.call(m, p, b)).status, 403)
    assert.equal((await client().call(m, p, b)).status, 401)
  }
  db.prepare("UPDATE users SET admin = 1 WHERE username IN ('boss', 'second_boss')").run()
  assert.equal((await boss.call('GET', '/me')).body.admin, true)
  const seen = async () => (await boss.call('GET', '/admin')).body.users.find((x: any) => x.id === u.id)
  assert.equal(JSON.stringify((await boss.call('GET', '/admin')).body).includes('pass"'), false)
  for (const id of [boss.id, other.id]) assert.equal((await boss.call('PUT', `/admin/users/${id}/lock`, { on: true })).status, 403)

  // Lock: out at once, even with the right password, and back after.
  let live = await listen(u)
  assert.equal((await boss.call('PUT', `/admin/users/${u.id}/lock`, { on: true })).status, 204)
  await until(() => live.code() === 4001)
  assert.ok(live.got.some(e => e.t === 'out'))
  assert.equal((await u.call('GET', '/board')).status, 401)
  assert.equal((await login('victim', 'wrong one')).status, 401)
  assert.equal((await login('victim', 'correct horse')).status, 403)
  await boss.call('PUT', `/admin/users/${u.id}/lock`, { on: false })
  assert.equal((await login('victim', 'correct horse')).status, 200)

  // Reset: a temporary password is good for choosing a new one and nothing else.
  const { password } = (await boss.call('POST', `/admin/users/${u.id}/password`)).body
  assert.match(password, /^\w{4}(-\w{4}){3}$/)
  assert.equal((await login('victim', 'correct horse')).status, 401)
  const back = await login('victim', password)
  assert.equal(back.body.mustChange, true)
  assert.equal((await back.call('GET', '/board')).status, 403)
  assert.ok((await listen(back)).refused())
  assert.equal((await seen()).waiting, true)
  assert.equal((await back.call('POST', '/me/password', { password })).status, 400)
  assert.equal((await back.call('POST', '/me/password', { password: 'my own words' })).body.mustChange, false)
  assert.equal((await back.call('GET', '/board')).status, 200)
  assert.equal((await back.call('POST', '/me/password', { password: 'once more please' })).status, 403)
  assert.equal((await login('victim', password)).status, 401)
  assert.equal((await login('victim', 'my own words')).status, 200)

  // Maintenance: closed for everyone but admins.
  live = await listen(back)
  await boss.call('PUT', '/admin/maintenance', { on: true, message: 'Back at nine.' })
  await until(() => live.code() === 4002)
  assert.deepEqual(live.got.at(-1), { t: 'maintenance', message: 'Back at nine.' })
  for (const [c, m, p, b] of [[back, 'GET', '/me'], [back, 'PATCH', '/board', { upsert: [], remove: [] }], [client(), 'GET', '/me'], [client(), 'POST', '/auth/register', { username: 'late', password: 'correct horse' }], [client(), 'POST', '/auth/login', { username: 'victim', password: 'my own words' }]] as const) {
    const r = await c.call(m, p, b)
    assert.equal(r.status, 503); assert.deepEqual(r.body, { maintenance: true, error: 'Back at nine.' })
  }
  assert.ok((await listen(back)).refused())
  assert.equal((await login('boss', 'correct horse')).status, 200)
  assert.equal((await boss.call('GET', '/features')).body.maintenance, true)
  await boss.call('PUT', '/admin/maintenance', { on: false })
  assert.equal((await back.call('GET', '/me')).body.username, 'victim')
})

test('chats: editing, pins, polls, search and muting', async () => {
  const a = await signUp('ed_a'), b = await signUp('ed_b'), c = await signUp('ed_c')
  await befriend(a, b); await befriend(a, c)
  const { id } = (await a.call('POST', '/conversations', { type: 'group', name: 'Talk', members: [b.id] })).body
  const at = `/conversations/${id}`, say = async (who: Client, body: string, more = {}) => (await who.call('POST', `${at}/messages`, { body, ...more })).body
  const all = async (who: Client) => (await who.call('GET', `${at}/messages`)).body, chat = async (who: Client) => (await who.call('GET', '/social')).body.conversations.find((x: any) => x.id === id)
  const m = await say(a, 'Helo wörld https://example.org/x')
  // Editing: your own, never empty, and pings follow the text.
  assert.equal((await b.call('PATCH', `${at}/messages/${m.id}`, { body: 'mine now' })).status, 403)
  assert.equal((await a.call('PATCH', `${at}/messages/${m.id}`, { body: ' ' })).status, 400)
  assert.equal((await c.call('PATCH', `${at}/messages/${m.id}`, { body: 'x' })).status, 404)
  assert.equal((await a.call('PATCH', `${at}/messages/${m.id}`, { body: 'Hello Wörld @ed_b https://example.org/x' })).status, 204)
  const edited = (await all(b))[0]
  assert.deepEqual([edited.edited, edited.mentions], [true, [b.id]])
  // Finding: without caring about accents, and only for people in the chat.
  const find = async (who: Client, q: string) => who.call('GET', `${at}/find?${q}`)
  for (const [q, n] of [['q=WORLD', 1], ['q=100%25', 0], ['what=links', 1], ['what=media', 0], ['q=', 0]] as const) assert.equal((await find(b, q)).body.length, n, q)
  assert.equal((await find(c, 'q=world')).status, 404)
  // Pins are for everyone in the chat.
  assert.equal((await b.call('PUT', `${at}/messages/${m.id}/pin`)).status, 204)
  assert.deepEqual((await a.call('GET', `${at}/pins`)).body.map((x: any) => x.id), [m.id])
  assert.equal((await c.call('GET', `${at}/pins`)).status, 404)
  await a.call('DELETE', `${at}/messages/${m.id}/pin`)
  assert.deepEqual((await a.call('GET', `${at}/pins`)).body, [])
  // Polls.
  assert.equal((await a.call('POST', `${at}/messages`, { attachment: { poll: { title: 'What?', options: ['One', 'one'], multi: false } } })).status, 400)
  const p = await say(a, '', { attachment: { poll: { title: 'What do we watch?', options: ['Frieren', 'Mushishi', 'Nichijou'], multi: false } } })
  assert.deepEqual(p.votes, [[], [], []])
  const vote = (who: Client, choices: number[]) => who.call('PUT', `${at}/messages/${p.id}/vote`, { choices })
  assert.equal((await vote(b, [0, 1])).status, 400)
  assert.equal((await vote(b, [3])).status, 400)
  assert.equal((await vote(c, [1])).status, 404)
  await vote(b, [0]); await vote(b, [1]); await vote(a, [1])
  assert.deepEqual((await all(a)).at(-1).votes, [[], [b.id, a.id], []])
  await vote(b, [])
  assert.deepEqual((await all(a)).at(-1).votes, [[], [a.id], []])
  assert.equal((await find(b, 'q=mushi')).body[0].id, p.id)
  assert.equal((await b.call('PUT', `${at}/messages/${m.id}/vote`, { choices: [0] })).status, 400)
  // Muting is yours alone.
  await b.call('PUT', `${at}/mute`, { muted: 'pings' })
  assert.deepEqual([(await chat(b)).muted, (await chat(a)).muted], ['pings', 'no'])
})

test('who is looking at something shared', async () => {
  const a = await signUp('se_a'), b = await signUp('se_b'), c = await signUp('se_c'), g = (await a.call('POST', '/countdowns', { name: 'Together' })).body, key = `countdowns:${g.id}`
  await b.call('POST', '/countdowns/join', { code: g.code })
  const tab = async (who: Client) => { const got: any[] = [], ws = new WebSocket(`${base.replace('http', 'ws')}/ws`, { headers: { cookie: who.cookie(), origin: base } }); ws.on('message', m => { const e = JSON.parse(String(m)); if (e.t === 'seeing') got.push(e) }); await new Promise(r => ws.once('open', r)); return { got, ws, say: async (...what: unknown[]) => { ws.send(JSON.stringify({ t: 'seeing', what })); await new Promise(r => setTimeout(r, 60)) } } }
  const x = await tab(a), y = await tab(b), y2 = await tab(b), z = await tab(c), last = (t: typeof x) => t.got.at(-1)?.users
  await x.say(key); assert.deepEqual(last(x), [a.id]); assert.equal(y.got.length, 0)
  await y.say(key); assert.deepEqual([last(x), last(y)], [[a.id, b.id], [a.id, b.id]])
  // Not part of it, or nothing that exists.
  await z.say(key, 'users:1', `countdowns:${g.id}; DROP`, 5); assert.deepEqual([z.got.length, last(x)], [0, [a.id, b.id]])
  // Two tabs: there until both are gone.
  await y2.say(key); await y.say(); assert.deepEqual(last(x), [a.id, b.id]); y2.ws.close(); await new Promise(r => setTimeout(r, 80)); assert.deepEqual(last(x), [a.id])
  for (const t of [x, y, z]) t.ws.close()
})

test('people: status, cards, nicknames, blocking, and changing your password', async () => {
  const a = await signUp('pe_a'), b = await signUp('pe_b'), c = await signUp('pe_c')
  await befriend(a, b)
  const social = async (who: Client) => (await who.call('GET', '/social')).body
  await b.call('PATCH', '/me', { mode: 'dnd', status: 'drawing', bio: 'Hi.\nI draw.' })
  assert.deepEqual([(await social(a)).friends[0].mode, (await social(a)).friends[0].status], ['dnd', 'drawing'])
  assert.equal((await a.call('GET', `/users/${b.id}/card`)).body.bio, 'Hi.\nI draw.')
  assert.equal((await c.call('GET', `/users/${b.id}/card`)).status, 404)
  await a.call('PUT', `/users/${b.id}/note`, { nick: 'Bee', note: 'likes tea' })
  assert.deepEqual((await social(a)).notes[b.id], { nick: 'Bee', note: 'likes tea' })
  assert.deepEqual((await social(b)).notes, {})
  await a.call('PUT', `/users/${b.id}/note`, { nick: '', note: '' })
  assert.deepEqual((await social(a)).notes, {})
  // Blocking, inside a group both stay in.
  const { id: g } = (await a.call('POST', '/conversations', { type: 'group', name: 'Both', members: [b.id] })).body
  assert.equal((await a.call('PUT', `/users/${b.id}/block`)).status, 204)
  const [sa, sb] = [await social(a), await social(b)]
  assert.deepEqual([sa.friends, sa.blocked.map((u: any) => u.id), sb.blocked, sb.friends], [[], [b.id], [], []])
  assert.ok(!sa.conversations.some((x: any) => x.type === 'dm'))
  assert.equal((await b.call('POST', '/friends', { username: 'pe_a' })).status, 404)
  assert.equal((await a.call('POST', '/friends', { username: 'pe_b' })).status, 400)
  const said = await b.call('POST', `/conversations/${g}/messages`, { body: 'hey @pe_a' })
  assert.deepEqual(said.body.mentions, [])
  const chat = (await social(a)).conversations.find((x: any) => x.id === g)
  assert.deepEqual([chat.unread, chat.last], [0, null])
  await a.call('DELETE', `/users/${b.id}/block`)
  assert.equal((await b.call('POST', '/friends', { username: 'pe_a' })).status, 200)
  // Password.
  assert.equal((await a.call('POST', '/me/password', { current: 'wrong one', password: 'a new password' })).status, 403)
  assert.equal((await a.call('POST', '/me/password', { password: 'a new password' })).status, 403)
  assert.equal((await a.call('POST', '/me/password', { current: 'correct horse', password: 'correct horse' })).status, 400)
  const other = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'pe_a', password: 'correct horse' }) })
  const cookie = other.headers.get('set-cookie')!.split(';')[0]
  assert.equal((await a.call('POST', '/me/password', { current: 'correct horse', password: 'a new password' })).status, 200)
  assert.equal(await (await fetch(`${base}/api/me`, { headers: { cookie } })).json(), null)
  assert.equal((await a.call('GET', '/me')).body.username, 'pe_a')
})

test('shared folders: for members only, from known sites only', async () => {
  const a = await signUp('al_a'), b = await signUp('al_b'), c = await signUp('al_c')
  const { id, code, count } = (await a.call('POST', '/albums', { name: 'Skies' })).body
  assert.equal(count, 0)
  const art = { key: 'danbooru:77', source: 'danbooru', title: 'Sky', artist: 'someone', artistKey: 'someone', tags: ['sky'], thumb: 'https://cdn.donmai.us/a.jpg', full: 'https://cdn.donmai.us/b.jpg', url: 'https://danbooru.donmai.us/posts/77', w: 10, h: 10, createdAt: '2026-01-01', explicit: false }
  assert.equal((await b.call('PUT', `/albums/${id}/arts`, art)).status, 404)
  assert.equal((await b.call('POST', '/albums/join', { code })).status, 200)
  assert.equal((await b.call('PUT', `/albums/${id}/arts`, art)).status, 204)
  assert.equal((await b.call('PUT', `/albums/${id}/arts`, { ...art, key: 'danbooru:78', full: 'https://evil.example/x.jpg' })).status, 400)
  assert.deepEqual((await a.call('GET', `/albums/${id}/arts`)).body.map((x: any) => [x.art.key, x.by]), [['danbooru:77', b.id]])
  assert.equal((await a.call('GET', '/albums')).body[0].count, 1)
  assert.equal((await c.call('GET', `/albums/${id}/arts`)).status, 404)
  const many = (u: typeof a) => u.call('PUT', `/albums/${id}/arts/many`, { arts: [art, { ...art, key: 'danbooru:79' }, { ...art, key: 'danbooru:80', full: 'https://evil.example/x.jpg' }] })
  assert.equal((await many(c)).status, 404)
  assert.deepEqual((await many(a)).body, { refused: 1 })
  assert.deepEqual((await b.call('GET', `/albums/${id}/arts`)).body.map((x: any) => [x.art.key, x.by]), [['danbooru:79', a.id], ['danbooru:77', b.id]])
  await a.call('DELETE', `/albums/${id}/arts/danbooru:79`)
  await a.call('DELETE', `/albums/${id}/arts/danbooru:77`)
  assert.deepEqual((await b.call('GET', `/albums/${id}/arts`)).body, [])
})

test('boards: up to 60 blocks each, and deleting one takes its blocks along', async () => {
  const a = await signUp('bo_a'), b = await signUp('bo_b')
  const block = (id: string, board?: string, config = {}) => ({ id, type: 'note', x: 0, y: 0, w: 200, h: 200, z: 1, config, ...(board && { board }) })
  const put = (upsert: any[]) => a.call('PATCH', '/board', { upsert, remove: [] })
  assert.deepEqual((await a.call('GET', '/boards')).body, [{ id: 'main', name: 'Home' }])
  await a.call('PUT', '/boards/two', { name: 'Art' }); await a.call('PUT', '/boards/main', { name: 'Start' })
  assert.deepEqual((await a.call('GET', '/boards')).body, [{ id: 'main', name: 'Start' }, { id: 'two', name: 'Art' }])
  assert.deepEqual((await b.call('GET', '/boards')).body, [{ id: 'main', name: 'Home' }])
  const many = Array.from({ length: 60 }, (_, i) => block(`m${i}`, i % 2 ? 'main' : undefined))
  assert.equal((await put(many)).status, 204)
  assert.equal((await put([block('extra')])).status, 400)
  assert.equal((await put([block('x', 'two'), { ...block('p', 'two', { pin: { x: 1 } }), type: 'chat' }])).status, 204)
  assert.equal((await a.call('DELETE', '/boards/main')).status, 400)
  await a.call('PATCH', '/board', { upsert: [], remove: ['m0'] })
  await a.call('DELETE', '/boards/two')
  const left = (await a.call('GET', '/board')).body.map((x: any) => x.id)
  assert.deepEqual([left.length, left.includes('x'), left.includes('p')], [60, false, true])
})

const pals = async (a: any, b: any, name: string) => { await a.call('POST', '/friends', { username: name }); await b.call('POST', `/friends/${a.id}/accept`) }

test('activity: only for friends, only what was turned on, and gone once turned off', async () => {
  const a = await signUp('ac_a'), b = await signUp('ac_b'), c = await signUp('ac_c')
  await pals(a, b, 'ac_b')
  const seen = async (who: any) => (await who.call('GET', '/activity')).body.map((x: any) => [x.kind, x.art?.key ?? x.url ?? x.title])
  const art = (n: number, host = 'cdn.donmai.us') => ({ key: `danbooru:${n}`, source: 'danbooru', title: 'Sky', artist: 'someone', artistKey: 'someone', tags: ['sky'], thumb: `https://${host}/a.jpg`, full: `https://${host}/b.jpg`, url: `https://danbooru.donmai.us/posts/${n}`, w: 10, h: 10, createdAt: '2026-01-01T00:00:00Z' })
  const watch = { url: 'https://youtu.be/aqz-KE-bpKQ', title: 'Bunny' }
  // Nothing before it's turned on.
  await a.call('PUT', '/saves', art(1)); await a.call('POST', '/activity/watched', watch)
  assert.deepEqual([await seen(b), (await a.call('GET', '/me')).body.shares], [[], []])
  assert.equal((await a.call('PUT', '/activity/shares', { shares: ['everything'] })).status, 400)
  assert.deepEqual((await a.call('PUT', '/activity/shares', { shares: ['saved', 'finished'] })).body.shares, ['saved', 'finished'])
  await a.call('PUT', '/saves', art(2)); await a.call('PUT', '/saves', art(3)); await a.call('PUT', '/saves', art(4, 'evil.example')); await a.call('POST', '/activity/watched', watch)
  await a.call('DELETE', '/saves/danbooru:2')
  assert.deepEqual([await seen(b), await seen(c), await seen(a)], [[['saved', 'danbooru:3']], [], []])
  // Checklist entries, but only from their own lists.
  const mine = (await a.call('POST', '/lists', { name: 'Shows' })).body, theirs = (await b.call('POST', '/lists', { name: 'Secret' })).body
  await a.call('POST', '/lists/join', { code: theirs.code })
  const x = (await a.call('POST', `/lists/${mine.id}/items`, { id: 'entry-one', text: 'Frieren', pos: 1 })).body, y = (await b.call('POST', `/lists/${theirs.id}/items`, { id: 'entry-two', text: 'Hidden', pos: 1 })).body
  await a.call('PATCH', `/lists/${mine.id}/items/${x.id}`, { done: true }); await a.call('PATCH', `/lists/${theirs.id}/items/${y.id}`, { done: true })
  assert.deepEqual(await seen(b), [['finished', 'Frieren'], ['saved', 'danbooru:3']])
  await a.call('PUT', '/activity/shares', { shares: ['watched'] }); await a.call('POST', '/activity/watched', watch); await a.call('POST', '/activity/watched', watch)
  assert.deepEqual(await seen(b), [['watched', watch.url]])
  // A name that's only known later takes the place of the old one.
  await a.call('POST', '/activity/watched', { ...watch, title: 'Big Buck Bunny' }); assert.deepEqual([await seen(b), (await b.call('GET', '/activity')).body[0].title], [[['watched', watch.url]], 'Big Buck Bunny'])
  await a.call('DELETE', `/friends/${b.id}`)
  assert.deepEqual(await seen(b), [])
})

test('drawings: strokes for members, own ones can be taken back, only the owner clears', async () => {
  const a = await signUp('dr_a'), b = await signUp('dr_b'), c = await signUp('dr_c')
  const d = (await a.call('POST', '/drawings', { name: 'Doodles' })).body, at = `/drawings/${d.id}/strokes`
  await b.call('POST', '/drawings/join', { code: d.code })
  const stroke = (id: string, more = {}) => ({ id, color: '#7c3aed', size: 6, erase: false, points: [1, 2, 100, 30, 40, 100], ...more })
  assert.equal((await a.call('POST', at, stroke('stroke-a'))).status, 204)
  assert.equal((await b.call('POST', at, stroke('stroke-b'))).status, 204)
  assert.equal((await b.call('POST', at, stroke('stroke-b'))).status, 204)
  assert.equal((await b.call('POST', at, stroke('stroke-c', { points: [1, 2] }))).status, 400)
  assert.equal((await b.call('POST', at, stroke('stroke-c', { color: 'url(x)' }))).status, 400)
  assert.equal((await c.call('POST', at, stroke('stroke-c'))).status, 404)
  assert.equal((await c.call('GET', at)).status, 404)
  await b.call('DELETE', `${at}/stroke-a`)
  assert.deepEqual((await a.call('GET', at)).body.map((s: any) => [s.id, s.by]), [['stroke-a', a.id], ['stroke-b', b.id]])
  await b.call('DELETE', `${at}/stroke-b`)
  assert.equal((await b.call('DELETE', at)).status, 403)
  assert.equal((await a.call('GET', at)).body.length, 1)
  assert.equal((await a.call('DELETE', at)).status, 204)
  assert.deepEqual((await a.call('GET', at)).body, [])
})

test('countdowns: anyone in it sets the time', async () => {
  const a = await signUp('co_a'), b = await signUp('co_b')
  const c = (await a.call('POST', '/countdowns', { name: 'Concert' })).body
  assert.deepEqual([c.at, c.yearly], [null, false])
  assert.equal((await b.call('PUT', `/countdowns/${c.id}/when`, { at: 1, yearly: true })).status, 404)
  await b.call('POST', '/countdowns/join', { code: c.code })
  assert.equal((await b.call('PUT', `/countdowns/${c.id}/when`, { at: 1_900_000_000_000, yearly: true })).status, 204)
  const got = (await a.call('GET', '/countdowns')).body[0]
  assert.deepEqual([got.at, got.yearly], [1_900_000_000_000, true])
})

test('guessing: only the host knows the character until it’s out', async () => {
  const a = await signUp('gu_a'), b = await signUp('gu_b'), c = await signUp('gu_c')
  const g = (await a.call('POST', '/games', { name: 'Who' })).body, at = `/games/${g.id}`
  for (const x of [b, c]) await x.call('POST', '/games/join', { code: g.code })
  const who = { id: 5, name: 'Edward Elric', first: 'Edward', native: 'エドワード・エルリック', others: ['Fullmetal Alchemist'], image: 'https://s4.anilist.co/file/x.png', url: 'https://anilist.co/character/5', series: 'Fullmetal Alchemist', kind: 'Anime', gender: 'Male', fans: 9 }
  const now = async (x: any) => (await x.call('GET', '/games')).body[0]
  assert.equal((await a.call('PUT', `${at}/character`, { ...who, image: 'https://evil.example/x.png' })).status, 400)
  assert.equal((await a.call('PUT', `${at}/character`, who)).status, 204)
  assert.equal((await now(a)).secret.name, 'Edward Elric')
  assert.ok(!JSON.stringify((await b.call('GET', '/games')).body).includes('Elric'))
  assert.deepEqual([(await now(b)).on, (await now(b)).used], [true, []])
  assert.equal((await a.call('POST', `${at}/guesses`, { text: 'Edward' })).status, 400)
  await b.call('POST', `${at}/guesses`, { text: 'Does he have blond hair?' })
  const first = (await now(b)).guesses[0]
  assert.equal((await b.call('PATCH', `${at}/guesses/${first.id}`, { answer: 'yes' })).status, 403)
  assert.equal((await b.call('POST', `${at}/hint`, { hint: 'series' })).status, 403)
  await a.call('PATCH', `${at}/guesses/${first.id}`, { answer: 'yes' }); await a.call('POST', `${at}/hint`, { hint: 'letters' })
  assert.deepEqual([(await now(c)).guesses[0].answer, (await now(c)).hints], ['yes', { letters: 'E_____ E____' }])
  await c.call('POST', `${at}/guesses`, { text: 'Elric?' })
  assert.equal((await now(c)).open, false)
  await c.call('POST', `${at}/guesses`, { text: 'is it edward elric??' })
  const end = await now(b)
  assert.deepEqual([end.open, end.winner, end.wins, end.secret.name], [true, c.id, { [c.id]: 1 }, 'Edward Elric'])
  assert.equal((await b.call('POST', `${at}/guesses`, { text: 'Edward' })).status, 409)
  // A host who leaves gives it away.
  await b.call('PUT', `${at}/character`, { ...who, id: 6, name: 'Alphonse Elric', first: 'Alphonse' })
  await b.call('DELETE', `${at}/members/${b.id}`)
  assert.deepEqual([(await now(a)).open, (await now(a)).secret.name], [true, 'Alphonse Elric'])
})

test('guessing: looks, own hints, handing over and closing', async () => {
  const a = await signUp('gl_a'), b = await signUp('gl_b'), c = await signUp('gl_c'), at = async () => (await a.call('POST', '/games', { name: 'Looks' })).body
  const g = await at(), p = `/games/${g.id}`; for (const x of [b, c]) await x.call('POST', '/games/join', { code: g.code })
  const now = async (x: any) => (await x.call('GET', '/games')).body[0], who = { id: 5, name: 'Yor Forger', first: 'Yor', native: '', others: [], image: 'https://s4.anilist.co/file/x.png', url: 'https://anilist.co/character/5', series: 'SPY x FAMILY', kind: 'Anime', gender: 'Female', fans: 9 }
  const traits = { hair: ['black'], eyes: ['red'], length: ['long'], unsure: [] }
  await a.call('PUT', `${p}/character`, who); await b.call('POST', `${p}/guesses`, { text: 'black hair?' }); assert.equal((await now(b)).guesses[0].answer, null)
  assert.equal((await b.call('PUT', `${p}/traits`, { of: 5, traits })).status, 403)
  assert.equal((await a.call('PUT', `${p}/traits`, { of: 5, traits: { ...traits, hair: ['<b>'] } })).status, 400)
  assert.equal((await a.call('PUT', `${p}/traits`, { of: 5, traits })).status, 204)
  let s = await now(b); assert.deepEqual([s.guesses[0].answer, s.guesses[0].auto, s.asks, s.secret], ['yes', true, ['hair', 'eyes', 'length'], null]); assert.ok(!JSON.stringify(s).includes('red'))
  await b.call('POST', `${p}/guesses`, { text: 'Does she have blue hair?' }); s = await now(b); assert.equal(s.guesses[1].answer, 'no')
  await a.call('PATCH', `${p}/guesses/${s.guesses[1].id}`, { answer: 'partly' }); s = await now(b); assert.deepEqual([s.guesses[1].answer, s.guesses[1].auto], ['partly', undefined])
  // Asking only asks.
  assert.equal((await b.call('POST', `${p}/asks`, { trait: 'eyes' })).status, 400); assert.equal((await b.call('POST', `${p}/hint`, { hint: 'looks', trait: 'eyes' })).status, 403); assert.equal((await a.call('POST', `${p}/asks`, { ask: 'any' })).status, 400)
  assert.equal((await b.call('POST', `${p}/asks`, { ask: 'looks', trait: 'eyes' })).status, 204); s = await now(c); assert.deepEqual([s.hints, s.guesses[2].ask, s.guesses[2].trait, s.guesses[2].reply], [{}, 'looks', 'eyes', undefined]); assert.ok(!JSON.stringify(s).includes('Red'))
  assert.equal((await b.call('POST', `${p}/asks`, { ask: 'series' })).status, 409); assert.equal((await c.call('POST', `${p}/asks`, { ask: 'looks', trait: 'eyes' })).status, 409); assert.equal((await c.call('POST', `${p}/asks`, { ask: 'any' })).status, 204)
  assert.equal((await c.call('POST', `${p}/asks/${s.guesses[2].id}/decline`)).status, 403); assert.equal((await a.call('PATCH', `${p}/guesses/${s.guesses[2].id}`, { answer: 'right' })).status, 404)
  await a.call('POST', `${p}/hint`, { hint: 'looks', trait: 'eyes' }); s = await now(c); assert.deepEqual([s.hints.traits, s.guesses[2].done, s.guesses[3].done, s.asks], [{ eyes: 'Red' }, 'given', 'given', ['hair', 'length']])
  await b.call('POST', `${p}/asks`, { ask: 'series' }); s = await now(b); assert.equal((await a.call('POST', `${p}/asks/${s.guesses.at(-1).id}/decline`)).status, 204); s = await now(b); assert.deepEqual([s.guesses.at(-1).done, s.hints.series], ['declined', undefined])
  assert.equal((await a.call('POST', `${p}/hint`, { hint: 'looks', trait: 'hair' })).status, 204); assert.equal((await b.call('POST', `${p}/hint`, { hint: 'own', text: 'x' })).status, 403); assert.equal((await a.call('POST', `${p}/hint`, { hint: 'own', text: ' ' })).status, 400)
  await a.call('POST', `${p}/hint`, { hint: 'own', text: 'She has two jobs' }); assert.deepEqual((await now(b)).hints, { traits: { eyes: 'Red', hair: 'Black' }, own: ['She has two jobs'] })
  s = await now(b); const told = s.guesses.filter((x: any) => x.hint); assert.deepEqual(told.map((x: any) => [x.by, x.text, x.reply]), [[a.id, 'Eye colour', 'Red'], [a.id, 'Hair colour', 'Black'], [a.id, '', 'She has two jobs']]); assert.equal((await a.call('PATCH', `${p}/guesses/${told[0].id}`, { answer: 'right' })).status, 404)
  // Handing over.
  assert.equal((await a.call('PUT', `${p}/next`, { to: b.id })).status, 409); await a.call('POST', `${p}/reveal`)
  assert.equal((await b.call('PUT', `${p}/next`, { to: b.id })).status, 403); assert.equal((await a.call('PUT', `${p}/next`, { to: 99999 })).status, 404)
  assert.equal((await a.call('PUT', `${p}/next`, { to: b.id })).status, 204); assert.equal((await now(c)).next, b.id)
  assert.equal((await b.call('PUT', `${p}/next`, { to: c.id })).status, 204); assert.equal((await c.call('PUT', `${p}/character`, { ...who, id: 6 })).status, 204); s = await now(c); assert.deepEqual([s.next, s.host, s.hints], [null, c.id, {}])
  await c.call('POST', `${p}/reveal`); await c.call('PUT', `${p}/next`, { to: b.id }); await b.call('DELETE', `${p}/members/${b.id}`); assert.equal((await now(a)).next, null)
  // Closing.
  assert.equal((await c.call('DELETE', p)).status, 403); assert.equal((await a.call('DELETE', p)).status, 204)
  assert.deepEqual([(await a.call('GET', '/games')).body, (await c.call('GET', '/games')).body], [[], []])
})

test('the accent colour is kept with the account', async () => {
  const a = await signUp('hue_a')
  assert.equal((await a.call('GET', '/me')).body.accent, 300)
  for (const accent of [-1, 360, 1.5, 'red']) assert.equal((await a.call('PATCH', '/me', { accent })).status, 400)
  await a.call('PATCH', '/me', { accent: 0 }); assert.equal((await a.call('GET', '/me')).body.accent, 0)
})

test('radio: Spotify songs, previews, and a shared Jam', async () => {
  const a = await signUp('sp_a'), b = await signUp('sp_b'), c = await signUp('sp_c')
  const r = (await a.call('POST', '/rooms', { name: 'Mix', radio: true })).body, at = `/rooms/${r.id}`
  await b.call('POST', '/rooms/join', { code: r.code })
  const now = async () => (await a.call('GET', '/rooms')).body.find((x: any) => x.id === r.id)
  const song = (n: number) => ({ url: `https://open.spotify.com/track/${String(n).padStart(22, '0')}`, title: `Song ${n}` })
  assert.equal((await a.call('POST', `${at}/songs`, { songs: [song(1), song(2), song(3)] })).body.added, 3)
  assert.equal((await a.call('POST', `${at}/songs`, { songs: [{ url: 'https://evil.example/track/0000000000000000000000', title: 'x' }] })).status, 400)
  let s = await now(); const [x, y] = s.queue.map((v: any) => v.id)
  assert.deepEqual([s.queue.length, s.queue[1].title, s.state.video.id], [3, 'Song 2', x])
  // The end of a preview counts only while nobody who's there hears the whole song.
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws`, { headers: { cookie: b.cookie(), origin: base } }); await new Promise(done => ws.once('open', done))
  ws.send(JSON.stringify({ t: 'rooms', ids: [r.id] })); await new Promise(done => setTimeout(done, 60))
  await b.call('POST', `${at}/full`, { video: x })
  const over = () => a.call('POST', `${at}/next`, { from: x, ended: true, preview: true, rev: s.state.rev })
  await over(); assert.equal((await now()).state.video.id, x)
  ws.close(); await new Promise(done => setTimeout(done, 80)); await over(); assert.equal((await now()).state.video.id, y)
  // A Jam pauses the radio. Only its host says what's on.
  const url = 'https://open.spotify.com/socialsession/AbC123?si=x_1', on = { title: 'T', artist: 'A', cover: 'https://i.scdn.co/image/ab67', url: song(1).url, pos: 3, duration: 200, playing: true }
  for (const bad of ['https://evil.example/socialsession/A', 'https://open.spotify.com.evil.example/socialsession/A', 'javascript:alert(1)']) assert.equal((await a.call('PUT', `${at}/jam`, { url: bad })).status, 400)
  assert.equal((await c.call('PUT', `${at}/jam`, { url })).status, 404)
  await b.call('PUT', `${at}/jam`, { url }); s = await now()
  assert.deepEqual([s.jam, s.state.playing], [{ url, by: b.id, now: null }, false])
  assert.equal((await a.call('PUT', `${at}/jam/now`, { now: on })).status, 403)
  assert.equal((await b.call('PUT', `${at}/jam/now`, { now: { ...on, cover: 'https://evil.example/x' } })).status, 400)
  await b.call('PUT', `${at}/jam/now`, { now: on }); assert.equal((await now()).jam.now.title, 'T')
  await a.call('DELETE', `${at}/jam`); assert.equal((await now()).jam, null)
  // Setting it up is for admins.
  assert.equal((await a.call('PUT', '/admin/spotify', { client: 'a'.repeat(32) })).status, 403)
})

test('radio: the playlist stays and goes round', async () => {
  const a = await signUp('ra_a')
  const r = (await a.call('POST', '/rooms', { name: 'Mix', radio: true })).body, at = `/rooms/${r.id}`
  assert.equal(r.radio, true)
  for (const v of ['aqz-KE-bpKQ', 'dQw4w9WgXcQ', 'jNQXAC9IVRw']) await a.call('POST', `${at}/videos`, { url: `https://youtu.be/${v}`, later: true })
  const now = async () => (await a.call('GET', '/rooms')).body.find((x: any) => x.id === r.id)
  let s = await now()
  const [x, y, z] = s.queue.map((v: any) => v.id)
  assert.deepEqual([s.queue.length, s.state.video.id], [3, x])
  // Two browsers report the same end.
  await a.call('POST', `${at}/next`, { from: x, ended: true, rev: s.state.rev }); await a.call('POST', `${at}/next`, { from: x, ended: true, rev: s.state.rev })
  s = await now(); assert.deepEqual([s.queue.length, s.state.video.id], [3, y])
  await a.call('PUT', `${at}/order`, { ids: [y, x, z] }); await a.call('PATCH', `${at}/videos/${x}`, { title: 'Big Buck Bunny' })
  s = await now(); assert.deepEqual(s.queue.map((v: any) => [v.id, v.title]), [[y, undefined], [x, 'Big Buck Bunny'], [z, undefined]])
  await a.call('POST', `${at}/next`, { from: y, to: z }); await a.call('POST', `${at}/next`, { from: z })
  assert.equal((await now()).state.video.id, y)
  await a.call('DELETE', `${at}/videos/${y}`); assert.equal((await now()).state.video.id, x)
  await a.call('DELETE', `${at}/videos/${x}`); await a.call('DELETE', `${at}/videos/${z}`)
  s = await now(); assert.deepEqual([s.queue, s.state.video], [[], null])
})

test('shared boards: everyone arranges the same blocks, and what’s placed there is open to them', async () => {
  const a = await signUp('dk_a'), b = await signUp('dk_b'), c = await signUp('dk_c')
  const d = (await a.call('POST', '/desks', { name: 'Ours' })).body, at = `/desks/${d.id}/blocks`
  const put = (x: any, patch: any) => x.call('PATCH', at, { add: [], change: [], remove: [], ...patch }), has = async (x: any) => (await x.call('GET', at)).body
  const l = (await a.call('POST', '/lists', { name: 'Mine' })).body, secret = (await c.call('POST', '/lists', { name: 'Secret' })).body
  const block = (id: string, more = {}) => ({ id, type: 'danbooru', x: 0, y: 0, w: 400, h: 400, z: 1, config: { tags: ['cat'], explicit: true }, ...more })
  assert.equal((await put(b, { add: [block('one')] })).status, 404)
  assert.equal((await b.call('GET', at)).status, 404)
  assert.equal((await put(a, { add: [block('one'), block('two', { type: 'checklist', config: { list: l.id } })] })).status, 204)
  assert.deepEqual((await has(a))[0].config, { tags: ['cat'] })
  // Joining opens the checklist too.
  await b.call('POST', '/desks/join', { code: d.code })
  assert.deepEqual((await b.call('GET', '/lists')).body.map((x: any) => x.id), [l.id])
  await Promise.all([put(a, { change: [{ id: 'one', top: { x: 48 }, config: {} }] }), put(b, { change: [{ id: 'one', top: {}, config: { tags: ['dog'], explicit: true } }] })])
  const one = (await has(b)).find((x: any) => x.id === 'one')
  assert.deepEqual([one.x, one.config], [48, { tags: ['dog'] }])
  // A number doesn't open a list the person isn't on.
  await put(b, { add: [block('three', { type: 'checklist', config: { list: secret.id } })] })
  assert.ok(!(await a.call('GET', '/lists')).body.some((x: any) => x.id === secret.id)); assert.ok(!(await b.call('GET', '/lists')).body.some((x: any) => x.id === secret.id))
  assert.equal((await put(a, { change: [{ id: 'one', top: { x: 'left' }, config: {} }] })).status, 400)
  assert.equal((await put(a, { add: [block('big', { config: { text: 'x'.repeat(70_000) } })] })).status, 400)
  assert.equal((await put(a, { change: [{ id: 'gone', top: { x: 1 }, config: {} }] })).status, 204)
  await put(b, { remove: ['one', 'three'] })
  assert.deepEqual((await has(a)).map((x: any) => x.id), ['two'])
  assert.equal((await put(a, { add: Array.from({ length: 60 }, (_, i) => block(`n${i}`)) })).status, 400)
  assert.equal((await has(a)).length, 1)
  await a.call('DELETE', `/desks/${d.id}/members/${b.id}`)
  assert.equal((await b.call('GET', at)).status, 404)
  assert.deepEqual((await b.call('GET', '/desks/blocks')).body, {})
})

test('templates: only the layout is kept, and a code hands over a copy', async () => {
  const a = await signUp('tp_a'), b = await signUp('tp_b')
  const blocks = [{ id: 'n', type: 'note', x: 0, y: 0, w: 300, h: 300, z: 1, config: { text: 'my secret' } }, { id: 'l', type: 'checklist', x: 400, y: 0, w: 300, h: 300, z: 1, board: 'q', config: { list: 7 } }, { id: 'c', type: 'chat', x: 800, y: 0, w: 300, h: 300, z: 1, config: { open: 3 } }]
  const t = (await a.call('POST', '/templates', { name: 'Desk', notes: false, blocks })).body
  assert.ok(!JSON.stringify(t).includes('secret'))
  assert.deepEqual(t.blocks.map((x: any) => x.config), [{ text: '' }, {}, {}])
  const found = (await b.call('POST', '/templates/find', { code: t.code.toLowerCase().replace('-', ' ') })).body
  assert.deepEqual([found.name, found.blocks.length, typeof found.by], ['Desk', 3, 'string'])
  assert.equal((await b.call('POST', '/templates/find', { code: 'AAAA-AAAA' })).status, 404)
  await b.call('DELETE', `/templates/${t.id}`)
  assert.equal((await a.call('GET', '/templates')).body.length, 1)
  await a.call('DELETE', `/templates/${t.id}`)
  assert.deepEqual((await a.call('GET', '/templates')).body, [])
  assert.equal((await a.call('POST', '/templates', { name: 'Empty', notes: false, blocks: [] })).status, 400)
})

test('galleries: private on own boards, shared on shared ones, copies are separate', async () => {
  const [a, b, c] = await Promise.all(['gala', 'galb', 'galc'].map(n => signUp(n)))
  const block = (id: string, config = {}) => ({ id, type: 'gallery', x: 0, y: 0, w: 480, h: 480, z: 1, config })
  await a.call('PATCH', '/board', { upsert: [block('g1')], remove: [] })
  const g = (await a.call('POST', '/gallerys', { block: 'g1' })).body
  assert.equal((await a.call('POST', '/gallerys', { block: 'g1' })).body.id, g.id)
  const up = await raw(a, 'POST', `/gallerys/${g.id}/files?w=4&h=3`, PNG), file = (await up.json() as any).id as string, src = `/api/files/${file}`, pic = { id: 'picture-1', pos: 1, src, w: 4, h: 3 }
  assert.equal((await raw(b, 'POST', `/gallerys/${g.id}/files?w=4&h=3`, PNG)).status, 404)
  assert.equal((await a.call('POST', `/gallerys/${g.id}/pics`, pic)).status, 201)
  assert.equal((await a.call('POST', `/gallerys/${g.id}/pics`, { ...pic, id: 'picture-2' })).status, 400)
  for (const bad of ['http://x.example/a.png', 'javascript:alert(1)', '/api/files/../x']) assert.equal((await a.call('POST', `/gallerys/${g.id}/pics`, { ...pic, id: 'picture-3', src: bad })).status, 400)
  assert.deepEqual((await a.call('GET', '/me/avatars')).body, [])
  // No way in from outside.
  assert.equal((await b.call('POST', '/gallerys/join', { code: g.code })).status, 404); assert.equal((await b.call('POST', '/gallerys', { block: 'mine', from: g.id })).status, 404)
  // A copied block gets pictures of its own.
  const copy = (await a.call('POST', '/gallerys', { block: 'g2', from: g.id })).body
  assert.notEqual(copy.id, g.id); assert.notEqual(copy.pics[0].src, src); assert.equal((await raw(a, 'GET', copy.pics[0].src.slice(4))).status, 200)
  // Onto a shared board: it comes along, and everyone there has it.
  const d = (await a.call('POST', '/desks', { name: 'Ours' })).body
  await b.call('POST', '/desks/join', { code: d.code })
  await a.call('PATCH', `/desks/${d.id}/blocks`, { add: [block('g1', { id: g.id })], change: [], remove: [] }); await a.call('PATCH', '/board', { upsert: [], remove: ['g1'] })
  const seen = async (who: Client) => (await who.call('GET', '/gallerys')).body.map((x: any) => [x.id, x.desk, x.block, x.pics.length])
  assert.deepEqual(await seen(b), [[g.id, d.id, 'g1', 1]]); assert.equal((await raw(b, 'GET', `/files/${file}`)).status, 200); assert.equal((await raw(c, 'GET', `/files/${file}`)).status, 404)
  // Someone who joins later has it too.
  await c.call('POST', '/desks/join', { code: d.code }); assert.equal((await seen(c)).length, 1)
  // Removing and undoing that.
  assert.equal((await b.call('DELETE', `/gallerys/${g.id}/pics/picture-1`)).status, 204); assert.equal((await b.call('POST', `/gallerys/${g.id}/pics`, pic)).status, 201)
  assert.equal((await b.call('PATCH', `/gallerys/${g.id}/pics/picture-1`, { pos: 5, explicit: true })).body.explicit, true)
  // A second one on the board, made from the first, is separate and named in the block.
  await b.call('PATCH', `/desks/${d.id}/blocks`, { add: [block('g3', { id: g.id })], change: [], remove: [] })
  const third = (await a.call('GET', `/desks/${d.id}/blocks`)).body.find((x: any) => x.id === 'g3').config.id; assert.notEqual(third, g.id)
  // Taken off again, bob has a copy, and it stays private.
  await b.call('PATCH', `/desks/${d.id}/blocks`, { add: [], change: [], remove: ['g1'] }); await b.call('PATCH', '/board', { upsert: [block('g1', { id: g.id })], remove: [] })
  const his = (await b.call('POST', '/gallerys', { block: 'g1', from: g.id })).body
  assert.notEqual(his.id, g.id); assert.deepEqual([his.desk, his.members.length, his.pics.length], [null, 1, 1])
  await b.call('DELETE', `/gallerys/${his.id}/pics/picture-1`)
  // Put back, it brings what it has now.
  await b.call('PATCH', `/desks/${d.id}/blocks`, { add: [block('g1', { id: his.id })], change: [], remove: [] })
  assert.deepEqual((await seen(c)).filter((x: any) => x[2] === 'g1'), [[his.id, d.id, 'g1', 0]])
  // Leaving the board means leaving its pictures.
  await c.call('DELETE', `/desks/${d.id}/members/${c.id}`); assert.deepEqual(await seen(c), []); assert.equal((await raw(c, 'GET', `/files/${file}`)).status, 404)
})
test('frames: hold one picture or video, shared and copied like galleries', async () => {
  const [a, b] = await Promise.all(['fraa', 'frab'].map(n => signUp(n))), film = Buffer.concat([Buffer.from('\0\0\0\x20ftypisom', 'latin1'), Buffer.alloc(200)])
  const d = (await a.call('POST', '/desks', { name: 'Ours' })).body; await b.call('POST', '/desks/join', { code: d.code })
  const block = (id: string, config = {}) => ({ id, type: 'frame', x: 0, y: 0, w: 288, h: 240, z: 1, config })
  await a.call('PATCH', '/board', { upsert: [block('h1')], remove: [] })
  const g = (await a.call('POST', '/gallerys', { block: 'h1', frame: true })).body; assert.equal(g.name, 'Frame')
  const src = `/api/files/${(await (await raw(a, 'POST', `/gallerys/${g.id}/files?w=4&h=3`, film)).json() as any).id}`
  // Whether it's a film is the server's to say.
  assert.equal((await a.call('POST', `/gallerys/${g.id}/pics`, { id: 'picture-1', pos: 1, src, w: 4, h: 3 })).body.video, true)
  assert.equal((await a.call('POST', `/gallerys/${g.id}/pics`, { id: 'picture-2', pos: 1, src: 'https://example.com/a.png', w: 4, h: 3, video: true })).body.video, undefined)
  const copy = (await a.call('POST', '/gallerys', { block: 'h2', from: g.id })).body; assert.deepEqual([copy.name, copy.pics[0].video], ['Frame', true])
  await a.call('PATCH', `/desks/${d.id}/blocks`, { add: [block('h1', { id: g.id, ratio: 1.5 })], change: [], remove: [] })
  assert.deepEqual((await b.call('GET', '/gallerys')).body.map((x: any) => [x.desk, x.block]), [[d.id, 'h1']]); assert.equal((await raw(b, 'GET', src.slice(4))).status, 200)
})
test('galleries: places in the free layout are shared, and moves are passed on live', async () => {
  const [a, b, c] = await Promise.all(['frea', 'freb', 'frec'].map(n => signUp(n)))
  const d = (await a.call('POST', '/desks', { name: 'Ours' })).body; await b.call('POST', '/desks/join', { code: d.code })
  await a.call('PATCH', `/desks/${d.id}/blocks`, { add: [{ id: 'f1', type: 'gallery', x: 0, y: 0, w: 480, h: 480, z: 1, config: {} }], change: [], remove: [] })
  const g = (await a.call('POST', '/gallerys', { block: 'f1', desk: d.id })).body, at = { x: 10.5, y: -20, w: 300, r: 45, z: 3 }, src = 'https://example.com/a.png'
  assert.deepEqual((await a.call('POST', `/gallerys/${g.id}/pics`, { id: 'picture-1', pos: 1, src, w: 4, h: 3, at })).body.at, at)
  await a.call('POST', `/gallerys/${g.id}/pics`, { id: 'picture-2', pos: 2, src, w: 4, h: 3 })
  const places = async (who: Client) => Object.fromEntries((await who.call('GET', '/gallerys')).body.find((x: any) => x.id === g.id).pics.map((p: any) => [p.id, p.at ?? null]))
  assert.equal((await b.call('PUT', `/gallerys/${g.id}/places`, { 'picture-1': { ...at, x: 99 }, 'picture-2': at, 'picture-9': at })).status, 204)
  assert.deepEqual(await places(a), { 'picture-1': { ...at, x: 99 }, 'picture-2': at })
  // Undoing takes a place away again.
  await a.call('PUT', `/gallerys/${g.id}/places`, { 'picture-2': null }); assert.equal((await places(b))['picture-2'], null)
  assert.equal((await c.call('PUT', `/gallerys/${g.id}/places`, { 'picture-1': at })).status, 404)
  for (const bad of [{ w: 0 }, { x: 1e9 }, { r: 900 }, { z: 0.5 }]) assert.equal((await a.call('PUT', `/gallerys/${g.id}/places`, { 'picture-1': { ...at, ...bad } })).status, 400)
  // Marking a picture keeps its place, and a copy of the block has it too.
  assert.equal((await a.call('PATCH', `/gallerys/${g.id}/pics/picture-1`, { explicit: true })).body.at.x, 99)
  assert.equal((await a.call('POST', '/gallerys', { block: 'f2', from: g.id })).body.pics[0].at.x, 99)
})
test('the look is saved with the account, and nobody else hears about it', async () => {
  const a = await signUp('looka'), look = { back: 'stars', clear: 30, round: 1.5, text: 1.12, calm: true, skin: 'neon', tint: [40, 1.2], pic: null }
  assert.deepEqual((await a.call('GET', '/me')).body.look, { back: 'dots', clear: 0, round: 1, text: 1, calm: false, skin: 'plain', tint: null, pic: null })
  assert.equal((await a.call('PATCH', '/me', { look })).status, 200); assert.deepEqual((await a.call('GET', '/me')).body.look, look)
  await a.call('PATCH', '/me', { bio: 'hi' }); assert.deepEqual((await a.call('GET', '/me')).body.look, look)
  for (const bad of [{ clear: 100 }, { back: 'fire' }, { text: 9 }, { tint: [40, 9] }, { skin: 'fur' }]) assert.equal((await a.call('PATCH', '/me', { look: { ...look, ...bad } })).status, 400)
})
test('big files arrive in pieces, in any order', async () => {
  const [a, b] = await Promise.all(['piea', 'pieb'].map(n => signUp(n))), chat = await befriend(a, b)
  const film = Buffer.alloc(PIECE * 2 + 5000, 7); Buffer.from('\0\0\0\x20ftypisom', 'latin1').copy(film); film[PIECE] = 1; film[PIECE * 2] = 2
  const start = async (size: number) => (await a.call('POST', '/uploads', { size })).body.id as string, piece = (n: number) => film.subarray(n * PIECE, (n + 1) * PIECE), at = `/conversations/${chat}/files?w=4&h=3&from=`
  const id = await start(film.length)
  assert.equal((await raw(a, 'PUT', `/uploads/${id}/2`, piece(2))).status, 204); assert.equal((await raw(a, 'PUT', `/uploads/${id}/0`, piece(0))).status, 204)
  assert.equal((await raw(a, 'POST', at + id)).status, 404)
  // Too short, past the end, or someone else's.
  assert.equal((await raw(a, 'PUT', `/uploads/${id}/1`, piece(2))).status, 400); assert.equal((await raw(a, 'PUT', `/uploads/${id}/3`, piece(2))).status, 400); assert.equal((await raw(b, 'PUT', `/uploads/${id}/1`, piece(1))).status, 404)
  // Sent twice does no harm.
  for (let i = 0; i < 2; i++) assert.equal((await raw(a, 'PUT', `/uploads/${id}/1`, piece(1))).status, 204)
  assert.equal((await raw(b, 'POST', at + id)).status, 404)
  const done = await raw(a, 'POST', at + id), file = (await done.json() as any).id; assert.equal(done.status, 201); assert.notEqual(file, id)
  assert.deepEqual(Buffer.from(await (await raw(a, 'GET', `/files/${file}`)).arrayBuffer()), film); assert.equal((await raw(a, 'POST', at + id)).status, 404)
  assert.equal((await a.call('POST', `/conversations/${chat}/messages`, { body: '', attachment: { file } })).body.attachment.kind, 'video')
  // The limits and what may be shared are the same as in one go.
  assert.equal((await a.call('POST', '/uploads', { size: 60 * 1048576 })).status, 413)
  const text = await start(20); await raw(a, 'PUT', `/uploads/${text}/0`, Buffer.alloc(20, 65)); assert.equal((await raw(a, 'POST', at + text)).status, 415)
  const gone = await start(20); assert.equal((await raw(a, 'DELETE', `/uploads/${gone}`)).status, 204); assert.equal((await raw(a, 'PUT', `/uploads/${gone}/0`, Buffer.alloc(20))).status, 404)
})

const sockets: WebSocket[] = []
after(() => { for (const w of sockets) w.terminate() })
async function live(a: { cookie: () => string }) {
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws`, { headers: { cookie: a.cookie(), origin: base } }), got: any[] = []
  sockets.push(ws)
  ws.on('message', m => got.push(JSON.parse(String(m))))
  await new Promise(done => ws.once('open', done))
  return { got, say: async (m: unknown) => { ws.send(JSON.stringify(m)); await new Promise(done => setTimeout(done, 60)) }, stop: async () => { ws.close(); await new Promise(done => setTimeout(done, 80)) } }
}

test('radio: stations, votes, songs nobody can play, and what comes at the end', async () => {
  const a = await signUp('st_a'), b = await signUp('st_b'), c = await signUp('st_c')
  const r = (await a.call('POST', '/rooms', { name: 'Mix', radio: true })).body, at = `/rooms/${r.id}`
  await b.call('POST', '/rooms/join', { code: r.code }); await c.call('POST', '/rooms/join', { code: r.code })
  const now = async () => (await a.call('GET', '/rooms')).body.find((x: any) => x.id === r.id)
  // A station isn't on the playlist, and "next" leads back to it.
  assert.equal((await b.call('POST', `${at}/station`, { url: 'https://radio.example/lofi', title: 'Lofi', cover: 'http://plain.example/x.png' })).status, 400)
  assert.equal((await b.call('POST', `${at}/station`, { url: 'https://radio.example/lofi', title: 'Lofi', cover: null })).status, 201)
  assert.equal((await a.call('POST', `${at}/list`, { later: true, videos: [1, 2, 3].map(n => ({ url: `https://youtu.be/aaaaaaaaaa${n}`, title: `Song ${n}`, find: n === 3 ? { q: 'Song 3 Artist' } : undefined })) })).body.added, 3)
  let s = await now(); const [x, y, z] = s.queue.map((v: any) => v.id)
  assert.deepEqual([s.state.video.station, s.state.video.title, s.stations.length, s.queue[0].by], [true, 'Lofi', 1, a.id])
  await b.call('POST', `${at}/next`, { from: s.state.video.id }); assert.equal((await now()).state.video.id, x)
  // Votes: more than half of those listening. Whoever added the song and the owner needn't ask.
  assert.equal((await b.call('PUT', `${at}/rules`, { skip: 'vote' })).status, 403)
  assert.equal((await a.call('PUT', `${at}/rules`, { skip: 'vote' })).status, 204)
  const [wa, wb, wc] = [await live(a), await live(b), await live(c)]
  for (const w of [wa, wb, wc]) await w.say({ t: 'rooms', ids: [r.id] })
  assert.equal((await b.call('POST', `${at}/next`, { from: x })).status, 403)
  assert.equal((await b.call('DELETE', `${at}/videos/${x}`)).status, 403)
  assert.equal((await b.call('POST', `${at}/videos`, { url: 'https://youtu.be/bbbbbbbbbbb', later: false })).status, 403)
  assert.equal((await now()).queue.length, 3)
  await b.call('POST', `${at}/vote`, { video: x }); s = await now(); assert.deepEqual([s.votes, s.state.video.id], [[b.id], x])
  await c.call('POST', `${at}/vote`, { video: x }); s = await now(); assert.deepEqual([s.votes, s.state.video.id], [[], y])
  // As long as one can hear it, it goes on. Then another version takes its place, at most twice.
  const broken = (who: any, v: any, other: any = null) => who.call('POST', `${at}/broken`, { video: v.id, url: v.url, other })
  await broken(b, s.state.video, { url: 'https://youtu.be/ccccccccccc', title: 'Song 2 live' }); await broken(c, s.state.video); assert.equal((await now()).state.video.url, 'https://youtu.be/aaaaaaaaaa2')
  await wa.stop(); s = await now(); assert.deepEqual([s.state.video.id, s.state.video.url, s.queue[1].tries], [y, 'https://youtu.be/ccccccccccc', 1])
  await broken(b, s.state.video, { url: 'https://youtu.be/ddddddddddd' }); await broken(c, s.state.video); s = await now(); assert.equal(s.state.video.url, 'https://youtu.be/ddddddddddd')
  await broken(b, s.state.video, { url: 'https://youtu.be/eeeeeeeeeee' }); await broken(c, s.state.video); s = await now(); assert.deepEqual([s.state.video.id, s.queue[1].broken], [z, true])
  // A name was looked up, and only the first answer counts.
  await b.call('POST', `${at}/videos/${z}/found`, { url: s.queue[2].url, to: 'https://youtu.be/fffffffffff' }); await c.call('POST', `${at}/videos/${z}/found`, { url: s.queue[2].url, to: 'https://youtu.be/ggggggggggg' })
  s = await now(); assert.deepEqual([s.state.video.url, s.queue[2].url, s.queue[2].find], ['https://youtu.be/fffffffffff', 'https://youtu.be/fffffffffff', undefined])
  // The end of the playlist: what people chose, passing over what can't be played.
  await b.call('PUT', `${at}/videos/${x}/like`, { on: true }); await b.call('PUT', `${at}/videos/${x}/like`, { on: true }); assert.deepEqual((await now()).queue[0].likes, [b.id])
  const over = async () => { const s = (await now()).state; await b.call('POST', `${at}/next`, { from: s.video.id, ended: true, rev: s.rev }) }
  await a.call('PUT', `${at}/rules`, { then: 'station' }); await over(); s = await now(); assert.deepEqual([s.state.video.station, s.queue[2].plays, s.rules], [true, 1, { skip: 'vote', then: 'station' }])
  await a.call('PUT', `${at}/rules`, { then: 'favourites' }); await a.call('POST', `${at}/next`, { from: s.state.video.id, to: z }); await over(); s = await now(); assert.ok(s.state.auto && s.state.video.id !== y)
  await a.call('PUT', `${at}/rules`, { then: 'again' }); await a.call('POST', `${at}/next`, { from: s.state.video.id, to: z }); await over(); assert.equal((await now()).state.video.id, x)
  // Everything broken: silence instead of going round forever.
  await a.call('DELETE', `${at}/videos/${z}`); s = await now(); await broken(b, s.state.video); await broken(c, s.state.video); assert.equal((await now()).state.video, null)
  assert.equal((await b.call('POST', `${at}/cheer`, { emoji: '🔥' })).status, 204); assert.equal((await b.call('POST', `${at}/cheer`, { emoji: '<b>' })).status, 400)
  await new Promise(done => setTimeout(done, 60)); assert.ok(wc.got.some(m => m.t === 'room-cheer' && m.by === b.id)); await wb.stop(); await wc.stop()
})

test('radio: the sound of a tab, passed on only between its owner and those listening', async () => {
  const a = await signUp('ca_a'), b = await signUp('ca_b'), c = await signUp('ca_c')
  const r = (await a.call('POST', '/rooms', { name: 'Mix', radio: true })).body, at = `/rooms/${r.id}`
  await b.call('POST', '/rooms/join', { code: r.code })
  await a.call('POST', `${at}/station`, { url: 'https://radio.example/lofi', title: 'Lofi', cover: null })
  const now = async () => (await a.call('GET', '/rooms')).body.find((x: any) => x.id === r.id)
  const [wa, wb, wc] = [await live(a), await live(b), await live(c)]
  await wb.say({ t: 'rooms', ids: [r.id] }); await wa.say({ t: 'rooms', ids: [r.id], cast: { room: r.id, peer: 'tab-a' } })
  let s = await now(); assert.deepEqual([s.cast, s.state.playing], [{ by: a.id, peer: 'tab-a' }, false])
  // Only one at a time.
  await wb.say({ t: 'rooms', ids: [r.id], cast: { room: r.id, peer: 'tab-b' } }); assert.equal((await now()).cast.by, a.id)
  const signal = (to: number, peer: string, from: string) => ({ t: 'signal', room: r.id, to, peer, from, data: { hello: 1 } }), heard = (w: any) => w.got.filter((m: any) => m.t === 'signal').length
  await wb.say(signal(a.id, 'tab-a', 'ear-b')); assert.equal(heard(wa), 1)
  await wa.say(signal(b.id, 'ear-b', 'tab-a')); assert.equal(heard(wb), 1)
  await wb.say(signal(a.id, 'other', 'ear-b')); await wc.say(signal(a.id, 'tab-a', 'ear-c')); await wa.say(signal(c.id, 'ear-c', 'tab-a')); assert.deepEqual([heard(wa), heard(wc)], [1, 0])
  await wa.stop(); assert.equal((await now()).cast, null); await wb.stop(); await wc.stop()
})

test('radio: own files are heard by its people only, and go with their song', async () => {
  const a = await signUp('so_a'), b = await signUp('so_b'), c = await signUp('so_c')
  const r = (await a.call('POST', '/rooms', { name: 'Mix', radio: true })).body, at = `/rooms/${r.id}`
  await b.call('POST', '/rooms/join', { code: r.code })
  const send = (id: number, body: Buffer) => fetch(`${base}/api/rooms/${id}/sound-files`, { method: 'POST', body: body as any, headers: { 'Content-Type': 'application/octet-stream', cookie: a.cookie() } })
  const mp3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(400)])
  assert.equal((await send(r.id, Buffer.from('<html><script>alert(1)</script></html>'))).status, 415)
  const up = await send(r.id, mp3); assert.equal(up.status, 201); const file = (await up.json() as any).id
  assert.equal((await b.call('POST', `${at}/sounds`, { file, title: 'Theirs' })).status, 400)
  assert.equal((await a.call('POST', `${at}/sounds`, { file, title: 'My song' })).status, 201)
  const get = (x: any) => fetch(`${base}/api/files/${file}`, { headers: { cookie: x.cookie() } })
  const ok = await get(b); assert.deepEqual([ok.status, ok.headers.get('content-type')], [200, 'audio/mpeg']); await ok.arrayBuffer(); assert.equal((await get(c)).status, 404)
  const s = (await a.call('GET', '/rooms')).body.find((x: any) => x.id === r.id); assert.deepEqual([s.queue[0].title, s.state.video.url], ['My song', `/api/files/${file}`])
  await b.call('DELETE', `${at}/videos/${s.queue[0].id}`); await new Promise(done => setTimeout(done, 60)); assert.equal((await get(a)).status, 404)
})

test('watchrooms: own files are seen by its people only, and stay on one room’s list', async () => {
  const a = await signUp('fi_a'), b = await signUp('fi_b'), c = await signUp('fi_c'), r = (await a.call('POST', '/rooms', { name: 'Films' })).body, other = (await a.call('POST', '/rooms', { name: 'Other' })).body, tunes = (await a.call('POST', '/rooms', { name: 'Tunes', radio: true })).body
  await b.call('POST', '/rooms/join', { code: r.code })
  const send = async (id: number) => (await (await fetch(`${base}/api/rooms/${id}/sound-files`, { method: 'POST', body: Buffer.concat([Buffer.from('ID3'), Buffer.alloc(400)]) as any, headers: { 'Content-Type': 'application/octet-stream', cookie: a.cookie() } })).json() as any).id
  const file = await send(r.id), put = (x: any, id: number, f = file) => x.call('POST', `/rooms/${id}/films`, { file: f, title: 'Song' })
  assert.equal((await put(b, r.id)).status, 400); assert.equal((await put(a, other.id)).status, 400); assert.equal((await put(a, r.id)).status, 201); assert.equal((await put(a, r.id)).status, 400)
  assert.equal((await put(a, tunes.id, await send(tunes.id))).status, 400)
  const url = `/api/files/${file}#audio`; assert.equal((await b.call('GET', '/rooms')).body[0].state.video.url, url)
  const get = async (x: any) => { const g = await fetch(`${base}/api/files/${file}`, { headers: { cookie: x.cookie() } }); await g.arrayBuffer(); return g.status }; assert.deepEqual([await get(b), await get(c)], [200, 404])
  const list = (x: any, id: number, u = url) => x.call('POST', `/rooms/${id}/list`, { videos: [{ url: u }], later: true })
  assert.equal((await list(b, r.id)).status, 201); assert.equal((await list(a, other.id)).status, 400); assert.equal((await list(a, r.id, `/api/files/${'0'.repeat(32)}`)).status, 400); assert.equal((await list(a, r.id, '/api/me')).status, 400)
})

test('radio: a shared board has its own, and its people are those on the board', async () => {
  const a = await signUp('rdk_a'), b = await signUp('rdk_b'), c = await signUp('rdk_c')
  const d = (await a.call('POST', '/desks', { name: 'Ours' })).body, rooms = async (x: any) => (await x.call('GET', '/rooms')).body
  await b.call('POST', '/desks/join', { code: d.code }); assert.equal((await rooms(b)).length, 0)
  const put = (id: string) => b.call('PATCH', `/desks/${d.id}/blocks`, { add: [{ id, type: 'radio', x: 0, y: 0, w: 456, h: 528, z: 1, config: {} }], change: [], remove: [] })
  assert.equal((await put('r1')).status, 204); await put('r2')
  const [r] = await rooms(a); assert.deepEqual([(await rooms(a)).length, r.desk, r.radio, r.name, r.ownerId, r.members.length], [1, d.id, true, 'Ours', a.id, 2])
  await c.call('POST', '/desks/join', { code: d.code }); assert.equal((await rooms(c))[0].id, r.id)
  // It can't be entered, left or renamed by itself.
  const e = await signUp('rdk_e'); assert.equal((await e.call('POST', '/rooms/join', { code: r.code })).status, 400)
  assert.equal((await b.call('DELETE', `/rooms/${r.id}/members/${b.id}`)).status, 400); assert.equal((await b.call('PATCH', `/rooms/${r.id}`, { name: 'x' })).status, 400)
  await a.call('DELETE', `/desks/${d.id}/members/${b.id}`); assert.equal((await rooms(b)).length, 0); assert.equal((await b.call('POST', `/rooms/${r.id}/next`, { from: null })).status, 404)
})

async function listen(c: Client) {
  const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie: c.cookie() } }), events: any[] = []
  ws.on('message', d => events.push(JSON.parse(String(d))))
  await new Promise(r => ws.once('open', r))
  const next = async (f: (e: any) => unknown) => { for (let i = 0; i < 100; i++) { const at = events.findIndex(e => f(e)); if (at >= 0) return events.splice(at, 1)[0]; await new Promise(r => setTimeout(r, 20)) } assert.fail('Nothing came.') }
  return { ws, events, next, say: (m: object) => ws.send(JSON.stringify(m)) }
}
const LOOKS = { back: 'dots', clear: 0, round: 1, text: 1, calm: false, skin: 'plain', tint: null, pic: null }

test('themes: codes, friends, and whose background it is', async () => {
  const [a, b, c] = await Promise.all(['thma', 'thmb', 'thmc'].map(n => signUp(n)))
  await befriend(a, b)
  const file = (await (await raw(a, 'POST', '/me/backgrounds', PNG)).json() as any).id as string, at = `${base}/api/files/${file}`, see = async (x: Client) => (await fetch(at, { headers: { cookie: x.cookie() } })).status
  assert.equal(await see(a), 200); assert.equal(await see(b), 404)
  const make = async (x: Client, pic: object | null, open = false) => (await x.call('POST', '/themes', { name: 'Night', open, theme: 'dark', accent: 200, look: { ...LOOKS, text: 1.12, calm: true, back: 'picture', pic: pic && { file: null, folder: null, every: 10, blur: 4, dim: 20, ...pic } } })).body
  const t = await make(a, { file })
  assert.deepEqual([t.look.pic.file, t.look.pic.blur, t.look.text, t.look.calm], [file, 4, 1, false])
  assert.equal((await b.call('GET', '/themes')).body.friends.length, 0)
  assert.equal((await a.call('PATCH', `/themes/${t.id}`, { open: true })).status, 204)
  const [seen] = (await b.call('GET', '/themes')).body.friends
  assert.deepEqual([seen.name, seen.by.username, seen.code], ['Night', 'thma', undefined]); assert.equal((await c.call('GET', '/themes')).body.friends.length, 0)
  assert.equal((await c.call('POST', '/themes/find', { code: t.code.toLowerCase() })).body.name, 'Night')
  assert.equal(await see(c), 200)
  const copy = (await c.call('POST', '/me/backgrounds/copy', { file })).body.id
  assert.notEqual(copy, file)
  // A folder stays its owner's, and so does a picture that isn't one's own.
  assert.deepEqual([(await make(a, { folder: 3 })).look].map(l => [l.back, l.pic]), [['dots', null]])
  assert.deepEqual([(await make(b, { file })).look].map(l => [l.back, l.pic]), [['dots', null]])
  assert.equal((await b.call('DELETE', `/themes/${t.id}`)).status, 404)
  assert.equal((await a.call('DELETE', `/themes/${t.id}`)).status, 204)
  assert.equal(await see(c), 404); assert.equal((await c.call('POST', '/me/backgrounds/copy', { file })).status, 404)
})

test('stickers: only the owner changes a pack, others keep it, and sent ones stay', async () => {
  const [a, b] = await Promise.all(['stka', 'stkb'].map(n => signUp(n))), chat = await befriend(a, b), live = await listen(b)
  const pack = (await a.call('POST', '/stickers/packs', { name: 'Cats' })).body.id
  const id = (await (await raw(a, 'POST', `/stickers/packs/${pack}/files?w=4&h=3&name=Hi`, PNG)).json() as any).id as string
  assert.equal((await raw(b, 'POST', `/stickers/packs/${pack}/files?w=4&h=3&name=Hi`, PNG)).status, 404)
  const send = (x: Client, sticker: string) => x.call('POST', `/conversations/${chat}/messages`, { body: '', attachment: { sticker } })
  assert.equal((await send(b, id)).status, 404)
  assert.equal((await send(a, id)).status, 201)
  assert.deepEqual((await live.next(e => e.t === 'message')).message.attachment, { kind: 'sticker', src: `/api/files/${id}`, w: 4, h: 3, title: 'Hi' })
  assert.equal((await b.call('GET', `/stickers/of/${id}`)).body.name, 'Cats')
  assert.equal((await b.call('PUT', `/stickers/of/${id}`)).status, 204)
  assert.equal((await live.next(e => e.t === 'sticker-pack')).pack.stickers.length, 1)
  assert.equal((await send(b, id)).status, 201)
  await a.call('DELETE', `/stickers/packs/${pack}/files/${id}`)
  assert.equal((await live.next(e => e.t === 'sticker-pack')).pack.stickers.length, 0)
  assert.equal((await send(b, id)).status, 404)
  assert.equal((await fetch(`${base}/api/files/${id}`, { headers: { cookie: b.cookie() } })).status, 200)
  await a.call('DELETE', `/stickers/packs/${pack}`)
  await live.next(e => e.t === 'sticker-pack-gone'); assert.deepEqual((await b.call('GET', '/stickers')).body, [])
  live.ws.close()
})

test('tours: a card in the chat, followers see what the guide sees, nobody else does', async () => {
  const [a, b, c] = await Promise.all(['tora', 'torb', 'torc'].map(n => signUp(n))), chat = await befriend(a, b)
  const d = (await a.call('POST', '/desks', { name: 'Trip' })).body, [la, lb] = [await listen(a), await listen(b)], card = { body: '', attachment: { tour: d.id } }
  assert.equal((await b.call('POST', `/conversations/${chat}/messages`, card)).status, 404)
  assert.equal((await a.call('POST', `/conversations/${chat}/messages`, card)).status, 201)
  const got = (await lb.next(e => e.t === 'message')).message.attachment
  assert.deepEqual([got.kind, got.desk, got.title], ['tour', d.id, 'Trip'])
  assert.equal((await b.call('PUT', `/desks/${d.id}/tour/follow`)).status, 404)
  await b.call('POST', '/desks/join', { code: got.code }); await c.call('POST', '/desks/join', { code: got.code })
  assert.equal((await b.call('PUT', `/desks/${d.id}/tour/follow`)).body.by, a.id)
  const view = { x: 10, y: 20, w: 800, h: 600, focus: null }
  la.say({ t: 'view', desk: d.id, view })
  assert.deepEqual((await lb.next(e => e.t === 'tour-view')).view, view)
  // Someone following can't steer.
  lb.say({ t: 'view', desk: d.id, view: { ...view, x: 99 } }); await new Promise(r => setTimeout(r, 80))
  assert.equal((await c.call('GET', '/tours')).body[0].view.x, 10)
  assert.equal((await c.call('POST', '/conversations', { type: 'dm', userId: a.id })).status !== 500, true)
  await b.call('DELETE', `/desks/${d.id}/tour`); assert.equal((await a.call('GET', '/tours')).body.length, 1)
  await a.call('DELETE', `/desks/${d.id}/tour`)
  await lb.next(e => e.t === 'tour' && !e.tour); assert.deepEqual((await b.call('GET', '/tours')).body, [])
  la.ws.close(); lb.ws.close()
})

test('user streams: those who watch see each other, and nobody else learns who does', async () => {
  const [a, b, c, x] = await Promise.all(['wata', 'watb', 'watc', 'watx'].map(n => signUp(n))), [la, lb, lc, lx] = await Promise.all([a, b, c, x].map(listen)), settle = () => new Promise(r => setTimeout(r, 80))
  const say = () => la.say({ t: 'stream', peer: 'peer-one-2', live: { to: { kind: 'everyone' }, height: 1080, fps: 30, sound: true, mic: false, cam: 'small', title: '' } }), sig = (l: any, from: string, data: object) => l.say({ t: 'stream-signal', to: a.id, peer: 'peer-one-2', from, data })
  const now = (l: any) => l.events.filter((e: any) => e.t === 'stream-on').at(-1).live, who = (l: any) => now(l).who?.map((u: any) => u.id)
  say(); await settle(); assert.deepEqual([now(lb).cam, now(lb).viewers, who(lb), who(la)], ['small', 0, undefined, []])
  // One after the other: at the same time, either may arrive first.
  sig(lb, 'viewer-b2', { join: true }); await settle(); sig(lc, 'viewer-c2', { join: true }); await settle()
  assert.deepEqual([who(la), who(lb), who(lc), who(lx), now(lx).viewers], [[b.id, c.id], [b.id, c.id], [b.id, c.id], undefined, 2])
  assert.equal((await x.call('GET', '/streams')).body.find((l: any) => l.peer === 'peer-one-2').who, undefined)
  // They can look at each other's card, also as strangers, but nobody else's.
  assert.deepEqual([(await b.call('GET', `/users/${c.id}/card`)).status, (await b.call('GET', `/users/${x.id}/card`)).status], [200, 404])
  await b.call('PUT', `/users/${c.id}/block`); say(); await settle(); assert.deepEqual([who(la), who(lb), who(lc), now(lb).viewers], [[b.id, c.id], [b.id], [c.id], 2])
  sig(lc, 'viewer-c2', { end: true }); await settle(); assert.deepEqual([who(la), who(lb), who(lc), now(lc).viewers], [[b.id], [b.id], undefined, 1])
  la.say({ t: 'stream', peer: 'peer-one-2', live: null })
})

test('user streams: each has its own audience, and strangers hear nothing', async () => {
  const [a, b, c, x] = await Promise.all(['stra', 'strb', 'strc', 'strx'].map(n => signUp(n)))
  for (const p of [b, x]) { await a.call('POST', '/friends', { username: p === b ? 'strb' : 'strx' }); await p.call('POST', `/friends/${a.id}/accept`) }
  await a.call('PUT', `/users/${x.id}/block`)
  const d = (await a.call('POST', '/desks', { name: 'Show' })).body
  const block = { id: 'st', type: 'stream', x: 0, y: 0, w: 600, h: 400, z: 1, config: {} }
  assert.equal((await a.call('PATCH', '/board', { upsert: [block], remove: [] })).status < 300, true); assert.equal((await a.call('PATCH', `/desks/${d.id}/blocks`, { add: [block], change: [], remove: [] })).status < 300, true)
  const [la, lb, lc, lx] = await Promise.all([a, b, c, x].map(listen))
  const live = (to: object) => ({ t: 'stream', peer: 'peer-one-1', live: { to, height: 1080, fps: 30, sound: true, mic: false, title: 'Game' } }), sig = (to: number, peer: string, from: string, data: object) => ({ t: 'stream-signal', to, peer, from, data })
  const sees = async (p: Client) => (await p.call('GET', '/streams')).body.length, bell = async (p: Client) => JSON.stringify((await p.call('GET', '/notices')).body).includes('live:'), last = (l: any, t: string) => l.events.filter((e: any) => e.t === t).at(-1)
  const settle = () => new Promise(r => setTimeout(r, 80))
  // Friends only.
  la.say(live({ kind: 'friends' }))
  const { live: l } = await lb.next(e => e.t === 'stream-on')
  assert.deepEqual([l.user.username, l.title, l.height, l.viewers, l.to, l.who], ['stra', 'Game', 1080, 0, undefined, undefined])
  assert.deepEqual([await sees(a), await sees(b), await sees(c), await sees(x), await bell(b), await bell(c)], [1, 1, 0, 0, true, false])
  lc.say(sig(a.id, 'peer-one-1', 'viewer-cc', { join: true })); lx.say(sig(a.id, 'peer-one-1', 'viewer-xx', { join: true })); lb.say(sig(a.id, 'peer-one-1', 'viewer-bb', { join: true }))
  const join = await la.next(e => e.t === 'stream-signal'); assert.deepEqual([join.by, join.from], [b.id, 'viewer-bb'])
  la.say(sig(b.id, 'viewer-bb', 'peer-one-1', { sdp: 1 })); assert.deepEqual((await lb.next(e => e.t === 'stream-signal')).data, { sdp: 1 })
  await settle()
  // The streamer learns who watches, and so do those who watch.
  const who = (l: any) => last(l, 'stream-on').live.who?.map((u: any) => u.id)
  assert.deepEqual([who(la), who(lb), last(lb, 'stream-on').live.viewers], [[b.id], [b.id], 1])
  assert.equal([...lc.events, ...lx.events].some(e => String(e.t).startsWith('stream')), false)
  // Everyone, but nobody who's blocked, and only friends get a notification.
  la.say(live({ kind: 'everyone' })); await lc.next(e => e.t === 'stream-on')
  assert.deepEqual([await sees(c), await sees(x), await bell(c)], [1, 0, false])
  // Nobody picked: whoever watched is out, at once.
  la.say(live({ kind: 'people', people: [] })); await lb.next(e => e.t === 'stream-off'); await lc.next(e => e.t === 'stream-off')
  assert.deepEqual((await la.next(e => e.t === 'stream-signal' && e.data.end)).from, 'viewer-bb'); assert.deepEqual([await sees(b), await bell(b)], [0, false])
  // Only friends can be picked.
  la.say(live({ kind: 'people', people: [b.id, c.id, x.id] })); await settle()
  assert.deepEqual([await sees(b), await sees(c), await sees(x)], [1, 0, 0])
  // Not friends anymore.
  await b.call('DELETE', `/friends/${a.id}`); assert.equal(await sees(b), 0)
  // A shared board: joining and leaving it counts at once.
  la.say(live({ kind: 'board', desk: d.id })); await settle(); assert.equal(await sees(c), 0)
  await c.call('POST', '/desks/join', { code: d.code }); assert.equal((await lc.next(e => e.t === 'stream-on')).live.desk, d.id); assert.equal(await sees(c), 1)
  await c.call('DELETE', `/desks/${d.id}/members/${c.id}`); assert.equal(await sees(c), 0)
  // Not to a board one isn't on.
  lc.say({ ...live({ kind: 'board', desk: d.id }), peer: 'peer-ccc-3' }); await lc.next(e => e.t === 'stream-refused')
  await a.call('DELETE', `/desks/${d.id}/members/${a.id}`); await la.next(e => e.t === 'stream-refused'); assert.equal(await sees(a), 0)
  assert.equal(lx.events.some(e => String(e.t).startsWith('stream')), false)
  for (const p of [la, lb, lc, lx]) p.ws.close()
})
