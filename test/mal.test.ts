/** Importing from MyAnimeList: signing in, reading the list page by page, and what becomes of it. */
import assert from 'node:assert/strict'
import test, { after, before } from 'node:test'
import type { AddressInfo } from 'node:net'
import { createApp } from '../server/app.ts'
import { sorted, summed } from '../web/src/lib/mal.ts'

const asked: { url: URL; o: RequestInit }[] = []
let refuse = false
const entry = (id: number, status = 'watching', n = 1) => ({ node: { id, title: `Show ${id}` }, list_status: { status, num_episodes_watched: n, updated_at: '2026-05-01T10:00:00+00:00' } })
const { server, db } = createApp({ dbPath: ':memory:', demo: true, trustProxy: true, malFetch: (async (u: string, o: RequestInit) => {
  const url = new URL(u); asked.push({ url, o })
  if (url.pathname.endsWith('/token')) return refuse ? Response.json({ error: 'invalid_client' }, { status: 401 }) : Response.json({ access_token: 'pass-1', refresh_token: 'never-kept' })
  return Response.json(url.searchParams.get('offset') === '0' ? { data: [entry(1), entry(2, 'completed', 12)], paging: { next: 'https://evil.example/next' } } : { data: [entry(3, 'dropped')], paging: {} })
}) as any })
let base = ''
before(async () => { await new Promise<void>(r => server.listen(0, r)); base = `http://localhost:${(server.address() as AddressInfo).port}` })
after(() => { server.close(); server.closeAllConnections() })
let n = 0
async function signUp(username: string) {
  const ip = `10.9.0.${++n}`
  let cookie = ''
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await fetch(base + '/api' + path, { method, redirect: 'manual', headers: { 'Content-Type': 'application/json', Origin: base, 'X-Forwarded-For': ip, Cookie: cookie }, body: body === undefined ? undefined : JSON.stringify(body) }), text = await res.text()
    cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie
    return { status: res.status, to: res.headers.get('location'), body: text.startsWith('{') || text.startsWith('[') ? JSON.parse(text) : null }
  }
  const { body } = await call('POST', '/auth/register', { username, password: 'correct horse' })
  return { call, id: body.id as number }
}
test('a list is read once, with a sign-in that isn’t kept', async () => {
  const boss = await signUp('mal_boss'), a = await signUp('mal_a'), b = await signUp('mal_b'), client = 'ab'.repeat(16)
  assert.equal((await a.call('POST', '/mal/start')).status, 503); for (const m of ['GET', 'PUT']) assert.equal((await a.call(m, '/admin/mal', m === 'PUT' ? { client } : undefined)).status, 403)
  db.prepare('UPDATE users SET admin = 1 WHERE id = ?').run(boss.id)
  assert.equal((await boss.call('PUT', '/admin/mal', { client: 'nope' })).status, 400); assert.equal((await boss.call('PUT', '/admin/mal', { client })).status, 204); assert.equal((await a.call('GET', '/features')).body.mal, true)
  const start = async () => new URL((await a.call('POST', '/mal/start')).body.url).searchParams
  let q = await start()
  // Someone else can't end it, and it only counts once.
  assert.equal((await b.call('GET', `/mal/callback?code=x&state=${q.get('state')}`)).to, '/mal.html?expired'); assert.equal((await a.call('GET', `/mal/callback?code=x&state=${q.get('state')}`)).to, '/mal.html?expired'); assert.equal(asked.length, 0)
  q = await start(); assert.equal((await a.call('GET', `/mal/callback?error=access_denied&state=${q.get('state')}`)).to, '/mal.html?cancelled')
  q = await start(); assert.equal((await a.call('GET', `/mal/callback?code=good&state=${q.get('state')}`)).to, '/mal.html?ready')
  const sent = new URLSearchParams(String(asked[0].o.body)); assert.deepEqual([sent.get('code'), sent.get('code_verifier'), sent.get('client_id')], ['good', q.get('code_challenge'), client])
  assert.deepEqual(asked.map(x => x.url.host), ['myanimelist.net', 'api.myanimelist.net', 'api.myanimelist.net']); assert.equal((asked[1].o.headers as any).Authorization, 'Bearer pass-1')
  assert.equal((await b.call('GET', '/mal/list')).status, 404); const got = (await a.call('GET', '/mal/list')).body; assert.deepEqual(got.map((s: any) => [s.id, s.status, s.episode]), [[1, 'watching', 1], [2, 'completed', 12], [3, 'dropped', 1]]); assert.equal((await a.call('GET', '/mal/list')).status, 404)
  for (const { name } of db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as any[]) assert.doesNotMatch(JSON.stringify(db.prepare(`SELECT * FROM "${name}"`).all()), /pass-1|never-kept/)
  refuse = true; q = await start(); assert.equal((await a.call('GET', `/mal/callback?code=x&state=${q.get('state')}`)).to, '/mal.html?refused')
})
test('many shows go on a watchlist at once', async () => {
  const a = await signUp('many_a'), show = (id: number, o = {}) => ({ id, title: `S${id}`, cover: '', total: 12, state: 'watching', episode: 3, at: 1000 + id, ...o })
  assert.equal((await a.call('POST', '/watchlist/import', { items: [show(1), show(2, { episode: 99, at: 9e15 })] })).status, 204)
  const { items } = (await a.call('GET', '/watchlist')).body; assert.deepEqual(items.map((i: any) => [i.id, i.episode]), [[2, 12], [1, 3]]); assert.ok(items[0].at <= Date.now())
  assert.equal((await a.call('POST', '/watchlist/import', { items: [show(3, { cover: 'https://evil.example/x' })] })).status, 400)
  const add = (from: number) => a.call('POST', '/watchlist/import', { items: Array.from({ length: 200 }, (_, i) => show(from + i)) })
  for (let i = 0; i < 9; i++) assert.equal((await add(1000 + i * 200)).status, 204)
  assert.equal((await add(5000)).status, 400); assert.equal((await a.call('GET', '/watchlist')).body.items.length, 1802, 'all or nothing')
})
test('nobody loses progress to an import', () => {
  const known = new Map([1, 2, 3, 4, 5, 6].map(i => [i, { id: 10 + i, title: `K${i}`, cover: '', total: 12 }])), s = (id: number, status: string, episode = 0) => ({ id, title: `M${id}`, status, episode, at: 100 - id }), have = (id: number, state: any, episode: number) => ({ id, title: '', cover: '', total: 12, state, episode, at: 1 })
  const out = sorted([s(1, 'watching', 5), s(2, 'watching', 5), s(3, 'completed'), s(4, 'on_hold', 4), s(5, 'dropped'), s(9, 'watching'), s(6, 'watching', 3)], known, { 11: have(11, 'watching', 8), 12: have(12, 'planned', 5), 16: have(16, 'finished', 12) }, 100)
  assert.deepEqual(out.items.map(i => [i.id, i.state, i.episode]), [[12, 'watching', 5], [13, 'finished', 12], [14, 'planned', 4]]); assert.deepEqual([out.kept, out.dropped, out.missing, out.over], [2, 1, ['M9'], 0])
  assert.equal(summed(out), '3 shows imported. 2 shows were already as far here. 1 dropped show left out. Not found: M9.')
  const tight = sorted([s(3, 'completed'), s(1, 'watching', 1)], known, {}, 1); assert.deepEqual([tight.items.map(i => i.id), tight.over], [[11], 1])
})
