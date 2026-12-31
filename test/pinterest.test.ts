import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { afterEach, mock, test } from 'node:test'
import { createApp } from '../server/app.ts'
import { pasted } from '../shared/pinterest.ts'
import { createFeeds } from '../sources/index.ts'
import { boardOf, find } from '../sources/pinterest.ts'
import { fit, originals } from '../web/src/lib/fit.ts'

afterEach(() => mock.restoreAll())
const HASH = 'a2/e6/45/a2e645c1e4a8dbce4493997e2cbf2569'
const pin = (id: string, board = 'rooms', more = {}) => ({ id, description: 'Soft &amp; warm &#128204;', board: { name: `The ${board}`, url: `/someone/${board}/` }, images: { '236x': { width: 236, height: 354, url: `https://i.pinimg.com/236x/${HASH}.jpg` }, '564x': { width: 564, height: 846, url: `https://i.pinimg.com/564x/${HASH}.jpg` } }, ...more })
const asked: string[] = [], real = globalThis.fetch
const answer = (fn: (u: string) => unknown) => { asked.length = 0; mock.method(globalThis, 'fetch', async (u: any) => { asked.push(String(u)); const a = fn(String(u)); return a instanceof Response ? a : new Response(JSON.stringify({ data: a })) }) }

test('pinterest: names and every kind of link are understood', () => {
  const place = (s: string) => (pasted(s) as any)?.place
  for (const s of ['someone', ' @someone ', 'https://www.pinterest.com/someone/', 'de.pinterest.com/someone/_saved/', 'https://www.pinterest.co.uk/someone/_created', 'pinterest.de/someone?utm=1']) assert.equal(place(s), 'someone', s)
  assert.equal(place('https://www.pinterest.com/someone/quiet-rooms/?invite_code=x'), 'someone/quiet-rooms')
  assert.equal(place('https://pinterest.com/someone/r%C3%A4ume/klein/'), 'someone/räume/klein')
  assert.equal(place('someone/quiet-rooms'), 'someone/quiet-rooms')
  assert.deepEqual(pasted('Look at this https://pin.it/4CVodSq'), { short: '4CVodSq' })
  assert.deepEqual(pasted('https://www.pinterest.com/pin/some-title--630504016609865598/'), { pin: '630504016609865598' })
  for (const s of ['', 'two words', 'https://example.org/someone', 'https://notpinterest.com/someone/', 'https://www.pinterest.com/ideas/', 'https://www.pinterest.com/search/pins/?q=a', 'https://www.pinterest.com/', 'a,b']) assert.equal(pasted(s), null, s)
})

test('pinterest: boards take turns, and one that’s gone doesn’t take the others along', async () => {
  answer(u => (u.includes('/boards/a_a/x/') ? { pins: [pin('1'), pin('2'), pin('9', 'x', { images: { '564x': { url: 'https://evil.example/a.jpg' } } })] } : u.includes('/users/b_b/') ? { pins: [pin('3'), pin('2')] } : new Response('{}', { status: 404 })))
  const page = await createFeeds()('pinterest?q=a_a/x,b_b,c_c/gone')!.load() as any
  assert.deepEqual(page.items.map((a: any) => a.key), ['pinterest:1', 'pinterest:3', 'pinterest:2'])
  assert.match(page.notice, /c_c\/gone/)
  const [a] = page.items
  assert.deepEqual([a.title, a.full, a.w, a.h, a.explicit, a.url], ['Soft & warm 📌', `https://i.pinimg.com/736x/${HASH}.jpg`, 564, 846, false, 'https://www.pinterest.com/pin/1/'])
  assert.ok(asked.every(u => u.startsWith('https://widgets.pinterest.com/v3/pidgets/')))
})

test('pinterest: looking someone up gives their boards, and a pin its board', async () => {
  answer(u => (u.includes('/users/someone/') ? { user: { full_name: 'Some &amp; One' }, pins: [pin('1'), pin('2', 'r%C3%A4ume'), pin('3')] } : u.includes('/pins/info/') ? [pin('1')] : new Response('{}', { status: 404 })))
  const f = await find('someone')
  assert.deepEqual([f.name, f.pins, f.boards.map(b => b.place)], ['Some & One', 3, ['someone/rooms', 'someone/räume']])
  assert.equal(await boardOf('1'), 'someone/rooms')
  await assert.rejects(find('nobody_here'), /knows nobody called/)
  await assert.rejects(find('someone/secret'), /may be secret/)
})

test('pinterest: sizes of a picture', () => {
  const u = `https://i.pinimg.com/564x/${HASH}.jpg`
  assert.equal(fit(u, 200), `https://i.pinimg.com/236x/${HASH}.jpg`); assert.equal(fit(u, 500), u)
  assert.equal(originals(`https://i.pinimg.com/736x/${HASH}.jpg`)[1], `https://i.pinimg.com/originals/${HASH}.png`)
})

test('pinterest: short links are looked up, but never followed', async () => {
  const { server } = createApp({ dbPath: ':memory:' })
  await new Promise<void>(r => server.listen(0, r))
  try {
    const base = `http://localhost:${(server.address() as AddressInfo).port}/api`, seen: any[] = []
    let to = 'https://www.pinterest.com/someone/rooms/?invite_code=secret&sender=1'
    mock.method(globalThis, 'fetch', async (u: any, init: any) => { if (String(u).startsWith(base)) return real(u, init); seen.push([String(u), init.redirect]); return new Response(null, { status: 302, headers: { location: to } }) })
    const res = await fetch(`${base}/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'pinner', password: 'correct horse' }) }), headers = { cookie: res.headers.get('set-cookie')!.split(';')[0] }
    assert.equal((await fetch(`${base}/pinterest/link/4CVodSq`)).status, 401)
    assert.deepEqual(await (await fetch(`${base}/pinterest/link/4CVodSq`, { headers })).json(), { url: 'https://www.pinterest.com/someone/rooms/' })
    assert.deepEqual(seen, [['https://api.pinterest.com/url_shortener/4CVodSq/redirect/', 'manual']])
    assert.equal((await fetch(`${base}/pinterest/link/a.b%2Fc`, { headers })).status, 400)
    for (to of ['https://evil.example/someone/', 'https://www.pinterest.com']) assert.equal((await fetch(`${base}/pinterest/link/4CVodSq`, { headers })).status, 404)
  } finally { server.close(); server.closeAllConnections() }
})
