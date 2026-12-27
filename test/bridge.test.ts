import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import { WebSocketServer, type WebSocket } from 'ws'
import { createApp } from '../server/app.ts'

/** Stands in for Discord: its connection, its API and its files. */
const asked: { method: string; path: string; body: any; files: string[] }[] = [], hello: any[] = []
let bot: WebSocket, ids = 1000n, missed: any[] = [], flags = 0, refuseReading = false
const gate = new WebSocketServer({ port: 0 })
gate.on('connection', ws => {
  bot = ws
  ws.on('message', raw => {
    const m = JSON.parse(String(raw))
    if (m.op !== 2) return
    hello.push(m.d)
    if (refuseReading && m.d.intents & 32768) return ws.close(4014)
    tell('READY', { application: { id: '42' }, guilds: [{ id: '700' }] })
    tell('GUILD_CREATE', { id: '700', name: 'Void', emojis: [], channels: [{ id: '70001', type: 0, name: 'general' }, { id: '70002', type: 0, name: 'art', nsfw: true }, { id: '70003', type: 2, name: 'voice' }] })
  })
  ws.send(JSON.stringify({ op: 10, d: { heartbeat_interval: 60_000 } }))
})
const tell = (t: string, d: unknown) => bot.send(JSON.stringify({ op: 0, s: 1, t, d }))
const fake = createServer((req, res) => {
  const parts: Buffer[] = []
  req.on('data', d => parts.push(d)).on('end', async () => {
    const raw = Buffer.concat(parts), type = req.headers['content-type'] ?? '', path = req.url!
    let body: any = null, files: string[] = []
    if (type.startsWith('multipart')) { const f = await new Response(raw, { headers: { 'content-type': type } }).formData(); body = JSON.parse(String(f.get('payload_json'))); files = [...f.values()].flatMap(v => (typeof v === 'string' ? [] : [v.name])) }
    else if (raw.length) body = JSON.parse(String(raw))
    asked.push({ method: req.method!, path, body, files })
    const say = (status: number, x?: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(x === undefined ? undefined : JSON.stringify(x)) }
    if (path === '/applications/@me') { if (req.method === 'PATCH' && body.flags) flags = body.flags; return say(200, { id: '42', flags, bot_public: true, integration_types_config: { '0': {} } }) }
    if (path === '/applications/42/emojis') return emojisFail ? say(400, { code: 30008 }) : say(200, { id: String(++ids) })
    if (path.endsWith('/webhooks')) return say(200, { id: '900', token: 'hooktoken' })
    if (path.startsWith('/channels/70001/messages')) { const all = missed; missed = []; return say(200, all) }
    if (path === '/webhooks/900/hooktoken' && req.method === 'GET') return say(200, { avatar: null })
    if (path.startsWith('/webhooks/900/hooktoken') && req.method === 'POST') return say(200, { id: String(++ids) })
    if (req.method === 'DELETE' || path.includes('/callback')) return say(204)
    say(200, {})
  })
})
let emojisFail = false
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
const loaded: string[] = []
let app: ReturnType<typeof createApp>, base = ''
before(async () => {
  await new Promise<void>(r => fake.listen(0, r))
  app = createApp({ dbPath: ':memory:', demo: true, trustProxy: true, discordToken: 'secret-token', discordApi: `http://localhost:${(fake.address() as AddressInfo).port}`, discordGateway: `ws://localhost:${(gate.address() as AddressInfo).port}`, discordFiles: (async (u: string) => { loaded.push(u); return new Response(png) }) as any })
  await new Promise<void>(r => app.server.listen(0, r))
  base = `http://localhost:${(app.server.address() as AddressInfo).port}/api`
})
after(() => { for (const s of [app.server, fake]) { s.close(); s.closeAllConnections() } gate.close(); bot?.terminate() })
const until = async (what: () => unknown) => { for (let i = 0; i < 300; i++) { const x = await what(); if (x) return x as any; await new Promise(r => setTimeout(r, 10)) } assert.fail(`Never happened: ${what}`) }

let n = 0
async function signUp(username: string, admin = false) {
  const ip = `10.7.0.${++n}`
  let cookie = ''
  const api = async (method: string, path: string, body?: unknown) => {
    const res = await fetch(base + path, { method, headers: { 'content-type': body instanceof Buffer ? 'image/png' : 'application/json', cookie, 'x-forwarded-for': ip }, body: body === undefined ? undefined : body instanceof Buffer ? new Uint8Array(body) : JSON.stringify(body) })
    cookie = res.headers.getSetCookie()[0]?.split(';')[0] ?? cookie
    return { status: res.status, body: await res.json().catch(() => null) as any }
  }
  const { body } = await api('POST', '/auth/register', { username, displayName: username, password: 'a long password' })
  if (admin) app.db.prepare('UPDATE users SET admin = 1 WHERE id = ?').run(body.id)
  return { id: body.id as number, api }
}
type Person = Awaited<ReturnType<typeof signUp>>
let ada: Person, bo: Person, chat = 0
const messages = async () => (await ada.api('GET', `/conversations/${chat}/messages`)).body as any[]
const hooked = (method: string) => asked.filter(a => a.method === method && a.path.startsWith('/webhooks/900/hooktoken'))
const fromDiscord = (id: string, content: string, more = {}) => ({ id, channel_id: '70001', type: 0, content, author: { id: '555555', username: 'nova', global_name: 'Nova', avatar: 'a1b2c3d4e5f6' }, ...more })

test('linking a group: admins only, and the bot sets itself up', async () => {
  ada = await signUp('ada', true); bo = await signUp('bob')
  await ada.api('POST', '/friends', { username: 'bob' }); await bo.api('POST', `/friends/${ada.id}/accept`)
  chat = (await ada.api('POST', '/conversations', { type: 'group', name: 'Night owls', members: [bo.id] })).body.id
  await until(async () => (await ada.api('GET', '/admin/discord')).body.servers.length)
  const view = (await ada.api('GET', '/admin/discord')).body
  assert.deepEqual(view.servers[0].channels.map((c: any) => c.name), ['art', 'general'])
  assert.ok(!JSON.stringify(view).includes('secret-token'))
  assert.equal(hello[0].intents, 9)
  assert.equal((await bo.api('GET', '/admin/discord')).status, 403)
  assert.equal((await bo.api('PUT', `/conversations/${chat}/discord`, { channel: '70001' })).status, 403)
  assert.equal((await ada.api('PUT', `/conversations/${chat}/discord`, { channel: '70009' })).status, 404)
  assert.equal((await ada.api('PUT', `/conversations/${chat}/discord`, { channel: '70001' })).status, 204)
  assert.equal(flags, 1 << 19)
  assert.match(hooked('POST')[0].body.content, /linked with the group \*\*Night owls\*\*/)
  const seen = (await bo.api('GET', '/social')).body.conversations[0].discord
  assert.deepEqual(seen, { channel: 'general', server: 'Void' })
  // Only now it reads messages.
  await until(() => hello.length === 2 && hello[1].intents === (9 | 512 | 32768))
})
test('a message from here shows on Discord, and changes and goes there too', async () => {
  const { body: m } = await bo.api('POST', `/conversations/${chat}/messages`, { body: 'Hello @everyone' })
  const out = await until(() => hooked('POST').find(a => a.body.content === 'Hello @everyone'))
  assert.equal(out.body.username, 'bob - VoidSync'); assert.deepEqual(out.body.allowed_mentions, { parse: [] })
  await bo.api('PATCH', `/conversations/${chat}/messages/${m.id}`, { body: 'Hello all' })
  await until(() => hooked('PATCH').find(a => a.body.content === 'Hello all'))
  await bo.api('DELETE', `/conversations/${chat}/messages/${m.id}`)
  await until(() => hooked('DELETE').length === 1)
  const { body: file } = await bo.api('POST', `/conversations/${chat}/files?w=1&h=1`, png)
  await bo.api('POST', `/conversations/${chat}/messages`, { body: 'look', attachment: { file: file.id } })
  await until(() => hooked('POST').find(a => a.files[0] === 'voidsync-1.png'))
  const { body: adult } = await bo.api('POST', `/conversations/${chat}/files?w=1&h=1`, png)
  await bo.api('POST', `/conversations/${chat}/messages`, { body: 'hidden', attachment: { file: adult.id, explicit: true } })
  assert.equal((await until(() => hooked('POST').find(a => a.body.content.startsWith('hidden')))).files.length, 0)
})
test('a connection that lost its picture gets it back', async () => { assert.match((await until(() => hooked('PATCH').find(a => a.body.avatar))).body.avatar, /^data:image\/png/) })
test('their profile picture goes along, once, and goes away with a new one', async () => {
  const say = async (body: string) => { await bo.api('POST', `/conversations/${chat}/messages`, { body }); return (await until(() => hooked('POST').find(a => a.body.content === body))).body.avatar_url }, made = () => asked.filter(a => a.path === '/applications/42/emojis'), gone = () => asked.filter(a => a.method === 'DELETE' && a.path.startsWith('/applications/42/emojis/')).map(a => a.path.split('/').at(-1))
  assert.equal(await say('no picture yet'), undefined)
  assert.equal((await bo.api('PUT', '/me/avatar', png)).status, 200)
  const first = await say('look at me'), id = first.match(/^https:\/\/cdn\.discordapp\.com\/emojis\/(\d+)\.png\?size=128$/)[1]
  assert.match(made()[0].body.image, /^data:image\/png;base64,/); assert.match(made()[0].body.name, /^\w{2,32}$/)
  assert.equal(await say('again'), first); assert.equal(made().length, 1)
  await bo.api('PUT', '/me/avatar', png); assert.notEqual(await say('new one'), first)
  await until(() => gone().includes(id))
  // Without it, the message comes all the same, and Discord isn't asked with every one.
  emojisFail = true; await bo.api('PUT', '/me/avatar', png); assert.equal(await say('refused'), undefined); const n = made().length; assert.equal(await say('still'), undefined); assert.equal(made().length, n); emojisFail = false
})
test('a reply brings along the whole message it answers', async () => {
  const long = Array.from({ length: 90 }, (_, i) => `word${i}`).join(' '), text = `${long}\nsecond *line* https://example.org/a_b`
  const { body: m } = await ada.api('POST', `/conversations/${chat}/messages`, { body: text }); await until(() => hooked('POST').find(a => a.body.content.startsWith('word0')))
  const { body: re } = await bo.api('POST', `/conversations/${chat}/messages`, { body: 'true', replyTo: m.id }); assert.equal(re.reply.body, text)
  const { content } = (await until(() => hooked('POST').find(a => a.body.content.endsWith('\ntrue')))).body, lines = content.split('\n')
  assert.match(lines[0], /^-# Reply to \[ada\]\(<https:\/\/discord\.com\/channels\/700\/70001\/\d+>\): word0 /); assert.ok(content.includes('word89')); assert.equal(lines.at(-2), '-# second \\*line\\* <https://example.org/a_b>')
  await bo.api('PATCH', `/conversations/${chat}/messages/${re.id}`, { body: 'very true' }); await until(() => hooked('PATCH').find(a => a.body.content === content.replace(/true$/, 'very true')))
  // Longer than one message there can be: no line loses its mark.
  const { body: huge } = await ada.api('POST', `/conversations/${chat}/messages`, { body: 'lorem ipsum '.repeat(166) }); await bo.api('POST', `/conversations/${chat}/messages`, { body: 'the end', replyTo: huge.id })
  const last = await until(() => hooked('POST').find(a => a.body.content.endsWith('the end'))), all = hooked('POST'), parts = all.slice(all.findIndex(a => a.body.content.startsWith('-# Reply to [ada]') && a.body.content.includes('lorem')), all.indexOf(last) + 1)
  assert.ok(parts.length > 1); for (const p of parts) { assert.ok(p.body.content.length <= 2000); assert.ok(p.body.content.split('\n').every((x: string) => x === 'the end' || x.startsWith('-# '))) }
  assert.equal(parts.flatMap(p => p.body.content.match(/lorem ipsum/g) ?? []).length, 166)
})
test('a message from Discord shows here, with its author, pictures, changes and pings', async () => {
  const before = hooked('POST').length
  tell('MESSAGE_CREATE', fromDiscord('5000000001', 'hey @bob <@77>', { mentions: [{ id: '77', username: 'zed' }], attachments: [{ url: 'https://cdn.discordapp.com/attachments/1/2/cat.png?ex=1', filename: 'cat.png', width: 10, height: 20 }, { url: 'https://evil.example/x.png', filename: 'x.png', width: 1, height: 1 }] }))
  const m = await until(async () => (await messages()).find(m => m.outside))
  assert.equal(m.body, 'hey @bob @zed\n(file: x.png)'); assert.deepEqual(m.mentions, [bo.id]); assert.equal(m.outside.name, 'Nova')
  assert.equal(m.attachment.h, 20); assert.deepEqual(loaded, ['https://cdn.discordapp.com/attachments/1/2/cat.png?ex=1'])
  // The stand-in is nobody people could find.
  assert.ok(!(await ada.api('GET', '/admin')).body.users.some((u: any) => u.id === m.userId))
  assert.equal((await ada.api('POST', '/friends', { username: ':discord' })).status, 404)
  assert.equal((await ada.api('POST', '/auth/login', { username: ':discord', password: '' })).status, 401)
  tell('MESSAGE_UPDATE', fromDiscord('5000000001', 'hey', { edited_timestamp: 'now' }))
  await until(async () => (await messages()).find(x => x.id === m.id)?.body === 'hey')
  tell('MESSAGE_DELETE', { id: '5000000001', channel_id: '70001' })
  await until(async () => !(await messages()).some(x => x.id === m.id))
  // Bots, webhooks and other channels stay out, and nothing goes back where it came from.
  tell('MESSAGE_CREATE', fromDiscord('5000000002', 'beep', { webhook_id: '900' })); tell('MESSAGE_CREATE', { ...fromDiscord('5000000003', 'other'), channel_id: '70002' })
  tell('MESSAGE_CREATE', fromDiscord('5000000004', 'last one'))
  await until(async () => (await messages()).some(m => m.body === 'last one'))
  assert.ok(!(await messages()).some(m => ['beep', 'other'].includes(m.body))); assert.equal(hooked('POST').length, before)
})
test('someone with a linked account writes as themselves', async () => {
  app.db.prepare("UPDATE users SET discord_id = '666666', discord_name = 'bo!' WHERE id = ?").run(bo.id)
  tell('MESSAGE_CREATE', { ...fromDiscord('5000000005', 'from my phone'), author: { id: '666666', username: 'bo_real' } })
  const m = await until(async () => (await messages()).find(m => m.body === 'from my phone'))
  assert.equal(m.userId, bo.id)
  assert.equal((await bo.api('PATCH', `/conversations/${chat}/messages/${m.id}`, { body: 'x' })).status, 400)
})
test('what was missed comes after a pause, once and in order', async () => {
  missed = [fromDiscord('5000000007', 'second'), fromDiscord('5000000006', 'first'), fromDiscord('5000000005', 'from my phone')]
  bot.close(1000)
  await until(async () => (await messages()).some(m => m.body === 'second'))
  assert.deepEqual((await messages()).slice(-3).map(m => m.body), ['from my phone', 'first', 'second'])
  assert.ok(asked.some(a => a.path === '/channels/70001/messages?after=5000000005&limit=100'))
})

const click = (more: any) => tell('INTERACTION_CREATE', { id: '1', token: 'tok', application_id: '42', type: 2, channel: { id: '9' }, user: { id: '666666' }, ...more })
const answers = () => asked.filter(a => a.path === '/interactions/1/tok/callback')
const target = (m: any) => ({ data: { type: 3, name: 'Send to VoidSync', target_id: '8', resolved: { messages: { 8: { id: '8', author: { username: 'nova' }, ...m } } } } })
test('“Send to VoidSync” in Discord: registered, and only for people with an account', async () => {
  const made = await until(() => asked.find(a => a.path === '/applications/42/commands'))
  assert.deepEqual([made.body.type, made.body.integration_types], [3, [0, 1]])
  assert.equal((await bo.api('GET', '/features')).body.discordApp, '42')
  click({ user: { id: '123123' }, ...target({ content: 'hi' }) })
  const no = await until(() => answers()[0])
  assert.equal(no.body.data.flags, 64); assert.match(no.body.data.content, /Link your Discord account/)
})
test('a message goes to a chat, can be taken back, and pictures go to the collection', async () => {
  const { id: folder } = (await bo.api('POST', '/folders', { name: 'Finds' })).body
  const pic = { content: 'wow @everyone', attachments: [{ url: 'https://cdn.discordapp.com/attachments/1/2/dog.png', filename: 'dog.png', width: 5, height: 5 }] }
  click(target(pic))
  const list = (await until(() => answers()[1])).body.data.components[0].components[0]
  assert.deepEqual(list.options.map((o: any) => o.value), [`c:${chat}`, 'n', 's:0', `s:${folder}`])
  // Nobody else can use it.
  click({ type: 3, user: { id: '999' }, data: { custom_id: list.custom_id, values: [`c:${chat}`] } })
  await until(() => answers()[2])
  click({ type: 3, data: { custom_id: list.custom_id, values: [`c:${chat}`] } })
  const done = await until(() => asked.find(a => a.path === '/webhooks/42/tok/messages/@original'))
  assert.equal(done.body.content, 'Sent to **Night owls**.')
  const m = (await messages()).at(-1)
  assert.equal(m.userId, bo.id); assert.equal(m.attachment.kind, 'image'); assert.match(m.body, /— nova on Discord$/); assert.ok(!m.everyone)
  click({ type: 3, data: { custom_id: done.body.components[0].components[0].custom_id } })
  await until(async () => !(await messages()).some(x => x.id === m.id))
  click(target(pic))
  const again = (await until(() => answers().findLast(a => a.body.data.components?.length && a.body.data.components[0].components[0].custom_id !== list.custom_id))).body.data.components[0].components[0]
  click({ type: 3, data: { custom_id: again.custom_id, values: [`s:${folder}`] } })
  await until(() => asked.some(a => a.body?.content === 'It’s in your collection.'))
  const art = (app.db.prepare('SELECT data, folder FROM saves WHERE user_id = ?').get(bo.id) as any)
  assert.equal(art.folder, folder); assert.equal(JSON.parse(art.data).source, 'own')
})
test('unlinking: the owner or an admin', async () => {
  assert.equal((await bo.api('DELETE', `/conversations/${chat}/discord`)).status, 403)
  assert.equal((await ada.api('DELETE', `/conversations/${chat}/discord`)).status, 204)
  assert.ok(asked.some(a => a.method === 'DELETE' && a.path === '/webhooks/900/hooktoken'))
  await until(() => hello.at(-1).intents === 9)
})
test('without the permission to read, emotes still work and the chat says why', async () => {
  refuseReading = true
  await until(async () => (await ada.api('GET', '/admin/discord')).body.connected)
  assert.equal((await ada.api('PUT', `/conversations/${chat}/discord`, { channel: '70002' })).status, 204)
  await until(async () => /Message Content Intent/.test((await bo.api('GET', '/social')).body.conversations[0].discord?.trouble ?? ''))
})
