/** The watchlist's order by what's out, and taking in the release tracker of older versions. */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openDb } from '../server/db.ts'
import { oneList } from '../server/onelist.ts'
import { behind, day, goesOn, left, sections } from '../web/src/lib/airing.ts'
import type { Show } from '../web/src/lib/releases.ts'

const T = 1_800_000_000_000, H = 3600_000
const show = (id: number, more: Partial<Show>): Show => ({ id, title: `S${id}`, cover: '', total: 12, state: 'airing', starts: '', next: null, last: null, watch: [], ...more })
const item = (id: number, episode: number, at = id, state: 'watching' | 'planned' = 'watching') => ({ id, title: `S${id}`, cover: '', total: 12, state, episode, at })
test('watchlist: out now, coming up and the rest', () => {
  const shows = Object.fromEntries([
    show(1, { last: { episode: 4, at: T - 9 * H }, next: { episode: 5, at: T + 50 * H } }), show(2, { last: { episode: 4, at: T - H }, next: { episode: 5, at: T + 60 * H } }),
    show(3, { last: { episode: 2, at: T }, next: { episode: 3, at: T + 20 * H } }), show(4, { state: 'soon' }), show(5, { state: 'finished', last: { episode: 12, at: null } }), show(6, { state: 'finished', last: { episode: 12, at: T - H } }),
  ].map(s => [s.id, s]))
  const names = (x: ReturnType<typeof sections>) => x.map(s => [s.name, s.list.map(i => i.id)])
  assert.deepEqual(names(sections('watching', [item(1, 3), item(2, 0), item(3, 2), item(4, 0), item(5, 3), item(6, 11), item(7, 1)], shows)), [['Out now', [6, 2, 1]], ['Coming up', [3, 4]], ['Keep watching', [7, 5]]])
  assert.deepEqual(names(sections('planned', [item(1, 0), item(4, 0), item(5, 0)], shows)), [['Coming up', [4]], ['Ready to watch', [5, 1]]])
  assert.deepEqual([names(sections('watching', [item(1, 3), item(2, 0)], {})), names(sections('finished', [item(1, 3)], shows)), sections('watching', [], shows)], [[['', [2, 1]]], [['', [1]]], []])
  assert.deepEqual([behind({ episode: 3 }, shows[1]), behind({ episode: 9 }, shows[1]), behind({ episode: 0 })], [1, 0, 0])
  const noon = new Date(2026, 5, 10, 12).getTime(); assert.deepEqual([noon, noon + 24 * H, noon + 48 * H, noon + 480 * H].map(t => day(t, noon)), ['Today, 12:00', 'Tomorrow, 12:00', 'Friday, 12:00', 'Jun 30, 12:00'])
})
test('watchlist: how long until the next episode', () => {
  const min = 60_000
  assert.deepEqual([52 * H, 48 * H, 36 * H, 5 * H + 20 * min, H, 12 * min, 1].map(t => left(T + t, T)), ['2 d 4 h', '2 d', '1 d 12 h', '5 h 20 min', '1 h', '12 min', '1 min'])
  const next = { episode: 5, at: T + 52 * H }
  assert.match(goesOn(show(1, { next, last: { episode: 4, at: T - H } }), T)!, /^Episode 5 in 2 d 4 h, /)
  assert.equal(goesOn(show(1, { next }), next.at + min), 'Episode 5 is airing now')
  assert.deepEqual([show(1, {}), show(1, { state: 'paused' }), show(1, { state: 'soon', starts: 'April 2027' }), show(1, { state: 'finished' })].map(s => goesOn(s, T)), ['No date for the next episode yet', 'On a break', 'Starts April 2027', null])
})
test('the release tracker of older versions becomes the watchlist, and nothing gets lost', () => {
  const db = openDb(':memory:'), block = (id: string, type: string, config: object, more: object = {}) => ({ id, type, x: 10, y: 20, w: 264, h: 240, z: 1, config, ...more })
  for (const n of ['a', 'b']) db.prepare("INSERT INTO users (username, display_name, hue, pass, created) VALUES (?, ?, 1, 'x', 1)").run(n, n)
  db.prepare("INSERT INTO desks (name, code, owner_id, created) VALUES ('D', 'AAAA-BBBB', 1, 1)").run()
  const s = (id: number, cover = '') => ({ id, title: `S${id}`, cover }), mine = (u: number, b: any) => db.prepare('INSERT INTO blocks VALUES (?, ?, ?)').run(u, b.id, JSON.stringify(b)), all = (t: string, w: string, id: number) => (db.prepare(`SELECT data FROM ${t} WHERE ${w} = ? ORDER BY id`).all(id) as any[]).map(r => JSON.parse(r.data))
  for (const [id, state, ep] of [[1, 'watching', 9], [2, 'planned', 0], [3, 'finished', 12]] as const) db.prepare('INSERT INTO watched VALUES (1, ?, ?, ?, 12, ?, ?, 5)').run(id, `S${id}`, '', state, ep)
  mine(1, block('t1', 'releases', { shows: [s(1), s(2), s(3), s(4, 'https://s4.anilist.co/x.jpg'), { id: 'bad' }], seen: { 1: 4, 4: 7 }, remind: true, 'arrow:x': { to: 'n' } }, { title: 'Mine', group: 'g' })); mine(1, block('w1', 'watchlist', { tab: 'planned' })); mine(1, block('n', 'note', {}))
  mine(1, block('t2', 'releases', { shows: [s(5, 'https://evil.example/x')] }, { board: 'two' })); mine(1, block('w3', 'watchlist', {}, { board: 'three' })); mine(2, block('w9', 'watchlist', {}))
  db.prepare('INSERT INTO desk_blocks VALUES (1, ?, ?, 1)').run('d1', JSON.stringify(block('d1', 'releases', { shows: [s(6)], seen: { 6: 3 } })))
  db.prepare("INSERT INTO templates (user_id, name, code, data, created) VALUES (1, 'T', 'CCCC-DDDD', ?, 1)").run(JSON.stringify([block('r', 'releases', { shows: [s(1)] }), block('n', 'note', { text: '"releases"' })]))
  oneList(db)
  assert.deepEqual(all('blocks', 'user_id', 1).map(b => [b.id, b.type, b.config]), [['n', 'note', {}], ['t1', 'watchlist', { remind: true, 'arrow:x': { to: 'n' } }], ['t2', 'watchlist', {}], ['w3', 'watchlist', {}]])
  const t1 = all('blocks', 'user_id', 1)[1]; assert.deepEqual([t1.title, t1.group, t1.x, t1.w, t1.h], ['Mine', 'g', 10, 288, 264])
  assert.deepEqual((db.prepare('SELECT id, state, episode, cover FROM watched WHERE user_id = 1 ORDER BY id').all() as any[]).map(w => [w.id, w.state, w.episode, w.cover]), [[1, 'watching', 9, ''], [2, 'watching', 0, ''], [3, 'finished', 12, ''], [4, 'watching', 7, 'https://s4.anilist.co/x.jpg'], [5, 'watching', 0, '']])
  assert.deepEqual([all('desk_blocks', 'desk_id', 1)[0].type, all('desk_blocks', 'desk_id', 1)[0].config], ['watchlist', { shows: [s(6)], seen: { 6: 3 } }]); assert.equal(all('blocks', 'user_id', 2).length, 1)
  assert.deepEqual(all('templates', 'user_id', 1)[0].map((b: any) => b.type), ['watchlist', 'note'])
  const was = JSON.stringify([all('blocks', 'user_id', 1), db.prepare('SELECT * FROM watched').all()]); db.prepare("UPDATE watched SET state = 'planned' WHERE id = 2").run(); oneList(db); db.prepare("UPDATE watched SET state = 'watching' WHERE id = 2").run(); assert.equal(JSON.stringify([all('blocks', 'user_id', 1), db.prepare('SELECT * FROM watched').all()]), was)
})
