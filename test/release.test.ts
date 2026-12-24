import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { WebSocket } from 'ws'
import { createApp } from '../server/app.ts'

const file = join(mkdtempSync(join(tmpdir(), 'voidsync-')), 'release.json'), news = [{ version: '2.0.0', topics: ['Everything'] }]
const build = (id: string, version = '2.0.0') => writeFileSync(file, JSON.stringify({ version, build: id, news }))
const { server, db } = createApp({ dbPath: ':memory:', demo: true, trustProxy: true, release: file })
const sockets: WebSocket[] = []
let base = '', n = 0
before(async () => { await new Promise<void>(r => server.listen(0, r)); base = `http://localhost:${(server.address() as AddressInfo).port}` })
after(() => { for (const ws of sockets) ws.terminate(); server.close(); server.closeAllConnections() })
const wait = (ms = 100) => new Promise(r => setTimeout(r, ms))

async function signUp(username: string) {
  const ip = `10.2.0.${++n}`, res = await fetch(`${base}/api/auth/register`, { method: 'POST', body: JSON.stringify({ username, password: 'correct horse' }), headers: { 'Content-Type': 'application/json', 'x-forwarded-for': ip } })
  const cookie = res.headers.get('set-cookie')!.split(';')[0]
  const call = (method: string, path: string) => fetch(`${base}/api${path}`, { method, headers: { 'Content-Type': 'application/json', cookie } }).then(async r => ({ status: r.status, body: await r.text().then(t => (t ? JSON.parse(t) : null)) }))
  const page = async (of?: string) => {
    const ws = new WebSocket(`${base.replace('http', 'ws')}/ws`, { headers: { cookie, origin: base } }), asked: any[] = [], counts: any[] = []
    sockets.push(ws)
    ws.on('message', m => { const e = JSON.parse(String(m)); if (e.t === 'renew') asked.push(e); if (e.t === 'pages') counts.push(e.pages) })
    await new Promise(r => ws.on('open', r))
    if (of) ws.send(JSON.stringify({ t: 'page', build: of }))
    await wait()
    return { asked, counts, close: () => ws.close() }
  }
  return { call, page }
}

test('an admin asks people with old pages to reload, and nobody else', async () => {
  const boss = await signUp('boss'), ann = await signUp('ann'), ben = await signUp('ben'), cat = await signUp('cat')
  for (const [m, p] of [['GET', '/admin/pages'], ['POST', '/admin/renew']] as const) assert.equal((await ann.call(m, p)).status, 403)
  db.prepare("UPDATE users SET admin = 1 WHERE username = 'boss'").run()
  // Nothing was built yet.
  assert.equal((await boss.call('GET', '/admin/pages')).body, null)
  assert.equal((await boss.call('POST', '/admin/renew')).status, 409)

  build('one')
  const old = await ann.page('one'), second = await ann.page('one'), ancient = await cat.page()
  build('two')
  const current = await ben.page('two'), admin = await boss.page('two')
  assert.deepEqual((await boss.call('GET', '/admin/pages')).body, { version: '2.0.0', news, asked: 0, people: 4, old: 2, mute: 1 })
  assert.equal((await boss.call('POST', '/admin/renew')).status, 204)
  await wait()
  for (const p of [old, second]) { assert.equal(p.asked.length, 1); assert.equal(p.asked[0].version, '2.0.0'); assert.deepEqual(p.asked[0].news, news) }
  for (const p of [current, admin, ancient]) assert.equal(p.asked.length, 0)

  // Reloaded: one less, and the admin sees it without asking.
  old.close(); second.close(); await ann.page('two')
  await wait(900)
  assert.equal(admin.counts.at(-1).old, 1); assert.ok(admin.counts.at(-1).asked > 0)
  assert.equal(current.counts.length, 0)
  // Whoever comes back with an old page is told then, once per connection.
  assert.equal((await ben.page('one')).asked.length, 1)
  // Until the next update, which nobody was told about yet.
  build('three')
  assert.equal((await ben.page('two')).asked.length, 0)
  assert.equal((await boss.call('GET', '/admin/pages')).body.asked, 0)
})
