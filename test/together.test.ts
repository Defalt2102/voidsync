/** Tier lists, art duels, watchlists, birthdays, suggestions, shared notes, and the ways to play the guessing game. */
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { createApp } from '../server/app.ts'
import { merge } from '../shared/merge.ts'

const dir = mkdtempSync(join(tmpdir(), 'voidsync-test-'))
let app: ReturnType<typeof createApp>, base = '', n = 0
before(async () => {
  app = createApp({ dbPath: join(dir, 'voidsync.db'), demo: true, trustProxy: true })
  await new Promise<void>(r => app.server.listen(0, r))
  base = `http://localhost:${(app.server.address() as AddressInfo).port}/api`
})
after(() => { app.server.close(); app.server.closeAllConnections() })

async function signUp(username: string) {
  let cookie = ''
  const ip = `10.4.0.${++n}`
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await fetch(base + path, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'Content-Type': 'application/json', cookie, 'x-forwarded-for': ip } })
    cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie
    const text = await res.text()
    return { status: res.status, body: text ? JSON.parse(text) : null }
  }
  const { body } = await call('POST', '/auth/register', { username, password: 'correct horse' })
  return { call, id: body.id as number }
}
type Who = Awaited<ReturnType<typeof signUp>>
async function befriend(a: Who, b: Who, name: string) { await a.call('POST', '/friends', { username: name }); await b.call('POST', `/friends/${a.id}/accept`) }
const art = (i: number, explicit?: boolean) => ({ key: `danbooru:${i}`, source: 'danbooru', title: `Work ${i}`, artist: 'someone', artistKey: 'someone', tags: [], thumb: `/api/demo/art/${i}-300x300.svg`, full: `/api/demo/art/${i}-900x900.svg`, url: `https://danbooru.donmai.us/posts/${i}`, w: 900, h: 900, createdAt: '', ...(explicit !== undefined && { explicit }) })
const item = (i: number, more = {}) => ({ id: `item-000${i}`, title: `Work ${i}`, src: `/api/demo/art/${i}-300x300.svg`, link: `https://danbooru.donmai.us/posts/${i}`, pos: i, ...more })

test('two changes to one text both stay', () => {
  assert.equal(merge('a\nb\nc', 'a\nb2\nc', 'a\nb\nc\nd'), 'a\nb2\nc\nd')
  assert.equal(merge('hello world', 'hello big world', 'hello world!'), 'hello big world!')
  assert.equal(merge('one\ntwo\nthree', 'one\nthree', 'zero\none\ntwo\nthree'), 'zero\none\nthree')
  assert.equal(merge('', 'mine', 'theirs').length, 10)
  assert.equal(merge('x', 'x', 'y'), 'y'); assert.equal(merge('x', 'y', 'x'), 'y'); assert.equal(merge('x', 'y', 'y'), 'y')
  // Whatever happens, both insertions survive.
  const base = Array.from({ length: 30 }, (_, i) => `line ${i}`).join('\n'), rand = (k: number) => Math.floor(Math.random() * k)
  for (let i = 0; i < 300; i++) {
    const put = (t: string, w: string) => { const at = rand(t.length + 1); return t.slice(0, at) + w + t.slice(at) }, out = merge(base, put(base, '<A>'), put(base, '<B>'))
    assert.ok(out.includes('<A>') || out.includes('<<B>A>') || out.includes('<A<B>>') || /<.*A.*>/s.test(out)); assert.equal(out.length, base.length + 6)
  }
})

test('tier lists are sorted together', async () => {
  const a = await signUp('t_a'), b = await signUp('t_b'), c = await signUp('t_c')
  const t = (await a.call('POST', '/tiers', { name: 'Best' })).body, at = `/tiers/${t.id}`, now = async () => (await b.call('GET', '/tiers')).body[0]
  await b.call('POST', '/tiers/join', { code: t.code })
  assert.deepEqual(t.rows.map((r: any) => r.name), ['S', 'A', 'B', 'C', 'D', 'F'])
  assert.equal((await a.call('POST', `${at}/items`, { items: [item(1), item(2), item(3, { row: 'nope' })] })).body.length, 3)
  assert.equal((await a.call('POST', `${at}/items`, { items: [{ ...item(4), link: item(1).link }] })).body.length, 0, 'the same picture twice')
  assert.equal((await a.call('POST', `${at}/items`, { items: [{ ...item(5), src: 'https://evil.example/x.png' }] })).status, 400)
  assert.equal((await c.call('PATCH', `${at}/items/item-0001`, { row: 's', pos: 1 })).status, 404)
  assert.equal((await b.call('PATCH', `${at}/items/item-0001`, { row: 's', pos: 5 })).status, 204)
  assert.equal((await now()).items.find((i: any) => i.id === 'item-0001').row, 's')
  assert.equal((await now()).items.find((i: any) => i.id === 'item-0003').row, null)
  // A row that goes away leaves its pictures unsorted.
  await a.call('PUT', `${at}/rows`, { rows: [{ id: 'a', name: 'Great', hue: 40 }] })
  assert.equal((await now()).items.find((i: any) => i.id === 'item-0001').row, null); assert.equal((await now()).rows.length, 1)
  await b.call('DELETE', `${at}/items/item-0002`)
  assert.equal((await now()).items.length, 2)
})

test('an art duel holds five, votes stay hidden, and the ranking builds up', async () => {
  const all = [] as Who[]
  for (let i = 0; i < 6; i++) all.push(await signUp(`d_${i}`))
  const [a, b] = all, d = (await a.call('POST', '/duels', { name: 'Arena' })).body, at = `/duels/${d.id}`, now = async (w = a) => (await w.call('GET', '/duels')).body[0]
  for (const w of all.slice(1, 5)) assert.equal((await w.call('POST', '/duels/join', { code: d.code })).status, 200)
  const full = await all[5].call('POST', '/duels/join', { code: d.code })
  assert.equal(full.status, 400); assert.match(full.body.error, /room for 5/)
  for (const w of all.slice(2, 5)) await w.call('DELETE', `${at}/members/${w.id}`)

  assert.deepEqual((await a.call('POST', `${at}/pics`, { arts: [art(1, false), art(2, true), art(3)] })).body, { added: 1, refused: 2, full: false })
  assert.equal((await a.call('POST', `${at}/start`)).status, 400)
  await b.call('POST', `${at}/pics`, { arts: [4, 5, 6, 7, 8].map(i => art(i, false)) })
  await a.call('PUT', `${at}/rules`, { length: 2, pace: 0 })
  await b.call('PUT', `${at}/ready`, { on: true })
  assert.equal((await a.call('POST', `${at}/start`)).status, 204)
  let s = await now()
  assert.equal(s.phase, 'vote'); assert.deepEqual([...s.playing].sort(), [a.id, b.id].sort()); assert.equal(s.pair.length, 2)
  const [x, y] = s.pair
  // Nobody is connected here, so the round waits for nobody but needs a vote.
  await a.call('PUT', `${at}/vote`, { pick: 'danbooru:999', n: s.n })
  assert.equal((await now()).phase, 'vote')
  await a.call('PUT', `${at}/vote`, { pick: x, n: s.n })
  s = await now()
  assert.equal(s.phase, 'shown'); assert.equal(s.votes[a.id], x)
  const px = s.pics.find((p: any) => p.id === x), py = s.pics.find((p: any) => p.id === y)
  assert.equal(px.score, 1020); assert.equal(py.score, 980); assert.equal(px.wins, 1)
  await new Promise(r => setTimeout(r, 2700))
  s = await now()
  assert.equal(s.phase, 'vote'); assert.equal(s.n, 2); assert.notDeepEqual([...s.pair].sort(), [x, y].sort())
  assert.equal((await a.call('PUT', `${at}/rules`, { length: 5 })).status, 409)
  await a.call('PUT', `${at}/vote`, { pick: s.pair[0], n: 2 })
  await new Promise(r => setTimeout(r, 2700))
  assert.equal((await now()).phase, 'done')
  await a.call('POST', `${at}/lobby`); assert.equal((await now()).phase, 'lobby')
  assert.equal((await b.call('POST', `${at}/reset`)).status, 403)
  await a.call('POST', `${at}/reset`); assert.ok((await now()).pics.every((p: any) => p.score === 1000 && !p.seen))
})

test('friends see how far you are, unless you keep it to yourself', async () => {
  const a = await signUp('w_a'), b = await signUp('w_b'), c = await signUp('w_c'), show = (episode: number, state = 'watching') => ({ title: 'Comet Courier', cover: '', total: 12, state, episode })
  await befriend(a, b, 'w_b')
  await a.call('PUT', '/watchlist/7', show(3)); await b.call('PUT', '/watchlist/7', show(20)); await b.call('PUT', '/watchlist/8', show(1)); await c.call('PUT', '/watchlist/7', show(5))
  const mine = (await a.call('GET', '/watchlist')).body
  assert.equal(mine.items[0].episode, 3)
  assert.deepEqual(mine.friends, [{ user: b.id, show: 7, episode: 12, state: 'watching' }])
  await b.call('PATCH', '/me', { progress: false })
  assert.deepEqual((await a.call('GET', '/watchlist')).body.friends, [])
  await a.call('DELETE', '/watchlist/7'); assert.deepEqual((await a.call('GET', '/watchlist')).body.items, [])
})

test('birthdays are for friends and groups', async () => {
  const a = await signUp('b_a'), b = await signUp('b_b'), c = await signUp('b_c')
  assert.equal((await a.call('PATCH', '/me', { birthday: '02-30' })).status, 400)
  assert.equal((await a.call('PATCH', '/me', { birthday: '02-29' })).body.birthday, '02-29')
  await b.call('PATCH', '/me', { birthday: '04-21' })
  await befriend(a, b, 'b_b'); await c.call('POST', '/friends', { username: 'b_b' })
  assert.deepEqual((await a.call('GET', '/birthdays')).body.map((x: any) => x.day).sort(), ['02-29', '04-21'])
  assert.deepEqual((await c.call('GET', '/birthdays')).body, [], 'asking to be friends is not enough')
  assert.equal((await c.call('GET', `/users/${b.id}/card`)).body.birthday, null)
  await b.call('PATCH', '/me', { birthday: null })
  assert.equal((await a.call('GET', '/birthdays')).body.length, 1)
})

test('suggestions end up in a file that admins can read', async () => {
  const a = await signUp('s_a'), b = await signUp('s_b'), boss = await signUp('s_boss')
  app.db.prepare('UPDATE users SET admin = 1 WHERE id = ?').run(boss.id)
  assert.equal((await a.call('POST', '/suggestions', { kind: 'idea', text: ' ' })).status, 400)
  const s = (await a.call('POST', '/suggestions', { kind: 'idea', about: 'Note', text: 'Colours,\nplease' })).body
  await b.call('POST', '/suggestions', { kind: 'bug', text: 'It broke' })
  assert.deepEqual(readFileSync(join(dir, 'suggestions.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l).text), ['Colours,\nplease', 'It broke'])
  assert.equal((await a.call('GET', '/suggestions')).body.length, 1)
  assert.equal((await a.call('GET', '/admin/suggestions')).status, 403)
  assert.equal((await b.call('DELETE', `/suggestions/${s.id}`)).status, 403)
  assert.equal((await boss.call('GET', '/admin/suggestions')).body.length, 2)
  await boss.call('PUT', `/admin/suggestions/${s.id}`, { state: 'done' })
  assert.equal((await a.call('GET', '/suggestions')).body[0].state, 'done')
  await a.call('DELETE', `/suggestions/${s.id}`)
  assert.equal(readFileSync(join(dir, 'suggestions.jsonl'), 'utf8').trim().split('\n').length, 1)
})

test('two people write in the same shared note', async () => {
  const a = await signUp('n_a'), b = await signUp('n_b'), c = await signUp('n_c'), desk = (await a.call('POST', '/desks', { name: 'Ours' })).body
  await b.call('POST', '/desks/join', { code: desk.code })
  await a.call('PATCH', `/desks/${desk.id}/blocks`, { add: [{ id: 'n', type: 'note', x: 0, y: 0, w: 300, h: 300, z: 1, config: { text: 'one\ntwo' } }], change: [], remove: [] })
  const at = `/desks/${desk.id}/notes/n`
  assert.deepEqual((await a.call('PUT', at, { base: 'one\ntwo', text: 'one!\ntwo' })).body, { text: 'one!\ntwo', rev: 1 })
  assert.deepEqual((await b.call('PUT', at, { base: 'one\ntwo', text: 'one\ntwo\nthree' })).body, { text: 'one!\ntwo\nthree', rev: 2 })
  assert.equal((await b.call('GET', `/desks/${desk.id}/blocks`)).body[0].config.text, 'one!\ntwo\nthree')
  assert.equal((await c.call('PUT', at, { base: '', text: 'x' })).status, 404)
})

test('the guessing game in turns and in teams', async () => {
  const a = await signUp('gt_a'), b = await signUp('gt_b'), c = await signUp('gt_c'), d = await signUp('gt_d')
  const g = (await a.call('POST', '/games', { name: 'Who' })).body, at = `/games/${g.id}`, now = async () => (await b.call('GET', '/games')).body[0], who = { [a.id]: a, [b.id]: b, [c.id]: c, [d.id]: d }
  for (const x of [b, c]) await x.call('POST', '/games/join', { code: g.code })
  const secret = { id: 5, name: 'Edward Elric', first: 'Edward', native: '', others: [], image: '/api/demo/art/5-400x600.svg', url: 'https://anilist.co/character/5', series: 'FMA', kind: 'Anime', gender: 'Male', fans: 10 }
  await a.call('PUT', `${at}/rules`, { turns: true })
  await a.call('PUT', `${at}/character`, secret)
  assert.equal((await a.call('PUT', `${at}/rules`, { turns: false })).status, 409)
  let s = await now()
  const first = who[s.turn], second = first === b ? c : b
  assert.ok(first === b || first === c)
  assert.equal((await second.call('POST', `${at}/guesses`, { text: 'Is it a hero?' })).status, 409)
  await first.call('POST', `${at}/guesses`, { text: 'Is it a hero?' })
  assert.equal((await now()).turn, second.id)
  await a.call('POST', `${at}/skip`); assert.equal((await now()).turn, first.id)
  await first.call('POST', `${at}/guesses`, { text: 'Edward Elric' })
  s = await now(); assert.equal(s.winner, first.id); assert.equal(s.turn, null)

  await a.call('PUT', `${at}/rules`, { teams: true })
  s = await now(); assert.equal(s.teams.flat().length, 3)
  await d.call('POST', '/games/join', { code: g.code })
  s = await now(); assert.deepEqual(s.teams.map((t: number[]) => t.length), [2, 2])
  for (const [x, to] of [[a, 0], [b, 0], [c, 1], [d, 1]] as const) await x.call('PUT', `${at}/team`, { to })
  await a.call('PUT', `${at}/character`, { ...secret, id: 6 })
  s = await now()
  const team = s.side === 0 ? b : c, other = s.side === 0 ? c : b
  assert.equal((await other.call('POST', `${at}/guesses`, { text: 'A girl?' })).status, 409)
  await team.call('POST', `${at}/guesses`, { text: 'Is it a villain?' })
  assert.equal((await now()).side, s.side ? 0 : 1)
  await other.call('POST', `${at}/guesses`, { text: 'Edward Elric' })
  s = await now(); assert.deepEqual(s.points, other === b ? [1, 0] : [0, 1])
  await d.call('DELETE', `${at}/members/${d.id}`)
  assert.equal((await now()).teams.flat().includes(d.id), false)
})
