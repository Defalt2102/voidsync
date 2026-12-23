import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import { createApp } from '../server/app.ts'

let app: ReturnType<typeof createApp>, base = '', cookie = ''
before(async () => {
  app = createApp({ dbPath: ':memory:', demo: true })
  await new Promise<void>(r => app.server.listen(0, r))
  base = `http://localhost:${(app.server.address() as AddressInfo).port}/api`
})
after(() => { app.server.close(); app.server.closeAllConnections() })
const call = async (method: string, path: string, body?: unknown) => {
  const res = await fetch(base + path, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'Content-Type': 'application/json', cookie } })
  cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie
  const text = await res.text()
  return { status: res.status, body: text ? JSON.parse(text) : null }
}
const art = (n: number, explicit?: boolean) => ({ key: `danbooru:${n}`, source: 'danbooru', title: 'Moon', artist: 'a', artistKey: 'a', tags: ['moon'], thumb: '/api/demo/art/1-600x400.svg', full: '/api/demo/art/1-600x400.svg', url: `https://danbooru.donmai.us/posts/${n}`, w: 600, h: 400, createdAt: '', ...(explicit !== undefined && { explicit }) })

test('a folder for SFW only takes what is known to be', async () => {
  await call('POST', '/auth/register', { username: 'sorter', password: 'correct horse' })
  for (const a of [art(1, false), art(2, true), art(3)]) await call('PUT', '/saves', a)
  const f = (await call('POST', '/folders', { name: 'Safe' })).body, places = async () => (await call('GET', '/folders')).body.places
  const put = async (keys: string[]) => (await call('PUT', '/places', { keys, folder: f.id })).status
  assert.equal(await put(['danbooru:1', 'danbooru:2', 'danbooru:3']), 204)
  // Turning it on takes out the rest, which stays in the collection.
  assert.deepEqual((await call('PATCH', `/folders/${f.id}`, { sfw: true })).body.out.toSorted(), ['danbooru:2', 'danbooru:3'])
  assert.deepEqual(await places(), { 'danbooru:1': f.id })
  assert.equal((await call('GET', '/saves')).body.length, 3)
  assert.equal((await call('GET', '/folders')).body.folders[0].sfw, true)
  assert.deepEqual([await put(['danbooru:2']), await put(['danbooru:3']), await put(['danbooru:1', 'danbooru:2'])], [400, 400, 400])
  assert.equal((await call('PUT', '/saves/danbooru:2/folder', { folder: f.id })).status, 400)
  // Once a rating is known, it's kept, but a known one isn't replaced.
  await call('PUT', '/saves', art(3, false)); await call('PUT', '/saves', art(2, false))
  assert.deepEqual([await put(['danbooru:3']), await put(['danbooru:2'])], [204, 400])
  // Renaming doesn't change it. Turned off, everything fits again.
  await call('PATCH', `/folders/${f.id}`, { name: 'Still safe' })
  assert.equal(await put(['danbooru:2']), 400)
  await call('PATCH', `/folders/${f.id}`, { sfw: false })
  assert.equal(await put(['danbooru:2']), 204)
})
