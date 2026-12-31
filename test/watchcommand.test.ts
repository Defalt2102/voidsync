import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import { WebSocket, WebSocketServer } from 'ws'
import { createApp } from '../server/app.ts'
import { readLink } from '../server/discordwatch.ts'

/** “/watch” inside Discord: the watchroom of a channel, and the card that shows what's on there. */
const asked: { method: string; path: string; body: any }[] = [], gate = new WebSocketServer({ port: 0 })
let bot: WebSocket, app: ReturnType<typeof createApp>, base = '', posted = 500, blind = false
gate.on('connection', ws => {
  bot = ws
  ws.on('message', raw => { if (JSON.parse(String(raw)).op === 2) tell('READY', { application: { id: '42' }, guilds: [] }) })
  ws.send(JSON.stringify({ op: 10, d: { heartbeat_interval: 60_000 } }))
})
const tell = (t: string, d: unknown) => bot.send(JSON.stringify({ op: 0, s: 1, t, d }))
const discord = createServer((req, res) => {
  let raw = ''
  req.on('data', d => { raw += d }).on('end', () => {
    const path = req.url!, body = raw ? JSON.parse(raw) : null
    asked.push({ method: req.method!, path, body })
    const say = (status: number, x: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(x)) }
    if (path === '/applications/@me') return say(200, { id: '42', bot_public: true, redirect_uris: ['http://localhost:3000/api/discord/callback', 'https://void.example/api/discord/callback'], integration_types_config: { 0: {}, 1: {} } })
    if (path.startsWith('/channels/') && blind) return say(403, { code: 50001 })
    if (path.endsWith('/messages/@original') && req.method === 'GET') return say(200, { id: String(++posted) })
    say(200, {})
  })
})
before(async () => {
  await new Promise<void>(r => discord.listen(0, r))
  app = createApp({ dbPath: ':memory:', demo: true, trustProxy: true, discordToken: 't', discordSoon: 30, discordApi: `http://localhost:${(discord.address() as AddressInfo).port}`, discordGateway: `ws://localhost:${(gate.address() as AddressInfo).port}` })
  await new Promise<void>(r => app.server.listen(0, r))
  base = `http://localhost:${(app.server.address() as AddressInfo).port}`
})
after(() => { for (const s of [app.server, discord]) { s.close(); s.closeAllConnections() } gate.close(); bot?.terminate() })
const until = async (what: () => unknown) => { for (let i = 0; i < 300; i++) { const x = await what(); if (x) return x as any; await new Promise(r => setTimeout(r, 10)) } assert.fail(`Never happened: ${what}`) }

let n = 0
async function signUp(username: string, discordId?: string) {
  const ip = `10.8.0.${++n}`
  let cookie = ''
  const api = async (method: string, path: string, body?: unknown) => {
    const res = await fetch(`${base}/api${path}`, { method, headers: { 'content-type': 'application/json', cookie, 'x-forwarded-for': ip }, body: body === undefined ? undefined : JSON.stringify(body) })
    cookie = res.headers.getSetCookie()[0]?.split(';')[0] ?? cookie
    return { status: res.status, body: await res.json().catch(() => null) as any }
  }
  const { body } = await api('POST', '/auth/register', { username, displayName: username, password: 'a long password' })
  if (discordId) app.db.prepare('UPDATE users SET discord_id = ? WHERE id = ?').run(discordId, body.id)
  /** Has a watchroom open, as its block does. */
  const enter = async (room: number) => {
    const ws = new WebSocket(`${base.replace('http', 'ws')}/ws`, { headers: { cookie, origin: base } })
    await new Promise(r => ws.once('open', r))
    ws.send(JSON.stringify({ t: 'rooms', ids: [room] }))
    return ws
  }
  return { id: body.id as number, api, enter }
}
let nova: Awaited<ReturnType<typeof signUp>>, kim: typeof nova, sly: typeof nova, room: any
const write = (link?: string, more: any = {}) => tell('INTERACTION_CREATE', { id: '1', token: 'tok', application_id: '42', type: 2, guild_id: '700', channel: { id: '9', name: 'movies' }, member: { user: { id: '111' } }, data: { type: 1, name: 'watch', ...(link && { options: [{ type: 3, name: 'link', value: link }] }) }, ...more })
const answers = () => asked.filter(a => a.path.endsWith('/callback')), edits = () => asked.filter(a => a.method === 'PATCH' && a.path !== '/applications/@me')
const text = (m: any) => m.embeds[0].description as string

test('which links a watchroom takes', () => {
  assert.deepEqual(readLink('youtu.be/dQw4w9WgXcQ'), { url: 'https://youtu.be/dQw4w9WgXcQ', site: 'YouTube', youtube: 'dQw4w9WgXcQ' })
  assert.equal(readLink('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL1')?.youtube, 'dQw4w9WgXcQ')
  assert.equal(readLink('https://twitch.tv/nova')?.site, 'Twitch')
  assert.deepEqual(readLink('https://example.org/moon.mp4'), { url: 'https://example.org/moon.mp4', site: undefined, youtube: null })
  for (const no of ['https://www.youtube.com/playlist?list=PL1', 'https://example.org/page', 'http://example.org/moon.mp4', 'https://twitch.tv/', 'javascript:alert(1)', 'https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ', 'no link']) assert.equal(readLink(no), null, no)
})
test('the command is registered, and only for people with an account', async () => {
  const made = await until(() => asked.find(a => a.path === '/applications/42/commands' && a.body.name === 'watch'))
  assert.equal(made.body.type, 1); assert.equal(asked.filter(a => a.path === '/applications/42/commands').length, 2)
  nova = await signUp('nova', '111'); kim = await signUp('kim', '222'); sly = await signUp('sly')
  write(undefined, { member: { user: { id: '999' } } })
  assert.equal((await until(() => answers()[0])).body.data.flags, 64)
  assert.equal((app.db.prepare('SELECT count(*) n FROM rooms').get() as any).n, 0)
  write('https://example.org/page')
  assert.match((await until(() => answers()[1])).body.data.content, /can’t play this link/)
})
test('it opens the channel’s watchroom and posts a card for everyone', async () => {
  write('https://www.youtube.com/watch?v=dQw4w9WgXcQ')
  const { type, data } = (await until(() => answers()[2])).body
  room = (await nova.api('GET', '/rooms')).body[0]
  assert.equal(room.name, 'movies on Discord'); assert.equal(room.state.video.url, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'); assert.ok(room.state.playing)
  assert.equal(type, 4); assert.equal(data.flags, undefined); assert.deepEqual(data.allowed_mentions, { parse: [] })
  assert.equal(data.components[0].components[0].url, `https://void.example/?go=room:${room.code}`)
  assert.equal(data.embeds[0].image.url, 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg')
  assert.match(text(data), /A video on YouTube[^]*Nobody’s there right now/)
})
test('the card follows what’s on and who’s there', async () => {
  const last = () => text(edits().at(-1)?.body ?? { embeds: [{ description: '' }] })
  await until(() => app.db.prepare('SELECT 1 FROM discord_cards').get())
  const a = await nova.enter(room.id)
  await until(() => /\nOne person is there/.test(last()))
  // Only those who show friends where they are get named.
  app.db.prepare('UPDATE users SET watching = 1 WHERE id IN (?, ?)').run(nova.id, kim.id)

  await nova.api('PATCH', `/rooms/${room.id}/videos/${room.state.video.id}`, { title: 'A *starry* <@1> night' })
  await until(() => /\nnova is there/.test(last()) && last().includes('**A \\*starry\\* \\<@1\\> night** on YouTube'))
  // The code on the card is all it takes.
  assert.equal((await kim.api('POST', '/rooms/join', { code: room.code })).status, 200); assert.equal((await sly.api('POST', '/rooms/join', { code: room.code })).status, 200)
  const b = await kim.enter(room.id), c = await sly.enter(room.id)
  await until(() => /nova, kim and 1 more are there/.test(last()))
  await nova.api('POST', `/rooms/${room.id}/videos`, { url: 'https://adult.example/very-explicit.mp4', later: true })
  await until(() => /One more after this/.test(last()))
  await nova.api('POST', `/rooms/${room.id}/next`, { from: room.state.video.id })
  await until(() => /▶ A file\n/.test(last()))
  assert.ok(!JSON.stringify(edits()).includes('explicit')); assert.equal(edits().at(-1)!.body.embeds[0].image, undefined)
  assert.ok(edits().every(e => e.path === '/webhooks/42/tok/messages/@original'))
  b.close(); c.close(); await until(() => /\nnova is there/.test(last()))
  // With someone there, another link waits its turn, and the older card says that there's a newer one.
  const before = answers().length
  write('https://vimeo.com/76979871')
  const next = (await until(() => answers()[before])).body.data
  assert.match(text(next), /▶ A file\nOne more after this/)
  await until(() => edits().some(e => /newer card/.test(text(e.body)))); assert.equal((app.db.prepare('SELECT count(*) n FROM discord_cards').get() as any).n, 1)
  assert.equal((await nova.api('GET', '/rooms')).body.length, 1)
  a.close(); await until(() => /Nobody’s there/.test(last()))
})
test('later the bot changes it by itself, and lets go of it where it can’t', async () => {
  const id = (app.db.prepare('SELECT message FROM discord_cards').get() as any).message
  app.db.prepare('UPDATE discord_cards SET made = made - 3600000').run()
  await nova.api('PATCH', `/rooms/${room.id}`, { name: 'Film club' })
  const e = await until(() => edits().find(e => e.path === `/channels/9/messages/${id}`))
  assert.equal(e.body.embeds[0].title, 'Film club')
  blind = true
  await nova.api('PATCH', `/rooms/${room.id}`, { name: 'Night club' })
  await until(() => !app.db.prepare('SELECT 1 FROM discord_cards').get())
  blind = false
})
test('once the watchroom is gone, the card says so', async () => {
  write()
  await until(() => app.db.prepare('SELECT 1 FROM discord_cards').get())
  for (const u of [nova, kim, sly]) assert.equal((await u.api('DELETE', `/rooms/${room.id}/members/${u.id}`)).status, 204)
  const e = await until(() => edits().find(e => /closed/.test(text(e.body))))
  assert.deepEqual(e.body.components, [])
  await until(() => !app.db.prepare('SELECT 1 FROM discord_cards').get())
})
