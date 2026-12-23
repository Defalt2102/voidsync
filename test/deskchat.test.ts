import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import { createApp } from '../server/app.ts'

let app: ReturnType<typeof createApp>, base = '', n = 0
before(async () => {
  app = createApp({ dbPath: ':memory:', demo: true, trustProxy: true })
  await new Promise<void>(r => app.server.listen(0, r))
  base = `http://localhost:${(app.server.address() as AddressInfo).port}/api`
})
after(() => { app.server.close(); app.server.closeAllConnections() })

async function signUp(username: string) {
  let cookie = ''
  const ip = `10.2.0.${++n}`
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await fetch(base + path, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'Content-Type': 'application/json', cookie, 'x-forwarded-for': ip } })
    cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie
    const text = await res.text()
    return { status: res.status, body: text ? JSON.parse(text) : null }
  }
  const { body } = await call('POST', '/auth/register', { username, password: 'correct horse' })
  const chats = async () => (await call('GET', '/social')).body.deskChats as any[]
  return { call, chats, id: body.id as number }
}
const block = (id: string, type: string) => ({ id, type, x: 0, y: 0, w: 300, h: 300, z: 1, config: {} })

test('a Shared-Chat has exactly the people of its board', async () => {
  const [a, b, c] = [await signUp('owner'), await signUp('second'), await signUp('outsider')]
  const desk = (await a.call('POST', '/desks', { name: 'Ours' })).body, blocks = `/desks/${desk.id}/blocks`
  assert.deepEqual(await a.chats(), [])
  assert.equal((await a.call('PATCH', blocks, { add: [block('t', 'deskchat')], change: [], remove: [] })).status, 204)
  const [chat] = await a.chats(), at = `/conversations/${chat.id}`
  assert.equal(chat.name, 'Ours'); assert.equal(chat.desk, desk.id); assert.equal(chat.type, 'desk')
  assert.deepEqual((await a.call('GET', '/social')).body.conversations, [])
  const first = (await a.call('POST', `${at}/messages`, { body: 'hello' })).body
  assert.equal((await b.call('GET', `${at}/messages`)).status, 404)

  // Joining the board brings them in, without unread messages, but with what was said.
  await b.call('POST', '/desks/join', { code: desk.code })
  assert.equal((await b.chats())[0].unread, 0)
  assert.equal((await b.call('GET', `${at}/messages`)).body[0].body, 'hello')
  const said = (await b.call('POST', `${at}/messages`, { body: 'hi @owner', replyTo: first.id })).body
  assert.deepEqual(said.mentions, [a.id])
  assert.equal((await a.chats())[0].pings, 1)
  assert.equal((await b.call('PUT', `${at}/messages/${first.id}/reactions`, { emoji: '👍' })).status, 204)
  assert.equal((await b.call('PUT', `${at}/messages/${first.id}/pin`)).status, 204)

  // Nobody else gets in, and it can't be left or renamed by itself.
  await a.call('POST', '/friends', { username: 'outsider' }); await c.call('POST', `/friends/${a.id}/accept`)
  assert.equal((await a.call('POST', `${at}/members`, { members: [c.id] })).status, 400)
  assert.equal((await a.call('POST', `${at}/leave`)).status, 400)
  assert.equal((await a.call('PATCH', at, { name: 'Mine' })).status, 403)
  for (const [m, p, body] of [['GET', '/messages'], ['GET', '/pins'], ['GET', '/find?q=hello'], ['POST', '/messages', { body: 'x' }], ['POST', '/files?w=1&h=1', {}]] as const) assert.equal((await c.call(m, at + p, body)).status, 404)

  await a.call('PATCH', `/desks/${desk.id}`, { name: 'Renamed' })
  assert.equal((await b.chats())[0].name, 'Renamed')

  // Without the block it's nowhere. Put back, everything is still there.
  await b.call('PATCH', blocks, { add: [], change: [], remove: ['t'] })
  assert.deepEqual(await a.chats(), [])
  await b.call('PATCH', blocks, { add: [block('t2', 'deskchat')], change: [], remove: [] })
  assert.equal((await a.chats())[0].id, chat.id)

  // Removed from the board is removed from the chat.
  await a.call('DELETE', `/desks/${desk.id}/members/${b.id}`)
  assert.deepEqual(await b.chats(), [])
  assert.equal((await b.call('GET', `${at}/messages`)).status, 404)
  assert.equal((await a.chats())[0].members.length, 1)
  await a.call('DELETE', `/desks/${desk.id}/members/${a.id}`)
  assert.equal((app.db.prepare('SELECT count(*) n FROM conversations WHERE desk_id IS NOT NULL').get() as any).n, 0)
})

test('a Shared-Chat stays off own boards and out of templates', async () => {
  const a = await signUp('alone')
  assert.equal((await a.call('PATCH', '/board', { upsert: [block('t', 'deskchat')], remove: [] })).status, 400)
  assert.equal((await a.call('POST', '/templates', { name: 'T', notes: false, blocks: [block('t', 'deskchat')] })).status, 400)
  const t = await a.call('POST', '/templates', { name: 'T', notes: false, blocks: [block('t', 'deskchat'), block('n', 'note')] })
  assert.deepEqual(t.body.blocks.map((b: any) => b.type), ['note'])
})
