import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import { WebSocket } from 'ws'
import { createApp } from '../server/app.ts'
import { doing, TOPICS, WIRES, wiresFor } from '../shared/wires.ts'
import type { Block, BlockType } from '../shared/types.ts'

let app: ReturnType<typeof createApp>, base = '', n = 0
before(async () => {
  app = createApp({ dbPath: ':memory:', demo: true, trustProxy: true, listened: 60 })
  await new Promise<void>(r => app.server.listen(0, r))
  base = `http://localhost:${(app.server.address() as AddressInfo).port}/api`
})
after(() => { app.server.close(); app.server.closeAllConnections() })

const wait = (ms: number) => new Promise(r => setTimeout(r, ms))
async function signUp(username: string, admin = false) {
  let cookie = ''
  const ip = `10.3.0.${++n}`, headers = () => ({ cookie, 'x-forwarded-for': ip })
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await fetch(base + path, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'Content-Type': 'application/json', ...headers() } })
    cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie
    const text = await res.text()
    return { status: res.status, body: text ? JSON.parse(text) : null }
  }
  const { body } = await call('POST', '/auth/register', { username, password: 'correct horse' })
  if (admin) app.db.prepare('UPDATE users SET admin = 1 WHERE id = ?').run(body.id)
  return { call, id: body.id as number, headers }
}
type Person = Awaited<ReturnType<typeof signUp>>
const block = (id: string, type: BlockType, config: Record<string, unknown> = {}): Block => ({ id, type, x: 0, y: 0, w: 300, h: 300, z: 1, config })
const arrow = (to: string, more: object = {}) => ({ 'arrow:one': { to, shape: 'curve', line: 'solid', ends: 'end', tip: 'arrow', width: 'medium', ...more } })
const place = async (p: Person, ...blocks: Block[]) => assert.equal((await p.call('PATCH', '/board', { upsert: blocks, remove: [] })).status, 204)
const own = async (p: Person, id: string) => (await p.call('GET', '/board')).body.find((b: Block) => b.id === id) as Block
async function friends(a: Person, b: Person, name: string) { await a.call('POST', '/friends', { username: name }); await b.call('POST', `/friends/${a.id}/accept`); return (await a.call('POST', '/conversations', { type: 'dm', userId: b.id })).body.id as number }
async function sharing(a: Person, ...others: Person[]) { const d = (await a.call('POST', '/desks', { name: 'Ours' })).body; for (const o of others) await o.call('POST', '/desks/join', { code: d.code }); return d.id as number }
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
async function picture(p: Person, chat: number, more: object = {}) {
  const { id } = await (await fetch(`${base}/conversations/${chat}/files?w=4&h=3`, { method: 'POST', body: PNG, headers: { ...p.headers(), 'Content-Type': 'application/octet-stream' } })).json() as any
  return (await p.call('POST', `/conversations/${chat}/messages`, { attachment: { file: id, ...more } })).body
}

test('the list of what arrows do is in order', () => {
  assert.equal(new Set(WIRES.map(w => w.id)).size, WIRES.length)
  for (const w of WIRES) { assert.match(w.id, /^[a-z]{2,20}$/); assert.ok(w.topic in TOPICS && w.from.length && w.to.length && w.name && w.text); assert.equal(!!w.chat, [...w.from, ...w.to].includes('chat')) }
  assert.deepEqual(wiresFor('danbooru', 'pixiv').map(w => w.id), ['tags']); assert.deepEqual(wiresFor('danbooru', 'danbooru'), [])
  assert.deepEqual(wiresFor('chat', 'gallery', true), []); assert.equal(wiresFor('deskchat', 'gallery', true)[0].id, 'collect')
  const a = block('a', 'radio'), b = block('b', 'note')
  assert.equal(doing(a, { to: 'b' }, b), undefined); assert.equal(doing(a, { to: 'b', does: 'songs' }, b)?.id, 'songs'); assert.equal(doing(a, { to: 'b', does: 'collect' }, b), undefined)
  assert.equal(doing(a, { to: 'b', does: 'songs' }, { ...b, board: 'other' }), undefined)
  assert.equal(doing(block('s', 'saved'), {}, block('t', 'bot'))?.id, 'post')
})

test('pictures of a chat are collected in the gallery of whoever drew the arrow', async () => {
  const [a, b, c] = [await signUp('coll_a'), await signUp('coll_b'), await signUp('coll_c')], chat = await friends(a, b, 'coll_b'), other = await friends(a, c, 'coll_c')
  await place(a, block('chat', 'chat', arrow('gal', { does: 'collect', chat })), block('gal', 'gallery'), block('chat2', 'chat', arrow('gal2', { chat })), block('gal2', 'gallery'))
  // Someone who isn't in the chat gets nothing by naming it.
  await place(c, block('chat', 'chat', arrow('gal', { does: 'collect', chat })), block('gal', 'gallery'))
  const m = await picture(b, chat, { explicit: true }); await picture(a, chat); await picture(c, other); await b.call('POST', `/conversations/${chat}/messages`, { body: 'only words' })
  const all = (await a.call('GET', '/gallerys')).body, [g] = all
  assert.equal(all.length, 1); assert.equal(g.block, 'gal'); assert.deepEqual(g.pics.map((p: any) => [p.by, !!p.explicit, p.w]), [[b.id, true, 4], [a.id, false, 4]])
  assert.deepEqual((await c.call('GET', '/gallerys')).body, []); assert.deepEqual((await b.call('GET', '/gallerys')).body, [])
  // A copy, so it stays when the message goes.
  assert.notEqual(g.pics[0].src, m.attachment.src); await b.call('DELETE', `/conversations/${chat}/messages/${m.id}`)
  assert.equal((await fetch(base.replace('/api', '') + g.pics[0].src, { headers: a.headers() })).status, 200)
})

test('on a shared board, only its own chat is collected, once', async () => {
  const [a, b] = [await signUp('dcol_a'), await signUp('dcol_b')], dm = await friends(a, b, 'dcol_b'), desk = await sharing(a, b), at = `/desks/${desk}/blocks`
  await a.call('PATCH', at, { add: [block('t', 'deskchat', arrow('g', { does: 'collect' })), block('g', 'gallery'), block('x', 'chat', arrow('g', { does: 'collect', chat: dm }))], change: [], remove: [] })
  const chat = (await a.call('GET', '/social')).body.deskChats[0].id
  await picture(b, dm); await picture(b, chat)
  for (const p of [a, b]) { const g = (await p.call('GET', '/gallerys')).body; assert.equal(g.length, 1); assert.equal(g[0].desk, desk); assert.equal(g[0].pics.length, 1); assert.equal(g[0].pics[0].by, b.id) }
})

test('songs are written into a note, skipped ones and stations are not', async () => {
  const [a, b] = [await signUp('song_a'), await signUp('song_b')], r = (await a.call('POST', '/rooms', { name: 'Mix', radio: true })).body, at = `/rooms/${r.id}`
  await place(a, block('r', 'radio', { room: r.id, ...arrow('n', { does: 'songs' }) }), block('n', 'note', { text: '# Heard' }))
  // Not in that radio.
  await place(b, block('r', 'radio', { room: r.id, ...arrow('n', { does: 'songs' }) }), block('n', 'note', { text: '' }))
  const add = async (title: string, url: string) => (await a.call('POST', `${at}/videos`, { url, later: false, title })).body.id
  await add('Skipped', 'https://www.youtube.com/watch?v=aaaaaaaaaaa'); await add('Blue [Live]', 'https://www.youtube.com/watch?v=bbbbbbbbbbb'); await wait(150)
  await a.call('POST', `${at}/station`, { url: 'https://radio.example.org/live', title: 'Night FM', cover: null }); await wait(150)
  await add('Red', 'https://www.youtube.com/watch?v=ccccccccccc'); await wait(150)
  assert.equal((await own(a, 'n')).config.text, '# Heard\n- [Blue (Live)](https://www.youtube.com/watch?v=bbbbbbbbbbb)\n- [Red](https://www.youtube.com/watch?v=ccccccccccc)')
  assert.equal((await own(b, 'n')).config.text, '')
  // On a shared board, the radio is the board's own, and what others write stays.
  const desk = await sharing(a, b); await b.call('PATCH', `/desks/${desk}/blocks`, { add: [block('dr', 'radio', arrow('dn', { does: 'songs' })), block('dn', 'note', { text: 'Ours' })], change: [], remove: [] })
  const room = (await b.call('GET', '/rooms')).body.find((x: any) => x.desk === desk); assert.ok(room)
  await b.call('POST', `/rooms/${room.id}/videos`, { url: 'https://www.youtube.com/watch?v=ddddddddddd', later: false, title: 'Green' }); await wait(150)
  const note = (await a.call('GET', `/desks/${desk}/blocks`)).body.find((x: Block) => x.id === 'dn')
  assert.equal(note.config.text, 'Ours\n- [Green](https://www.youtube.com/watch?v=ddddddddddd)'); assert.equal(note.config.rev, 1)
  assert.equal((await a.call('PUT', `/desks/${desk}/notes/dn`, { base: 'Ours', text: 'Ours, all of us' })).body.text, 'Ours, all of us\n- [Green](https://www.youtube.com/watch?v=ddddddddddd)')
})

test('planned suggestions become entries, only for those they concern', async () => {
  const [boss, a, b] = [await signUp('idea_boss', true), await signUp('idea_a'), await signUp('idea_b')]
  const set = async (p: Person) => { const l = (await p.call('POST', '/lists', { name: 'To do' })).body.id; await place(p, block('s', 'suggest', arrow('l', { does: 'todo' })), block('l', 'checklist', { list: l })); return async () => (await p.call('GET', '/lists')).body.find((x: any) => x.id === l).items.map((i: any) => i.text) }
  const [ofBoss, ofA, ofB] = [await set(boss), await set(a), await set(b)]
  // On a shared board, where not everyone may read what others suggest.
  const desk = await sharing(boss, b), shared = (await boss.call('POST', '/lists', { name: 'Shared' })).body.id
  await boss.call('PATCH', `/desks/${desk}/blocks`, { add: [block('ds', 'suggest', arrow('dl', { does: 'todo' })), block('dl', 'checklist', { list: shared })], change: [], remove: [] })
  const s = (await a.call('POST', '/suggestions', { kind: 'idea', about: 'Radio', text: 'A sleep\ntimer' })).body, mark = (state: string) => boss.call('PUT', `/admin/suggestions/${s.id}`, { state })
  await mark('declined'); assert.deepEqual(await ofBoss(), [])
  await mark('planned'); await mark('done'); await mark('planned')
  assert.deepEqual(await ofBoss(), ['Radio: A sleep timer']); assert.deepEqual(await ofA(), ['Radio: A sleep timer']); assert.deepEqual(await ofB(), [])
  assert.deepEqual((await boss.call('GET', '/lists')).body.find((x: any) => x.id === shared).items, [])
})

test('going live is said in the chat, not twice in a row', async () => {
  const [boss, b] = [await signUp('live_boss', true), await signUp('live_b')], chat = await friends(boss, b, 'live_b'), desk = await sharing(boss, b)
  await place(boss, block('st', 'stream', arrow('ch', { does: 'live', chat })), block('ch', 'chat'))
  await boss.call('PATCH', `/desks/${desk}/blocks`, { add: [block('ds', 'stream', arrow('dc', { does: 'live' })), block('dc', 'deskchat')], change: [], remove: [] })
  const ws = new WebSocket(base.replace('http', 'ws').replace('/api', '/ws'), { headers: boss.headers() }); await new Promise(r => ws.once('open', r))
  const go = async (peer: string, on = true) => { ws.send(JSON.stringify({ t: 'stream', peer, live: on ? { to: { kind: 'board', desk }, height: 720, fps: 30, sound: false, mic: false, title: 'Drawing' } : null })); await wait(80) }
  await go('peer-0001'); await go('peer-0001', false); await go('peer-0002')
  const said = async (id: number) => (await b.call('GET', `/conversations/${id}/messages`)).body.map((m: any) => [m.userId, m.body])
  assert.deepEqual(await said(chat), [[boss.id, 'I’m live on “Ours”: Drawing']])
  assert.deepEqual(await said((await b.call('GET', '/social')).body.deskChats[0].id), [[boss.id, 'I’m live: Drawing']])
  ws.close()
})
