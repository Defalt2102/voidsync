import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, mock, test } from 'node:test'
import { createApp } from '../server/app.ts'

const { server } = createApp({ dbPath: ':memory:' })
const real = globalThis.fetch, asked: { url: string; headers: any }[] = []
let base = '', cookie = ''
before(async () => {
  await new Promise<void>(r => server.listen(0, r))
  base = `http://localhost:${(server.address() as AddressInfo).port}/api`
  mock.method(globalThis, 'fetch', async (u: any, init: any) => {
    if (String(u).startsWith(base)) return real(u, init)
    asked.push({ url: String(u), headers: init?.headers })
    return /cdn\.|img3\./.test(String(u)) ? new Response('pic', { headers: { 'content-type': 'image/webp' } }) : new Response('[]', { headers: { 'content-type': 'text/html' } })
  })
  const res = await fetch(`${base}/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'relay', password: 'correct horse' }) })
  cookie = res.headers.get('set-cookie')!.split(';')[0]
})
after(() => { server.close(); server.closeAllConnections() })
const ask = (u: string, headers: Record<string, string> = { cookie }) => fetch(`${base}/relay?u=${encodeURIComponent(u)}`, { headers })

test('relay: only for people signed in, and only fixed addresses', async () => {
  assert.equal((await ask('https://danbooru.donmai.us/posts.json', {})).status, 401)
  for (const u of ['https://example.org/', 'http://danbooru.donmai.us/posts.json', 'https://danbooru.donmai.us/profile.json', 'https://danbooru.donmai.us:444/posts.json', 'https://x@danbooru.donmai.us/posts.json', 'https://danbooru.donmai.us.evil.com/posts.json', 'https://www.pixiv.net/ajax/user/extra', 'https://127.0.0.1/', 'https://toString/', 'nonsense']) assert.equal((await ask(u)).status, 400, u)
  assert.equal(asked.length, 0)
})
test('relay: drops keys, shares answers, and never serves a page', async () => {
  const u = 'https://danbooru.donmai.us/posts.json?tags=moon&login=me&api_key=secret'
  const [a] = await Promise.all([ask(u), ask(u)])
  assert.match(a.headers.get('content-type')!, /^application\/json/)
  assert.deepEqual(asked.map(x => x.url), ['https://danbooru.donmai.us/posts.json?tags=moon'])
  const img = await ask('https://cdn.donmai.us/720x720/a.webp')
  assert.deepEqual([img.status, img.headers.get('content-type'), await img.text()], [200, 'image/webp', 'pic'])
  assert.equal(asked.at(-1)!.headers.Referer, 'https://danbooru.donmai.us/')
  assert.equal((await ask('https://img3.gelbooru.com/thumbnails/a.jpg')).status, 200)
  for (const u of ['https://img3.gelbooru.com.evil.com/a.jpg', 'https://gelbooru.com/a.jpg', 'https://x@img3.gelbooru.com/a.jpg']) assert.equal((await ask(u)).status, 400)
})
