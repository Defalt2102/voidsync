/** Radio stations through the server: only listed ones, only sound, and nothing inside its own network. */
import assert from 'node:assert/strict'
import { createServer, get as httpGet } from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import { createApp } from '../server/app.ts'
import { isPublic, publicOnly, tuneIn } from '../server/stations.ts'

const LOFI = 'e44b3091-c21e-435a-aaef-88bbbe2a6ce5', PAGE = 'a72e7bd3-72a5-462f-8bcd-edeeb60fb063'
let open = 0, asked: string[] = []
/** Stands in for the directory and for the stations. */
const world = createServer((req, res) => {
  const url = new URL(req.url!, 'http://x')
  if (url.pathname.startsWith('/json/')) {
    asked.push(url.search)
    const all = [{ stationuuid: LOFI, name: 'Lofi', url_resolved: 'https://radio.example/moved' }, { stationuuid: PAGE, name: 'Page', url_resolved: 'https://radio.example/page' }]
    return void res.setHeader('Content-Type', 'application/json').end(JSON.stringify(all.filter(s => s.stationuuid === url.searchParams.get('uuids') || (url.searchParams.get('name') && s.name === url.searchParams.get('name')))))
  }
  if (url.pathname === '/moved') return void res.writeHead(302, { Location: '/live' }).end()
  if (url.pathname === '/plain') return void res.writeHead(302, { Location: 'http://radio.example/live' }).end()
  if (url.pathname === '/inside') return void res.writeHead(302, { Location: 'https://127.0.0.1/live' }).end()
  if (url.pathname === '/round') return void res.writeHead(302, { Location: '/round' }).end()
  if (url.pathname === '/page') return void res.setHeader('Content-Type', 'text/html').end('<script>')
  open++
  res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'icy-name': 'x' })
  const t = setInterval(() => res.write('sound'), 10)
  res.on('close', () => { clearInterval(t); open-- })
})
let app: ReturnType<typeof createApp>, base = '', port = 0
const get: any = (url: URL, o: any, on: any) => httpGet(`http://localhost:${port}${url.pathname}`, { headers: o.headers }, on)
before(async () => {
  await new Promise<void>(r => world.listen(0, r)); port = (world.address() as AddressInfo).port
  app = createApp({ dbPath: ':memory:', stations: { get, directory: `http://localhost:${port}` } })
  await new Promise<void>(r => app.server.listen(0, r)); base = `http://localhost:${(app.server.address() as AddressInfo).port}/api`
})
after(() => { for (const s of [app.server, world]) { s.close(); s.closeAllConnections() } })
async function person(username: string) {
  let cookie = ''
  const call = async (method: string, path: string, body?: unknown, signal?: AbortSignal) => {
    const res = await fetch(base + path, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'Content-Type': 'application/json', cookie }, signal })
    cookie = res.headers.get('set-cookie')?.split(';')[0] ?? cookie
    return res
  }
  await call('POST', '/auth/register', { username, password: 'correct horse' })
  return call
}

test('which addresses count as the open internet', () => {
  for (const ip of ['8.8.8.8', '185.199.108.1', '2606:4700::1']) assert.ok(isPublic(ip), ip)
  for (const ip of ['127.0.0.1', '10.0.0.5', '172.20.1.1', '192.168.178.1', '169.254.169.254', '100.100.1.1', '0.0.0.0', '224.0.0.1', '255.255.255.255', '::1', '::', 'fe80::1', 'fd00::1', '::ffff:127.0.0.1', '::ffff:8.8.8.8', '64:ff9b::7f00:1', '2002:7f00:1::', '2001:db8::1', 'localhost', '']) assert.ok(!isPublic(ip), ip)
})
test('a name that leads inside is refused, and only public addresses are used', async () => {
  const look = (found: string[], all: boolean) => new Promise<any>(ok => publicOnly(((_h: string, _o: object, cb: any) => cb(null, found.map(address => ({ address, family: 4 })))) as any)('x.example', { all }, (e, a) => ok(e ? 'refused' : a)))
  assert.equal(await look(['192.168.0.1'], true), 'refused')
  assert.deepEqual(await look(['127.0.0.1', '8.8.8.8'], true), [{ address: '8.8.8.8', family: 4 }])
  assert.equal(await look(['10.0.0.1', '8.8.8.8'], false), '8.8.8.8')
  // The real way in, with a name that every computer knows as itself.
  await assert.rejects(tuneIn('https://localhost/live'))
})
test('redirects are followed, but only to where a station could be', async () => {
  const { type, sound } = await tuneIn('https://radio.example/moved', get)
  assert.equal(type, 'audio/mpeg'); sound.destroy()
  for (const bad of ['plain', 'inside', 'round', 'page']) await assert.rejects(tuneIn(`https://radio.example/${bad}`, get), bad)
  for (const bad of ['http://radio.example/live', 'https://127.0.0.1/live', 'https://[::1]/live', 'https://2130706433/live', 'https://a:b@radio.example/live', 'file:///etc/passwd', 'x']) await assert.rejects(tuneIn(bad, get), bad)
})
test('a radio’s station plays through the server, for its people only', async () => {
  const a = await person('tuner'), b = await person('outsider'), room = await (await a('POST', '/rooms', { name: 'R', radio: true })).json(), at = `/rooms/${room.id}`
  const play = async (title: string, url: string, entry?: string) => (await (await a('POST', `${at}/station`, { title, url, cover: null, entry })).json()).id as string
  // The directory's address counts, not the one somebody sent.
  const id = await play('Whatever', 'https://evil.example/x', LOFI), stop = new AbortController(), res = await a('GET', `${at}/stations/${id}/sound`, undefined, stop.signal)
  assert.deepEqual([res.status, res.headers.get('content-type'), res.headers.get('x-content-type-options')], [200, 'audio/mpeg', 'nosniff'])
  assert.match(new TextDecoder().decode((await res.body!.getReader().read()).value), /^(sound)+$/); assert.equal(open, 1)
  stop.abort(); for (let i = 0; i < 100 && open; i++) await new Promise(r => setTimeout(r, 10)); assert.equal(open, 0)
  assert.equal((await b('GET', `${at}/stations/${id}/sound`)).status, 404)
  assert.equal((await a('GET', `${at}/stations/nothere/sound`)).status, 404)
  // Older ones are found by name, and only if the address is the listed one.
  const old = new AbortController(); assert.equal((await a('GET', `${at}/stations/${await play('Lofi', 'https://radio.example/moved')}/sound`, undefined, old.signal)).status, 200); old.abort()
  assert.equal((await a('GET', `${at}/stations/${await play('Lofi', 'https://intranet.example/live')}/sound`)).status, 404)
  assert.equal((await a('GET', `${at}/stations/${await play('Page', 'https://radio.example/page', PAGE)}/sound`)).status, 502)
})
test('the directory can be asked through the server, for stations only', async () => {
  const a = await person('reader'), ask = (path: string, q: string) => a('GET', `/stations/directory?${new URLSearchParams({ path, q })}`)
  asked = []
  assert.equal((await (await ask('stations/search', 'name=Lofi&limit=9999&evil=1')).json())[0].name, 'Lofi')
  assert.equal(asked[0], '?name=Lofi&limit=100')
  for (const bad of ['../servers', 'stations/search/../../x', 'add']) assert.equal((await ask(bad, '')).status, 400)
})
