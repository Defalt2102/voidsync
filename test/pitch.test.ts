/** The popup about Application mode: who gets it, and only once. */
import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import { WebSocket } from 'ws'
import { createApp } from '../server/app.ts'

const { server, db } = createApp({ dbPath: ':memory:', demo: true, trustProxy: true }), sockets: WebSocket[] = []
let base = '', n = 0
before(async () => { await new Promise<void>(r => server.listen(0, r)); base = `http://localhost:${(server.address() as AddressInfo).port}` })
after(() => { for (const ws of sockets) ws.terminate(); server.close(); server.closeAllConnections() })
const wait = (ms = 100) => new Promise(r => setTimeout(r, ms))
async function signUp(username: string) {
  const headers = { 'Content-Type': 'application/json', 'x-forwarded-for': `10.3.0.${++n}` }
  const cookie = (await fetch(`${base}/api/auth/register`, { method: 'POST', headers, body: JSON.stringify({ username, password: 'correct horse' }) })).headers.get('set-cookie')!.split(';')[0]
  const call = (method: string, path: string, body?: unknown) => fetch(`${base}/api${path}`, { method, headers: { ...headers, cookie }, body: body ? JSON.stringify(body) : undefined }).then(async r => ({ status: r.status, body: await r.text().then(t => t && JSON.parse(t)) }))
  /** Opens a page, and gives what it was told about the popup. */
  const page = async (about = 'pitch') => {
    const ws = new WebSocket(`${base.replace('http', 'ws')}/ws`, { headers: { cookie, origin: base } }), told: number[] = []
    sockets.push(ws); ws.on('message', m => { const e = JSON.parse(String(m)); if (e.t === about) told.push(e.at) })
    await new Promise(r => ws.on('open', r)); ws.send(JSON.stringify({ t: 'page', build: 'x' })); await wait()
    return told
  }
  return { call, page }
}

test('everyone on the canvas gets it once, also those who come later', async () => {
  const boss = await signUp('boss'), ann = await signUp('ann'), ben = await signUp('ben'), cat = await signUp('cat')
  db.exec("UPDATE users SET created = created - 5000, admin = username = 'boss'"); await cat.call('PATCH', '/me', { view: 'app' })
  assert.equal((await ann.call('POST', '/admin/pitch')).status, 403)
  const here = await ann.page(), inApp = await cat.page()
  assert.equal((await boss.call('POST', '/admin/pitch')).status, 204); await wait()
  assert.ok(here[0] > 0 && here.length === 1); assert.deepEqual(inApp, [])
  const v = (await boss.call('GET', '/admin/pitch')).body
  assert.deepEqual([v.app, v.people, v.waiting], [1, 4, 2])
  // Closed on one device, gone on the others.
  await ann.call('POST', '/pitch/seen'); await wait(); assert.equal(here[1], 0); assert.deepEqual(await ann.page(), [])
  assert.equal((await ben.page()).length, 1); assert.deepEqual(await (await signUp('dora')).page(), [])
  // A month later nobody is asked any more.
  db.exec("UPDATE settings SET value = value - 2678400000 WHERE key = 'pitch'"); assert.deepEqual(await ben.page(), [])
})
test('the one about MyAnimeList comes by itself once it can be used, and an admin can send it again', async () => {
  const boss = await signUp('boss2'), eve = await signUp('eve'), fin = await signUp('fin'); db.exec("UPDATE users SET created = created - 5000; UPDATE users SET admin = 1 WHERE username = 'boss2'")
  assert.deepEqual(await eve.page('mal-news'), []); assert.equal((await boss.call('POST', '/admin/mal-news')).status, 409); assert.equal((await eve.call('POST', '/admin/mal-news')).status, 403)
  await boss.call('PUT', '/admin/mal', { client: 'ab'.repeat(16) })
  const here = await eve.page('mal-news'); assert.equal(here.length, 1); assert.equal((await fin.page('mal-news')).length, 1); assert.deepEqual(await (await signUp('gil')).page('mal-news'), [], 'new accounts don’t get it')
  await eve.call('POST', '/mal-news/seen'); await wait(); assert.equal(here[1], 0); assert.deepEqual(await eve.page('mal-news'), [])
  assert.equal((await boss.call('POST', '/admin/mal-news')).status, 204); await wait(); assert.ok(here[2] > 0); assert.equal((await eve.page('mal-news')).length, 1); assert.deepEqual(await boss.page('mal-news'), [])
})
