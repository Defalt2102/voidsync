import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdtempSync, readdirSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createApp } from '../server/app.ts'

const KEY = `github_pat_${'a'.repeat(60)}`, wait = (ms: number) => new Promise(r => setTimeout(r, ms))
/** What GitHub says about releases, and the files in them. */
function github() {
  const files = new Map<number, Buffer>(), releases: any[] = [], seen: string[] = []
  let id = 0, status = 200
  const put = (version: string, exe: Buffer | null, more = {}, of = 'desktop') => {
    const asset = (name: string, b: Buffer) => { files.set(++id, b); return { id, name, state: 'uploaded' } }
    const card = { version, sha256: createHash('sha256').update(exe ?? '').digest('hex'), size: exe?.length ?? 1, proof: 'a.b.c', ...more }
    releases.unshift({ tag_name: `${of}-v${version}`, draft: false, assets: [asset('update.json', Buffer.from(JSON.stringify(card))), ...(exe ? [asset(`VoidSync-${of === 'rift' ? 'Rift-' : ''}Setup-${version}.exe`, exe)] : [])] })
  }
  /** Adds the one for Linux to the newest release. */
  const linux = (b: Buffer) => { const card = { version: releases[0].tag_name.split('-v')[1], sha256: createHash('sha256').update(b).digest('hex'), size: b.length, proof: 'a.b.c' }; for (const [name, f] of [['update-linux.json', Buffer.from(JSON.stringify(card))], ['VoidSync-Rift.AppImage', b]] as const) { files.set(++id, f); releases[0].assets.push({ id, name, state: 'uploaded' }) } }
  const server = createServer((req, res) => {
    seen.push(req.url!)
    if (req.headers.authorization !== `Bearer ${KEY}`) return void res.writeHead(401).end()
    if (status !== 200) return void res.writeHead(status).end()
    const a = req.url!.match(/\/repos\/defalt2102\/voidsync\/releases\/assets\/(\d+)$/)
    if (a) return void res.end(files.get(+a[1]))
    const etag = `"${releases.length}"`
    if (req.headers['if-none-match'] === etag) return void res.writeHead(304).end()
    res.writeHead(200, { etag, 'content-type': 'application/json' }).end(JSON.stringify(releases))
  })
  return { server, put, linux, releases, seen, answer: (n: number) => { status = n } }
}

test('hands out the Windows program', async () => {
  const gh = github(), dir = mkdtempSync(join(tmpdir(), 'voidsync-'))
  await new Promise<void>(r => gh.server.listen(0, r))
  gh.releases.push({ tag_name: 'v9.0.0', draft: false, assets: [] }, { tag_name: 'desktop-v1.1.1', draft: false, assets: [{ id: 999, name: 'VoidSync-Setup-1.1.1.exe', state: 'uploaded' }] })
  const one = randomBytes(300_000), two = randomBytes(200_000)
  gh.put('1.2.0', one)
  const open = () => createApp({ dbPath: join(dir, 'voidsync.db'), githubApi: `http://localhost:${(gh.server.address() as AddressInfo).port}` })
  let { server, db, program } = open()
  await new Promise<void>(r => server.listen(0, r))
  let base = `http://localhost:${(server.address() as AddressInfo).port}`, cookie = ''
  const call = async (method: string, path: string, body?: unknown) => { const r = await fetch(`${base}/api${path}`, { method, headers: { 'Content-Type': 'application/json', cookie }, body: body === undefined ? undefined : JSON.stringify(body) }); const c = r.headers.getSetCookie()[0]; if (c) cookie = c.split(';')[0]; const b = Buffer.from(await r.arrayBuffer()); let json: any = null; try { json = JSON.parse(b.toString()) } catch { /* a file */ } return { status: r.status, body: json, raw: b } }
  const until = async (f: () => Promise<unknown>) => { for (let i = 0; i < 60; i++) { if (await f()) return; await wait(25) } throw new Error('Waited in vain') }
  try {
    assert.equal((await call('GET', '/desktop')).status, 401)
    await call('POST', '/auth/register', { username: 'boss', password: 'correct horse' })
    assert.equal((await call('GET', '/desktop')).body, null)
    assert.equal((await call('PUT', '/admin/desktop', { key: KEY })).status, 403)
    db.prepare('UPDATE users SET admin = 1').run()
    assert.equal((await call('PUT', '/admin/desktop', { key: `github_pat_${'b'.repeat(60)}` })).status, 400)
    assert.equal((await call('PUT', '/admin/desktop', { key: KEY })).status, 204)
    await until(async () => (await call('GET', '/desktop')).body?.version === '1.2.0')
    assert.deepEqual((await call('GET', '/desktop/setup')).raw, one)
    assert.ok(!(await call('GET', '/admin')).raw.includes(KEY))

    // Told live, and only once. The one before is gone.
    const ws = new WebSocket(`${base.replace('http', 'ws')}/ws`, { headers: { cookie, origin: base } } as any), heard: any[] = []
    ws.onmessage = m => { const e = JSON.parse(String(m.data)); if (e.t === 'desktop') heard.push(e.version) }
    await new Promise(r => { ws.onopen = r }); await wait(50)
    gh.put('1.10.0', two); await program.check(); await program.check(); await wait(50)
    assert.deepEqual(heard, ['1.10.0'])
    assert.deepEqual((await call('GET', '/desktop/setup')).raw, two)
    assert.deepEqual(readdirSync(join(dir, 'desktop')).sort(), ['VoidSync-Setup-1.10.0.exe', 'program.json'])

    // What's wrong or not all there yet isn't handed out, and admins read why.
    const says = async () => (await call('GET', '/admin')).body.desktop
    gh.put('1.11.0', two, { sha256: '0'.repeat(64) }); await program.check()
    assert.deepEqual(await says(), { on: true, version: '1.10.0', trouble: 'The installer arrived damaged.' })
    gh.releases.shift(); gh.put('1.11.0', two, { version: '1.12.0' }); await program.check(); assert.match((await says()).trouble, /doesn’t match/)
    gh.releases.shift(); gh.put('1.11.0', null); await program.check(); assert.deepEqual(await says(), { on: true, version: '1.10.0', trouble: null })
    gh.releases.shift(); gh.put('1.3.0', one); await program.check(); assert.equal((await says()).version, '1.10.0')
    gh.put('1.0.1', one); gh.answer(401); await program.check(); assert.match((await says()).trouble, /run out/); gh.answer(200)
    assert.equal(heard.length, 1)

    // The one with Discord in it is another program with versions of its own.
    assert.equal((await call('GET', '/rift')).body, null); assert.equal((await call('GET', '/rift/setup')).status, 404)
    gh.releases.shift(); gh.put('0.3.0', one, {}, 'rift'); await program.check()
    assert.equal((await call('GET', '/rift')).body.version, '0.3.0'); assert.deepEqual((await call('GET', '/rift/setup')).raw, one)
    assert.equal((await call('GET', '/desktop')).body.version, '1.10.0'); assert.deepEqual((await call('GET', '/desktop/setup')).raw, two)
    assert.deepEqual(readdirSync(join(dir, 'rift')).sort(), ['VoidSync-Rift-Setup-0.3.0.exe', 'program.json']); assert.equal((await says()).version, '1.10.0')
    // The same release may have one for Linux too.
    assert.equal((await call('GET', '/rift-linux')).body, null)
    gh.put('0.4.0', one, {}, 'rift'); gh.linux(two); await program.check()
    assert.equal((await call('GET', '/rift-linux')).body.version, '0.4.0'); assert.deepEqual((await call('GET', '/rift-linux/setup')).raw, two); assert.deepEqual((await call('GET', '/rift/setup')).raw, one)
    assert.deepEqual(readdirSync(join(dir, 'rift-linux')).sort(), ['VoidSync-Rift-0.4.0.AppImage', 'program.json'])
    ws.close()

    // It's still there after the server was started again.
    server.closeAllConnections(); await new Promise(r => server.close(r)); ({ server, db, program } = open()); await new Promise<void>(r => server.listen(0, r)); base = `http://localhost:${(server.address() as AddressInfo).port}`
    assert.equal((await call('GET', '/desktop')).body.version, '1.10.0')
    await call('PUT', '/admin/desktop', { key: null })
    assert.equal((await call('GET', '/desktop')).body, null); assert.equal((await call('GET', '/desktop/setup')).status, 404)
    assert.ok(existsSync(join(dir, 'desktop')))
  } finally { server.closeAllConnections(); server.close(); gh.server.closeAllConnections(); gh.server.close() }
})
