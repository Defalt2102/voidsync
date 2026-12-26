import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import { createApp } from '../server/app.ts'

const { server, db } = createApp({ dbPath: ':memory:', demo: true, trustProxy: true })
let base = '', n = 0
before(async () => { await new Promise<void>(r => server.listen(0, r)); base = `http://localhost:${(server.address() as AddressInfo).port}/api` })
after(() => { server.close(); server.closeAllConnections() })
async function signUp(username: string) {
  let cookie = ''
  const call = async (method: string, path: string, body?: unknown, raw = false) => {
    const res = await fetch(base + path, { method, headers: { ...(raw ? {} : { 'Content-Type': 'application/json' }), cookie, 'x-forwarded-for': `10.1.0.${n}` }, body: raw ? body as any : body === undefined ? undefined : JSON.stringify(body) })
    cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie
    const t = await res.text()
    return { status: res.status, body: t ? JSON.parse(t) : null }
  }
  n++
  const r = await call('POST', '/auth/register', { username, password: 'correct horse' })
  return { call, id: r.body.id as number }
}
const guest = (token: string, path = '', headers = {}) => fetch(`${base}/guest/${token}${path}`, { headers })
const at = { x: 0, y: 0, w: 300, h: 300, z: 1 }

test('a guest sees one board, and only what is meant for guests', async () => {
  const a = await signUp('host'), list = (await a.call('POST', '/lists', { name: 'Trip' })).body, others = await signUp('other'), theirs = (await others.call('POST', '/lists', { name: 'SECRET-list' })).body
  await a.call('POST', `/lists/${list.id}/items`, { id: 'item-0001', text: 'Tickets', pos: 1 })
  await a.call('PUT', '/boards/two', { name: 'Two' })
  await a.call('PUT', '/finance/x', { kind: 'spent', name: 'SECRET-money', amount: 5, day: '2026-12-01', group: 'food' })
  const g = (await a.call('POST', '/gallerys', { block: 'gal' })).body.id
  const add = (id: string, more = {}) => a.call('POST', `/gallerys/${g}/pics`, { id, src: 'https://i.pximg.net/a.png', w: 10, h: 10, title: id, pos: 1, ...more })
  for (const [id, data] of [['pic-open-1', {}], ['pic-SECRET', { explicit: true }]] as const) { await add(id, data); db.prepare('INSERT OR REPLACE INTO gallery_pics (gallery_id, id, data, pos) VALUES (?, ?, ?, 1)').run(g, id, JSON.stringify({ src: `/api/files/${(id === 'pic-SECRET' ? 'b' : 'a').repeat(32)}`, w: 1, h: 1, title: id, ...data })) }
  const up = await a.call('PATCH', '/board', { remove: [], upsert: [
    { ...at, id: 'n', type: 'note', title: 'Plan', config: { text: '# Hello', rev: 4, remind: 'SECRET-own' } }, { ...at, id: 'l', type: 'checklist', config: { list: list.id } }, { ...at, id: 'l2', type: 'checklist', config: { list: theirs.id } },
    { ...at, id: 'c', type: 'chat', title: 'SECRET-title', config: { open: 'SECRET-chat' } }, { ...at, id: 'f', type: 'finance', config: { tab: 'SECRET-tab' } }, { ...at, id: 'gal', type: 'gallery', config: { id: g } },
    { ...at, id: 'v', type: 'room', config: { solo: true, film: 'javascript:SECRET()' } }, { ...at, id: 'v2', type: 'room', config: { solo: true, film: 'https://youtu.be/abc' } }, { ...at, id: 'v3', type: 'room', config: { film: 'https://youtu.be/SECRET', room: 1 } }, { ...at, id: 'b2', type: 'note', board: 'two', config: { text: 'SECRET-board' } }] })
  assert.ok(up.status < 300, JSON.stringify(up.body))
  assert.equal((await a.call('GET', '/guests?board=main')).body, null)
  const { token } = (await a.call('POST', '/guests', { board: 'main' })).body, res = await guest(token), text = await res.text(), v = JSON.parse(text), of = (id: string) => v.blocks.find((b: any) => b.id === id)
  assert.equal(res.status, 200); assert.ok(!text.includes('SECRET'), text.match(/.{30}SECRET.{20}/)?.[0]); assert.ok(!text.includes('config') && !text.includes('"code"'))
  assert.equal(of('n').shows.text, '# Hello'); assert.deepEqual(of('l').shows, { name: 'Trip', items: [{ text: 'Tickets', done: false }] }); assert.equal(of('l2').shows, null); assert.equal(of('c').shows, null); assert.equal(of('f').shows, null); assert.equal(of('gal').shows.pics.length, 1); assert.equal(of('b2'), undefined); assert.deepEqual([of('v').shows, of('v2').shows, of('v3').shows], [{ url: '' }, { url: 'https://youtu.be/abc' }, null])
  // Only files that are on the board, whether they exist or not.
  assert.match((await (await guest(token, `/files/${'b'.repeat(32)}`)).json()).error, /nothing at this address/); assert.match((await (await guest(token, `/files/${'a'.repeat(32)}`)).json()).error, /isn’t available/)
  assert.equal((await guest(token, '', { 'if-none-match': res.headers.get('etag')! })).status, 304)
  assert.equal((await a.call('GET', '/guests?board=main')).body.watching, 1)
  // The link opens nothing else.
  for (const path of ['/board', '/me/avatars', '/guests?board=main']) assert.equal((await fetch(base + path, { headers: { authorization: token } })).status, 401)
  assert.equal((await fetch(`${base}/guest/${token}`, { method: 'POST' })).status >= 400, true)

  const next = (await a.call('POST', '/guests', { board: 'main' })).body.token
  assert.equal((await guest(token)).status, 404); assert.equal((await guest(next)).status, 200)
  db.prepare('UPDATE guest_links SET until = ? WHERE token = ?').run(Date.now() - 1, next); assert.equal((await guest(next)).status, 404)
  const last = (await a.call('POST', '/guests', { board: 'main' })).body.token
  await a.call('DELETE', '/guests?board=main'); assert.equal((await guest(last)).status, 404); assert.equal((await guest('x')).status, 404)
  assert.equal((await others.call('POST', '/guests', { board: 'two' })).status, 404)
})
test('on a shared board, only its owner lets guests in, and it ends when they leave', async () => {
  const a = await signUp('owner'), b = await signUp('member'), d = (await a.call('POST', '/desks', { name: 'Ours' })).body, board = `desk:${d.id}`, stranger = await signUp('stranger')
  await b.call('POST', '/desks/join', { code: d.code })
  assert.equal((await b.call('POST', '/guests', { board })).status, 403); assert.equal((await stranger.call('POST', '/guests', { board })).status, 404); assert.equal((await stranger.call('GET', `/guests?board=${board}`)).status, 404)
  const { token } = (await a.call('POST', '/guests', { board })).body
  assert.equal((await b.call('GET', `/guests?board=${board}`)).body.by, a.id); assert.equal((await (await guest(token)).json()).name, 'Ours')
  await a.call('DELETE', `/desks/${d.id}/members/${a.id}`); assert.equal((await guest(token)).status, 404)
})
