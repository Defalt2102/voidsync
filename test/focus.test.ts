/** Focusing and statuses that end by themselves. */
import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import { WebSocket } from 'ws'
import { createApp } from '../server/app.ts'

const { server, db, focused, bell } = createApp({ dbPath: ':memory:', demo: true, trustProxy: true })
let base = '', people = 0
before(async () => { await new Promise<void>(r => server.listen(0, r)); base = `http://localhost:${(server.address() as AddressInfo).port}` })
after(() => { server.close(); server.closeAllConnections() })

async function signUp(username: string) {
  let cookie = ''
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await fetch(`${base}/api${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'Content-Type': 'application/json', cookie, 'x-forwarded-for': `10.1.0.${people}` } })
    cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie
    const text = await res.text()
    return { status: res.status, body: text ? JSON.parse(text) : null }
  }
  people++
  const id = (await call('POST', '/auth/register', { username, password: 'correct horse' })).body.id as number, events: any[] = []
  const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { cookie } })
  ws.on('message', d => events.push(JSON.parse(String(d))))
  await new Promise(r => ws.once('open', r))
  return { call, id, events, ws }
}
type Who = Awaited<ReturnType<typeof signUp>>
const pal = async (a: Who, b: Who, name: string) => { await a.call('POST', '/friends', { username: name }); await b.call('POST', `/friends/${a.id}/accept`) }
const heard = async (p: Who, fits: (e: any) => boolean) => { for (let i = 0; i < 100; i++) { const e = p.events.find(fits); if (e) return e; await new Promise(r => setTimeout(r, 10)) } assert.fail('never heard') }
const seenBy = async (p: Who, id: number) => (await p.call('GET', '/social')).body.friends.find((f: any) => f.id === id)
const soon = (min: number) => Date.now() + min * 60_000

test('a status ends when its owner said, and only then', async () => {
  const a = await signUp('ends_a'), b = await signUp('ends_b'); await pal(a, b, 'ends_b')
  assert.equal((await a.call('PATCH', '/me', { status: 'x', statusUntil: Date.now() - 1 })).status, 400)
  const until = soon(30)
  await a.call('PATCH', '/me', { status: 'Gaming until 22:00' }); assert.equal((await a.call('GET', '/me')).body.statusUntil, null, 'the text is never read')
  await a.call('PATCH', '/me', { status: 'Gaming', statusUntil: until })
  await a.call('PATCH', '/me', { bio: 'hi' }); assert.equal((await a.call('GET', '/me')).body.statusUntil, until, 'other changes leave it')
  focused.due(); assert.equal((await seenBy(b, a.id)).status, 'Gaming')
  b.events.length = 0; db.prepare('UPDATE users SET status_until = 1 WHERE id = ?').run(a.id); focused.due()
  await heard(b, e => e.t === 'social' && e.user?.id === a.id && e.user.status === '')
  const me = (await a.call('GET', '/me')).body; assert.deepEqual([me.status, me.statusUntil], ['', null])
  await a.call('PATCH', '/me', { status: 'Out', statusUntil: until }); await a.call('PATCH', '/me', { status: '' }); assert.equal((await a.call('GET', '/me')).body.statusUntil, null)
})

test('focusing: friends see it, can join, and it ends by itself', async () => {
  const a = await signUp('foc_a'), b = await signUp('foc_b'), c = await signUp('foc_c'); await pal(a, b, 'foc_b')
  const until = soon(25)
  for (const bad of [{ until: Date.now() - 1 }, { until: soon(60 * 13) }, { until, text: 'x'.repeat(81) }]) assert.equal((await a.call('PUT', '/focus', bad)).status, 400)
  assert.equal((await a.call('PUT', '/focus', { until, ask: [c.id] })).status, 403, 'only friends are asked')
  await a.call('PATCH', '/me', { mode: 'away', status: 'Tea' })
  assert.equal((await a.call('PUT', '/focus', { until, text: 'Maths', ask: [b.id] })).status, 204)
  const seen = (await seenBy(b, a.id)).focus; assert.deepEqual([seen.until, seen.text], [until, 'Maths'])
  const asked = await heard(b, e => e.t === 'notice' && e.notice.kind === 'focus'); assert.deepEqual([asked.say, asked.notice.text], [true, '25 minutes: Maths'])
  assert.equal((await c.call('POST', `/focus/with/${a.id}`)).status, 404, 'strangers can’t join')
  assert.equal((await b.call('POST', `/focus/with/${a.id}`)).status, 204)
  const mine = (await b.call('GET', '/me')).body.focus; assert.deepEqual([mine.until, mine.group, mine.text], [until, seen.group, ''])
  assert.deepEqual((await b.call('GET', '/notices')).body.filter((n: any) => n.kind === 'focus'), [], 'answered')
  // Changing the text keeps the group.
  await a.call('PUT', '/focus', { until, text: 'Physics' }); assert.equal((await a.call('GET', '/me')).body.focus.group, seen.group)
  db.prepare('UPDATE users SET focus_until = ? WHERE id = ?').run(Date.now() - 1, a.id); focused.due()
  assert.equal((await heard(a, e => e.t === 'focus-over')).missed, 0)
  const me = (await a.call('GET', '/me')).body; assert.deepEqual([me.focus, me.mode, me.status], [null, 'away', 'Tea'], 'everything is as before')
  assert.equal((await a.call('POST', `/focus/with/${b.id}`)).status, 204)
  await a.call('PUT', '/focus', { until, ask: [b.id] }); await a.call('DELETE', '/focus')
  assert.deepEqual((await b.call('GET', '/notices')).body.filter((n: any) => n.kind === 'focus'), [], 'called off')
  assert.equal((await a.call('GET', '/me')).body.focus, null)
})

test('while focusing nothing is said, not even reminders, and it waits under the bell', async () => {
  const a = await signUp('hush_a'), b = await signUp('hush_b'); await pal(a, b, 'hush_b')
  a.ws.send(JSON.stringify({ t: 'here', on: true })); await new Promise(r => setTimeout(r, 50))
  const remind = async (id: string) => { await a.call('PUT', '/reminders', { list: [{ id, at: soon(1), title: id, text: 'Now' }] }); db.prepare('UPDATE reminders SET at = ?').run(Date.now() - 1); bell.due(); return heard(a, e => e.t === 'notice' && e.notice.what === id) }
  assert.equal((await remind('before')).say, true)
  await a.call('PUT', '/focus', { until: soon(25) })
  assert.ok(!(await remind('during')).say)
  await b.call('PUT', '/focus', { until: soon(25), ask: [a.id] })
  assert.ok(!(await heard(a, e => e.t === 'notice' && e.notice.kind === 'focus')).say)
  db.prepare('UPDATE users SET focus_until = ? WHERE id = ?').run(Date.now() - 1, a.id); focused.due()
  assert.equal((await heard(a, e => e.t === 'focus-over')).missed, 2)
  assert.equal((await remind('after')).say, true)
})

test('the block knows who is there and who was asked, and the invitation is in the chat', async () => {
  const a = await signUp('crew_a'), b = await signUp('crew_b'), c = await signUp('crew_c'); await pal(a, b, 'crew_b'); await pal(a, c, 'crew_c')
  const crew = async (p: Who) => { const { here, asked } = (await p.call('GET', '/focus')).body; return [here.map((u: any) => u.id), asked.map((u: any) => u.id)] }, until = soon(25)
  assert.deepEqual(await crew(a), [[], []])
  await a.call('PUT', '/focus', { until, text: 'Maths', ask: [b.id, c.id, b.id] })
  assert.deepEqual(await crew(a), [[], [b.id, c.id]])
  const said = (await heard(b, e => e.t === 'message')).message, { group } = (await a.call('GET', '/me')).body.focus
  const { src, w, h, ...invitation } = said.attachment; assert.deepEqual([said.userId, invitation], [a.id, { kind: 'focus', by: a.id, group, until, title: 'Maths' }])
  assert.ok(src && w && h, 'pages from before 1.100.1 need a picture, or their chat stops')
  assert.equal(b.events.filter(e => e.t === 'message').length, 1, 'asked twice, said once')
  a.events.length = 0; await b.call('POST', `/focus/with/${a.id}`)
  assert.deepEqual((await heard(a, e => e.t === 'focus-crew')).crew.here.map((u: any) => u.id), [b.id])
  await c.call('POST', `/focus/with/${a.id}`)
  assert.deepEqual([await crew(a), await crew(b)], [[[b.id, c.id], []], [[a.id, c.id], []]], 'friends of a friend are there too')
  // The same chat again, and changing the text asks nobody anew.
  await c.call('DELETE', '/focus'); await a.call('PUT', '/focus', { until, text: 'Physics' }); assert.deepEqual(await crew(a), [[b.id], [c.id]])
  await a.call('PUT', '/focus', { until, ask: [c.id] }); const chats = (await c.call('GET', '/social')).body.conversations
  assert.deepEqual([chats.length, chats[0].unread], [1, 2])
  await a.call('DELETE', '/focus'); assert.deepEqual([await crew(a), await crew(b)], [[[], []], [[], []]])
})
