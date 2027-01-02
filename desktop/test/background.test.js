import assert from 'node:assert/strict'
import test from 'node:test'
import { background, waiting } from '../src/background.js'
import { tell } from '../src/told.js'

const me = { id: 1, mode: 'on' }, kai = { id: 2, displayName: 'Kai', avatar: null }
const social = () => ({ conversations: [{ id: 5, type: 'dm', muted: 'no', unread: 0, pings: 0 }, { id: 6, type: 'group', name: 'Crew', muted: 'no', unread: 0, pings: 0 }, { id: 7, type: 'dm', muted: 'all', unread: 4, pings: 1 }], deskChats: [], incoming: [], blocked: [{ id: 9 }], notes: { 2: { nick: 'K' } } })
const message = (conversationId, body, more = {}) => ({ t: 'message', from: kai, message: { conversationId, body, mentions: [], attachment: null, ...more } })

test('tells what the server would send to a browser', () => {
  assert.deepEqual(tell(message(5, 'hi <:wave:12345678>'), me, social()), { private: true, title: 'K', body: 'hi :wave:', to: 'chat:5', who: kai })
  assert.equal(tell(message(6, 'hi'), me, social()), null)
  assert.equal(tell(message(6, 'hi', { mentions: [1] }), me, social()).title, 'K pinged you in Crew')
  assert.equal(tell(message(7, 'hi', { mentions: [1] }), me, social()), null)
  assert.equal(tell(message(5, 'hi'), { ...me, mode: 'dnd' }, social()), null)
  assert.equal(tell(message(5, 'hi'), { ...me, focus: { until: Date.now() + 60_000 } }, social()), null)
  assert.equal(tell(message(5, 'hi'), { ...me, focus: { until: Date.now() - 1 } }, social())?.title, 'K')
  assert.equal(tell({ ...message(5, 'hi'), from: { id: 9 } }, me, social()), null)
  assert.equal(tell({ ...message(5, 'hi'), from: me }, me, social()), null)
  assert.equal(tell({ t: 'notice', notice: { kind: 'ping', user: kai } }, me, social()), null)
  assert.equal(waiting(social(), [{ kind: 'remind' }, { kind: 'ping' }]), 1)
})

function rig(answers, Socket) {
  const got = { told: [], count: [], lost: 0 }
  const it = background({ home: 'http://x.test', cookies: { get: async () => [{ value: 'secret' }] }, ask: async path => { const a = answers(path); return a === 401 ? new Response('', { status: 401 }) : Response.json(a) }, told: t => got.told.push(t.body), count: n => got.count.push(n), lost: () => { got.lost++ }, Socket })
  return { it, got }
}
const all = path => (path === '/api/me' ? me : path === '/api/social' ? social() : [])
test('listens with the sign-in, counts, and stops', async () => {
  let ws
  const { it, got } = rig(all, class { constructor(url, o) { ws = this; this.url = url; this.o = o; setTimeout(() => this.onopen()) } close() { this.onclose() } })
  assert.equal(await it.start(), 'on')
  assert.equal(ws.url, 'ws://x.test/ws'); assert.deepEqual(ws.o.headers, { Cookie: 'voidsync_session=secret', Origin: 'http://x.test' })
  ws.onmessage({ data: JSON.stringify(message(5, 'one')) }); ws.onmessage({ data: JSON.stringify(message(6, 'two')) }); ws.onmessage({ data: '{"t":"read","conversationId":5}' })
  await new Promise(r => setTimeout(r, 20))
  assert.deepEqual(got.told, ['one']); assert.deepEqual(got.count, [0, 1, 2, 1])
  it.stop(); assert.equal(it.on, false); assert.equal(got.lost, 0)
})
test('gives the work back to the page if the connection never opens', { timeout: 20_000 }, async () => {
  const { it, got } = rig(all, class { constructor() { setTimeout(() => this.onclose()) } close() {} })
  assert.equal(await it.start(), 'no'); assert.equal(got.lost, 1); assert.equal(it.on, false)
})
test('nobody signed in: nothing to listen for', async () => {
  for (const answer of [p => (p === '/api/me' ? null : []), () => 401]) assert.equal(await rig(answer, null).it.start(), 'out')
})
