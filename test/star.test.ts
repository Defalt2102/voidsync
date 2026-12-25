import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import { createApp } from '../server/app.ts'
import { subscribed, type Bill } from '../web/src/lib/money.ts'
import { starOf } from '../web/src/lib/star.ts'

let app: ReturnType<typeof createApp>, base = ''
before(async () => {
  app = createApp({ dbPath: ':memory:', demo: true })
  await new Promise<void>(r => app.server.listen(0, r))
  base = `http://localhost:${(app.server.address() as AddressInfo).port}/api`
})
after(() => { app.server.close(); app.server.closeAllConnections() })
async function person(username: string) {
  let cookie = ''
  const call = async (method: string, path: string, body?: unknown) => {
    const raw = body instanceof Uint8Array, res = await fetch(base + path, { method, body: raw ? body as any : body === undefined ? undefined : JSON.stringify(body), headers: { 'Content-Type': raw ? 'image/png' : 'application/json', cookie } })
    cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie
    const text = await res.text()
    let out: any = text
    try { out = text ? JSON.parse(text) : null } catch { /* a file */ }
    return { status: res.status, body: out }
  }
  await call('POST', '/auth/register', { username, password: 'correct horse' })
  return call
}
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')

test('a gallery picture saved with its star stays when it leaves the gallery', async () => {
  const me = await person('starry'), other = await person('stranger')
  await me('PATCH', '/board', { upsert: [{ id: 'g', type: 'gallery', x: 0, y: 0, w: 300, h: 300, z: 1, config: {} }], remove: [] })
  const g = (await me('POST', '/gallerys', { block: 'g' })).body, { id } = (await me('POST', `/gallerys/${g.id}/files?w=1&h=1`, new Uint8Array(png))).body
  const pic = (await me('POST', `/gallerys/${g.id}/pics`, { id: 'picture-1', pos: 1, src: `/api/files/${id}`, w: 1, h: 1, title: '' })).body, art = starOf(pic)!
  assert.equal(art.key, 'own:picture-1')
  assert.equal((await other('PUT', '/saves', art)).status, 404)
  assert.equal((await me('PUT', '/saves', art)).status, 204)
  // Once more changes nothing.
  assert.equal((await me('PUT', '/saves', art)).status, 204)
  const [kept, ...more] = (await me('GET', '/saves')).body
  assert.equal(more.length, 0)
  assert.notEqual(kept.full, art.full)
  assert.equal(kept.full, kept.thumb)
  await me('DELETE', `/gallerys/${g.id}/pics/picture-1`)
  assert.deepEqual([(await me('GET', kept.full.slice(4))).status, (await other('GET', kept.full.slice(4))).status], [200, 404])
  // Taken out and brought back, it's the same file.
  const [gone] = (await me('POST', '/saves/remove', { keys: [kept.key] })).body
  assert.deepEqual(Object.keys(gone).toSorted(), ['created', 'folder', 'key'])
  assert.equal((await me('POST', '/saves/restore', [{ art: kept, created: gone.created, folder: null }])).status, 204)
  assert.deepEqual((await me('GET', '/saves')).body, [kept])
  // Only its owner can load it, so it goes into nothing shared.
  const album = (await me('POST', '/albums', { name: 'Ours' })).body
  assert.equal((await me('PUT', `/albums/${album.id}/arts`, kept)).status, 400)
  assert.equal((await me('DELETE', `/saves/${encodeURIComponent(kept.key)}`)).status, 204)
  assert.deepEqual((await me('GET', '/saves')).body, [])
})
test('what the star saves', () => {
  const p = { id: 'picture-2', src: '/api/files/x', w: 2, h: 1, title: 'Moon', by: 1, pos: 1 }, art = { key: 'danbooru:1' } as any
  assert.equal(starOf({ ...p, art }), art)
  assert.equal(starOf({ ...p, art, explicit: true })!.explicit, true)
  assert.equal(starOf({ ...p, video: true }), null)
})
test('only what is marked counts as a subscription', () => {
  const bill = (more: object) => ({ id: 'x', kind: 'bill', name: 'x', amount: 1200, every: 'month', day: '2026-12-01', since: '2026-12', group: 'subs', remind: false, ...more }) as Bill
  assert.equal(subscribed([bill({}), bill({ group: 'home' })]), 0)
  assert.equal(subscribed([bill({ sub: true }), bill({ sub: true, group: 'health', every: 'year' }), bill({ sub: true, paused: true })]), 1300)
})
