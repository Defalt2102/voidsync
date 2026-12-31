/** Blocks from before 1.85: turned into today's when the server starts, and when a page from before still sends them. */
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import type { AddressInfo } from 'node:net'
import { createApp } from '../server/app.ts'
import { openDb } from '../server/db.ts'
import { today } from '../shared/today.ts'

const at = { x: 24, y: 48, w: 264, h: 240, z: 3 }
const old = [
  { ...at, id: 'v', type: 'video', title: 'Films', group: 'g', config: { url: 'https://youtu.be/a', queue: ['https://youtu.be/b'], 'arrow:n': { to: 'n' } } },
  { ...at, id: 'c', type: 'calendar', config: { remind: { x: 1 }, ahead: '30', everyone: true, org: 'Hololive' } }, { ...at, id: 'c2', type: 'calendar', config: {} },
  { ...at, id: 's', type: 'season', config: { sort: 'score', kind: 'TV' } }, { ...at, id: 'g1', type: 'gcal', config: { cals: [{ id: 'q' }] } }, { ...at, id: 'g2', type: 'applecal', config: { cals: [] } }, { ...at, id: 'g3', type: 'outlookcal', config: { cals: [] } },
  ...['deskchat', 'github', 'duel', 'clock', 'patchnotes', 'news'].map(type => ({ ...at, id: type, type, config: {} })), { ...at, id: 'n', type: 'note', config: { text: 'Hi' } },
]
const wanted = [['c', 'streams'], ['c2', 'streams'], ['g1', 'cal'], ['g2', 'cal'], ['g3', 'cal'], ['n', 'note'], ['s', 'watchlist'], ['v', 'room']]
const kinds = (list: any[]) => list.map(b => [b.id, b.type]).sort((a, b) => (a[0] < b[0] ? -1 : 1))

test('old blocks become today’s, with what was in them', () => {
  const now = (id: string) => today(old.find(b => b.id === id)!) as any
  assert.deepEqual(now('v'), { ...at, id: 'v', type: 'room', title: 'Films', group: 'g', w: 288, h: 264, config: { url: 'https://youtu.be/a', queue: ['https://youtu.be/b'], 'arrow:n': { to: 'n' }, solo: true } })
  assert.deepEqual(now('c').config, { remind: { x: 1 }, ahead: '30', org: 'Hololive', mode: 'all', links: [], first: 'planned' }); assert.equal(now('c2').config.mode, 'following')
  assert.deepEqual(now('s').config, { sort: 'score', kind: 'TV', first: 'season' }); assert.deepEqual(now('g1').config, { cals: [{ id: 'q' }] })
  assert.equal(now('duel'), null); assert.equal(today(old.at(-1)), old.at(-1))
  for (const odd of [null, 4, 'x', {}, { type: 7 }]) assert.equal(today(odd), odd)
})

test('on boards, shared boards and in templates, once the server starts', async () => {
  const file = join(mkdtempSync(join(tmpdir(), 'today-')), 'v.db'), db = openDb(file)
  db.exec(`INSERT INTO users (id, username, display_name, hue, pass, created) VALUES (1, 'ann', 'ann', 1, 'x', 0); INSERT INTO desks (id, name, code, owner_id, created) VALUES (1, 'Ours', 'AAAA', 1, 0);
    INSERT INTO conversations (id, type, created, desk_id) VALUES (5, 'desk', 0, 1); INSERT INTO members (conversation_id, user_id, last_read) VALUES (5, 1, 0); INSERT INTO messages (conversation_id, user_id, body, created) VALUES (5, 1, 'gone', 0);
    INSERT INTO conversations (id, type, name, created) VALUES (6, 'group', 'Us', 0); INSERT INTO members (conversation_id, user_id, last_read) VALUES (6, 1, 0); INSERT INTO messages (conversation_id, user_id, body, created) VALUES (6, 1, 'kept', 0); INSERT INTO desks (id, name, code, owner_id, created, chat_id) VALUES (2, 'Us', 'BBBB', 1, 0, 6);
    INSERT INTO files (id, user_id, conversation_id, type, size, w, h, used, created) VALUES ('old', 1, 5, 'image/png', 1, 1, 1, 1, 0), ('new', 1, 6, 'image/png', 1, 1, 1, 1, 0);
    INSERT INTO notices (user_id, key, kind, what, text, go, created) VALUES (1, 'chat:5', 'ping', '', '', 'chat:5', 0), (1, 'chat:6', 'ping', '', '', 'chat:6', 0);
    CREATE TABLE duels (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT); CREATE TABLE duel_members (duel_id INTEGER REFERENCES duels(id) ON DELETE CASCADE); CREATE TABLE duel_pics (duel_id INTEGER REFERENCES duels(id) ON DELETE CASCADE);
    INSERT INTO duels VALUES (1, 'x'); INSERT INTO duel_members VALUES (1); INSERT INTO duel_pics VALUES (1)`)
  for (const b of old) { db.prepare('INSERT INTO blocks VALUES (1, ?, ?)').run(b.id, JSON.stringify(b)); db.prepare('INSERT INTO desk_blocks (desk_id, id, data) VALUES (1, ?, ?)').run(b.id, JSON.stringify(b)) }
  const put = db.prepare('INSERT INTO templates (user_id, name, code, data, created) VALUES (1, ?, ?, ?, 0)'); put.run('All', 'AAAA', JSON.stringify(old)); put.run('Clocks', 'BBBB', JSON.stringify([old.find(b => b.type === 'clock')]))
  db.close()
  for (let i = 0; i < 2; i++) {
    const again = openDb(file), read = (sql: string) => (again.prepare(sql).all() as any[]).map(r => JSON.parse(r.data))
    assert.deepEqual(kinds(read('SELECT data FROM blocks')), wanted); assert.deepEqual(kinds(read('SELECT data FROM desk_blocks')), wanted)
    const templates = read('SELECT data FROM templates'); assert.equal(templates.length, 1); assert.deepEqual(kinds(templates[0]), wanted)
    // Shared-Chats and duels are deleted for good. Group chats, also those with a board, stay as they are.
    const all = (sql: string) => (again.prepare(sql).all() as any[]).map(r => r.v)
    assert.deepEqual([all('SELECT body v FROM messages'), all('SELECT conversation_id v FROM members'), all('SELECT id v FROM files'), all('SELECT go v FROM notices'), all('SELECT id v FROM desks ORDER BY id')], [['kept'], [6], ['new'], ['chat:6'], [1, 2]])
    assert.deepEqual(all("SELECT name v FROM sqlite_master WHERE name LIKE 'duel%'"), [])
    again.close()
  }
})

test('pages from before can still save their boards', async () => {
  const app = createApp({ dbPath: ':memory:' }), base = await new Promise<string>(r => app.server.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${(app.server.address() as AddressInfo).port}/api`)))
  try {
    let cookie = ''
    const call = async (method: string, path: string, body?: unknown) => { const res = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', cookie }, body: body === undefined ? undefined : JSON.stringify(body) }); cookie ||= res.headers.getSetCookie().map(c => c.split(';')[0]).join('; '); const t = await res.text(); return { status: res.status, body: t ? JSON.parse(t) : null } }
    await call('POST', '/auth/register', { username: 'ann', password: 'correct horse' })
    assert.ok((await call('PATCH', '/board', { upsert: old, remove: [] })).status < 300); assert.deepEqual(kinds((await call('GET', '/board')).body), wanted)
    const desk = (await call('POST', '/desks', { name: 'Ours' })).body.id
    assert.ok((await call('PATCH', `/desks/${desk}/blocks`, { add: old, change: [], remove: [] })).status < 300); assert.deepEqual(kinds((await call('GET', `/desks/${desk}/blocks`)).body), wanted)
    assert.equal((await call('PATCH', '/board', { upsert: [{ ...at, id: 'x', type: 'nothing', config: {} }], remove: [] })).status, 400)
  } finally { app.server.close(); app.server.closeAllConnections() }
})
