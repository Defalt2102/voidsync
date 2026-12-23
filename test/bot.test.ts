import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import { createApp } from '../server/app.ts'

const TOKEN = `${'a'.repeat(24)}.${'b'.repeat(6)}.${'c'.repeat(30)}`, CHANNEL = '123456789012345678'
/** Stands in for Discord. */
const heard: { auth: string; payload: any; files: string[] }[] = []
let refuse: { status: number; code: number } | null = null
const fake = createServer((req, res) => {
  const parts: Buffer[] = []
  req.on('data', d => parts.push(d)).on('end', async () => {
    const say = (status: number, body: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)) }
    if (req.headers.authorization !== `Bot ${TOKEN}`) return say(401, { code: 0 })
    if (req.url === '/applications/@me') return say(200, { id: '42', name: 'Art', bot: { username: 'Artbot' } })
    if (req.url === `/channels/${CHANNEL}`) return say(200, { type: 0, name: 'art', guild_id: '7' })
    if (req.url === '/channels/999999999999999999') return say(200, { type: 4, name: 'a category', guild_id: '7' })
    if (req.url === '/guilds/7') return say(200, { name: 'Void' })
    if (req.method === 'POST' && req.url === `/channels/${CHANNEL}/messages`) {
      if (refuse) return say(refuse.status, { code: refuse.code })
      const form = await new Response(Buffer.concat(parts), { headers: { 'content-type': req.headers['content-type']! } }).formData()
      heard.push({ auth: req.headers.authorization, payload: JSON.parse(String(form.get('payload_json'))), files: [...form.values()].flatMap(v => (typeof v === 'string' ? [] : [`${v.name} ${v.size > 0}`])) })
      return say(200, { id: '1' })
    }
    say(404, { code: 10003 })
  })
})
let app: ReturnType<typeof createApp>, base = ''
before(async () => {
  await new Promise<void>(r => fake.listen(0, r))
  app = createApp({ dbPath: ':memory:', demo: true, trustProxy: true, discordApi: `http://localhost:${(fake.address() as AddressInfo).port}` })
  await new Promise<void>(r => app.server.listen(0, r))
  base = `http://localhost:${(app.server.address() as AddressInfo).port}/api`
})
after(() => { for (const s of [app.server, fake]) { s.close(); s.closeAllConnections() } })

let n = 0
async function signUp(username: string) {
  let cookie = ''
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await fetch(base + path, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'Content-Type': 'application/json', cookie, 'x-forwarded-for': `10.1.0.${n}` } })
    cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie
    const text = await res.text()
    return { status: res.status, body: text ? JSON.parse(text) : null }
  }
  n++
  const { body } = await call('POST', '/auth/register', { username, password: 'correct horse' })
  return { call, id: body.id as number }
}
const art = (i: number, more = {}) => ({ key: `danbooru:${i}`, source: 'danbooru', title: `Moon *${i}*`, artist: 'some one', artistKey: 'some_one_(x)', tags: ['moon'], thumb: `/api/demo/art/${i}-600x400.svg`, full: `/api/demo/art/${i}-600x400.svg`, url: `https://danbooru.donmai.us/posts/${i}`, w: 600, h: 400, createdAt: '', explicit: false, ...more })
const block = (id: string, type: string, config = {}, more = {}) => ({ id, type, x: 0, y: 0, w: 300, h: 300, z: 1, config, ...more })
const until = async (what: () => Promise<unknown> | unknown) => { for (let i = 0; i < 60; i++) { if (await what()) return; await new Promise(r => setTimeout(r, 50)) } assert.fail(`never: ${what}`) }

test('the bot block: admins only, on their own boards', async () => {
  const a = await signUp('plain')
  assert.equal((await a.call('PATCH', '/board', { upsert: [block('b', 'bot')], remove: [] })).status, 403)
  assert.equal((await a.call('GET', '/admin/bots')).status, 403)
  assert.equal((await a.call('PUT', '/admin/bots/b', { channel: CHANNEL })).status, 403)
  app.db.prepare('UPDATE users SET admin = 1 WHERE id = ?').run(a.id)
  assert.equal((await a.call('PATCH', '/board', { upsert: [block('b', 'bot')], remove: [] })).status, 204)
  const desk = (await a.call('POST', '/desks', { name: 'Ours' })).body
  assert.equal((await a.call('PATCH', `/desks/${desk.id}/blocks`, { add: [block('c', 'bot')], change: [], remove: [] })).status, 400)
  const t = await a.call('POST', '/templates', { name: 'T', notes: false, blocks: [block('b', 'bot'), block('n', 'note')] })
  assert.deepEqual(t.body.blocks.map((b: any) => b.type), ['note'])
  app.db.prepare('UPDATE users SET admin = 0 WHERE id = ?').run(a.id)
  assert.deepEqual((await a.call('GET', '/board')).body, [])
})

test('it posts what’s in the connected folder, each once, and never gives the token away', async () => {
  const a = await signUp('boss')
  app.db.prepare('UPDATE users SET admin = 1 WHERE id = ?').run(a.id)
  for (const i of [1, 2, 3, 4]) await a.call('PUT', '/saves', art(i))
  await a.call('PUT', '/saves', art(5, { explicit: true, tags: ['loli'] }))
  const folder = (await a.call('POST', '/folders', { name: 'Moons' })).body.id
  await a.call('PUT', '/places', { keys: ['danbooru:1', 'danbooru:2', 'danbooru:5'], folder })
  const link = { to: 'b', folder }
  await a.call('PATCH', '/board', { upsert: [block('b', 'bot'), block('s', 'saved', { folder: 'all', 'arrow:x': link })], remove: [] })
  const get = async () => (await a.call('GET', '/admin/bots')).body.bots[0], put = (body: unknown) => a.call('PUT', '/admin/bots/b', body)

  assert.equal((await put({ token: 'nope', channel: CHANNEL })).status, 400)
  assert.match((await put({ token: TOKEN.replace(/a/g, 'z'), channel: CHANNEL })).body.error, /accept this bot token/)
  assert.match((await put({ token: TOKEN, channel: '999999999999999999' })).body.error, /text channel/)
  assert.match((await get()).invite, /client_id=42&scope=bot&permissions=52224/)
  assert.equal((await put({ channel: `https://discord.com/channels/7/${CHANNEL}`, order: 'oldest', every: 30 })).status, 204)
  let b = await get()
  assert.deepEqual([b.bot, b.channelName, b.server, b.every, b.ownToken, b.running, b.next], ['Artbot', 'art', 'Void', 30, true, false, null])
  assert.ok(!JSON.stringify(b).includes(TOKEN))
  // The one with a young character isn't counted.
  assert.deepEqual([b.total, b.left, b.links[0].name, b.links[0].count], [2, 2, 'Moons', 2])

  await put({ running: true })
  await until(() => heard.length === 1); await until(async () => (await get()).last)
  b = await get()
  const { payload, files } = heard[0], [e] = payload.embeds
  assert.equal(e.title, 'Moon \\*1\\*'); assert.equal(e.color, 0xb688fe); assert.equal(e.image.url, 'attachment://voidsync-danbooru-1.svg')
  assert.equal(e.description, 'by **[some one](https://danbooru.donmai.us/posts?tags=some_one_%28x%29)**')
  assert.equal(payload.components[0].components[0].url, 'https://danbooru.donmai.us/posts/1')
  assert.deepEqual(files, ['voidsync-danbooru-1.svg true', 'voidsync.png true']); assert.deepEqual(payload.allowed_mentions, { parse: [] })
  assert.ok(Math.abs(b.next - Date.now() - 30 * 60_000) < 5000); assert.equal(b.left, 1)

  // By hand, in between: the next one still comes when it was due.
  await a.call('PUT', '/places', { keys: ['danbooru:4'], folder }); await a.call('POST', '/admin/bots/b/post')
  assert.equal((await get()).next, b.next); heard.pop()
  app.db.prepare("DELETE FROM discord_posts WHERE key != 'danbooru:1'").run(); await a.call('PUT', '/places', { keys: ['danbooru:4'], folder: null })
  assert.equal((await a.call('POST', '/admin/bots/b/post')).status, 204)
  assert.equal(heard[1].payload.embeds[0].title, 'Moon \\*2\\*')
  b = await get()
  assert.deepEqual([b.left, b.next, b.running], [0, null, true])
  assert.equal((await a.call('POST', '/admin/bots/b/post')).status, 502)
  // A new one in the folder, and it goes on when its time has come.
  await a.call('PUT', '/places', { keys: ['danbooru:3'], folder })
  assert.ok((await get()).next > Date.now() + 25 * 60_000)

  // Starting over by itself, not with the same one again.
  await a.call('POST', '/admin/bots/b/post'); await put({ again: true })
  await a.call('POST', '/admin/bots/b/post')
  assert.deepEqual(heard.slice(2).map(h => h.payload.embeds[0].title), ['Moon \\*3\\*', 'Moon \\*1\\*'])
  assert.equal(new Set(heard.map(h => h.payload.nonce)).size, 4)

  // Not allowed to post: it stops and says why, and the picture isn't used up.
  refuse = { status: 403, code: 50013 }
  await put({ running: false }); app.db.prepare('UPDATE discord_bots SET last = 0').run(); await put({ running: true })
  await until(async () => (await get()).error)
  b = await get()
  assert.match(b.error, /isn’t allowed to post here/); assert.deepEqual([b.running, b.next, b.left], [false, null, 2])
  // Something passing is tried again, with the same picture.
  refuse = { status: 500, code: 0 }
  await put({ running: true }); await until(async () => (await get()).error)
  b = await get()
  assert.equal(b.running, true); assert.ok(b.next > Date.now() + 60_000)
  refuse = null

  // Without the arrow there's nothing to do. On another board it doesn't count either.
  await a.call('PUT', '/boards/two', { name: 'Two' })
  await a.call('PATCH', '/board', { upsert: [block('s', 'saved', { 'arrow:x': link }, { board: 'two' })], remove: [] })
  b = await get(); assert.deepEqual([b.links, b.next], [[], null])
  await a.call('PATCH', '/board', { upsert: [block('s', 'saved', { 'arrow:x': link })], remove: [] })
  await a.call('DELETE', `/folders/${folder}`)
  b = await get(); assert.deepEqual([b.links[0].name, b.next], [null, null])
  // Removing the block stops it, and a day later nothing is left.
  await a.call('PATCH', '/board', { upsert: [], remove: ['b'] })
  await get(); assert.ok((app.db.prepare('SELECT gone FROM discord_bots').get() as any).gone)
})
