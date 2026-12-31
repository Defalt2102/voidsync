import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import express from 'express'
import { WebSocket } from 'ws'
import { createApp } from '../server/app.ts'
import { openDb } from '../server/db.ts'
import { monitor } from '../server/monitor.ts'

test('tells VoidMonitor how things are, and nobody else', async () => {
  let asked = 0
  const other = createServer((_req, res) => { asked++; res.setHeader('content-type', 'application/json').end(JSON.stringify({ success: true, data: { users: 15, apps: 11, commands: 19, event_listeners: 21, executions_last_month: 900, online: 2 } })) })
  await new Promise<void>(r => other.listen(0, r))
  const { server, db } = createApp({ dbPath: join(mkdtempSync(join(tmpdir(), 'voidsync-')), 'voidsync.db'), voidlink: `http://localhost:${(other.address() as AddressInfo).port}` })
  await new Promise<void>(r => server.listen(0, r))
  const base = `http://localhost:${(server.address() as AddressInfo).port}`
  let cookie = ''
  const call = async (method: string, path: string, body?: unknown) => { const r = await fetch(`${base}/api${path}`, { method, headers: { 'Content-Type': 'application/json', cookie }, body: body === undefined ? undefined : JSON.stringify(body) }); const c = r.headers.getSetCookie()[0]; if (c) cookie = c.split(';')[0]; const t = await r.text(); return { status: r.status, body: t ? JSON.parse(t) : null } }
  // As Claude asks: from elsewhere, without a cookie.
  const ask = async (path: string, method: string, params?: unknown, id: number | undefined = 1) => { const r = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Origin: 'https://claude.ai' }, body: JSON.stringify({ jsonrpc: '2.0', id, method, params }) }); const t = await r.text(); return { status: r.status, body: t ? JSON.parse(t) : null } }
  const status = async (path: string) => JSON.parse((await ask(path, 'tools/call', { name: 'status', arguments: {} })).body.result.content[0].text)
  try {
    await call('POST', '/auth/register', { username: 'boss', password: 'correct horse' })
    assert.equal((await call('PUT', '/admin/monitor', { on: true })).status, 403)
    db.prepare('UPDATE users SET admin = 1').run()
    assert.equal((await call('GET', '/admin')).body.monitor, null)
    assert.equal(asked, 0)
    assert.equal((await ask(`/api/monitor/${'a'.repeat(43)}/mcp`, 'ping')).status, 404)

    assert.equal((await call('PUT', '/admin/monitor', { on: true })).status, 204)
    const path = (await call('GET', '/admin')).body.monitor as string
    assert.match(path, /^\/api\/monitor\/[\w-]{43}\/mcp$/)
    assert.equal((await ask(`/api/monitor/${'a'.repeat(43)}/mcp`, 'ping')).status, 404)
    assert.equal((await fetch(base + path)).status, 405)
    assert.equal((await ask(path, 'initialize', { protocolVersion: '2025-06-18' })).body.result.protocolVersion, '2025-06-18')
    assert.equal((await ask(path, 'initialize', { protocolVersion: '1999-01-01' })).body.result.protocolVersion, '2025-06-18')
    const said = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) })
    assert.equal(said.status, 202)
    assert.deepEqual((await ask(path, 'tools/list')).body.result.tools.map((t: any) => t.name), ['status'])
    assert.equal((await ask(path, 'tools/call', { name: 'else' })).body.error.code, -32602)
    assert.equal((await ask(path, 'else')).body.error.code, -32601)

    let s = await status(path)
    assert.deepEqual([s.voidsync.accounts, s.voidsync.online, s.voidsync.maintenance], [1, [], null])
    assert.deepEqual([s.voidlink.up, s.voidlink.online, s.voidlink.totals.users], [true, 2, 15])
    assert.equal(asked, 1)
    const ws = new WebSocket(`${base.replace('http', 'ws')}/ws`, { headers: { cookie } })
    await new Promise((r, no) => { ws.on('open', r); ws.on('error', no) })
    s = await status(path)
    assert.deepEqual([s.voidsync.online.length, s.voidsync.online[0].username, s.voidsync.online[0].pages], [1, 'boss', 1])
    assert.ok(Math.abs(Date.now() - s.voidsync.online[0].since) < 5000)
    // What a page says about itself, for as long as it's here and afterwards.
    const me = async () => (await status(path)).voidsync.users[0]
    assert.deepEqual((await me()).pages, [{ known: false, version: null, companion: null, program: null, looking: false }])
    const tell = async (about: unknown) => { ws.send(JSON.stringify({ t: 'about', about })); await new Promise(r => setTimeout(r, 60)) }
    await tell({ version: '1.95.0', companion: null, program: { name: 'rift', version: '0.6.0' } })
    await tell({ version: '1.95.0', companion: '1.12.0', program: { name: 'desktop', version: '1.6.0' } })
    const said2 = { known: true, version: '1.95.0', companion: '1.12.0', program: { name: 'desktop', version: '1.6.0' } }
    assert.deepEqual((await me()).pages, [{ ...said2, looking: false }])
    await tell({ version: '<b>', companion: 5 }); await tell(null)
    assert.deepEqual((await me()).pages, [{ ...said2, looking: false }])
    // When they last had it in front. Being here isn't enough.
    assert.deepEqual([(await me()).active, (await me()).looking], [null, false])
    const front = async (on: boolean) => { ws.send(JSON.stringify({ t: 'here', on })); await new Promise(r => setTimeout(r, 60)) }
    await front(true); assert.equal((await me()).looking, true)
    await front(false); const { active } = await me()
    assert.ok(Math.abs(Date.now() - active) < 5000)
    await new Promise(r => setTimeout(r, 60)); assert.equal((await me()).active, active)
    ws.close(); await new Promise(r => setTimeout(r, 100))
    const gone = await me()
    assert.deepEqual([gone.username, gone.online, gone.since, gone.active, gone.pages], ['boss', false, null, active, [said2]])
    assert.ok(Math.abs(Date.now() - gone.seen) < 5000)

    // Still answers while VoidSync is closed, and says so.
    await call('PUT', '/admin/maintenance', { on: true, message: 'Back soon' })
    assert.equal((await status(path)).voidsync.maintenance, 'Back soon')

    // A new address ends the old one, and off is off.
    await call('PUT', '/admin/monitor', { on: true })
    const next = (await call('GET', '/admin')).body.monitor as string
    assert.notEqual(next, path)
    assert.equal((await ask(path, 'ping')).status, 404)
    assert.equal((await ask(next, 'ping')).status, 200)
    await call('PUT', '/admin/monitor', { on: false })
    assert.equal((await ask(next, 'ping')).status, 404)
    assert.equal((db.prepare('SELECT count(*) n FROM last_pages').get() as any).n, 0)
  } finally { server.close(); server.closeAllConnections(); other.close() }
})

test('keeps what it knows when the server restarts', async () => {
  const db = openDb(join(mkdtempSync(join(tmpdir(), 'voidsync-')), 'voidsync.db')), now = Date.now(), hour = 3_600_000
  const known = [{ known: true, version: '1.94.0', companion: '1.12.0', program: null }]
  db.prepare("INSERT INTO settings VALUES ('monitor', ?)").run('k'.repeat(43))
  for (const [id, name] of [[1, 'back'], [2, 'later']] as const) db.prepare('INSERT INTO users (id, username, display_name, hue, pass, created) VALUES (?, ?, ?, 0, ?, ?)').run(id, name, name, '', now)
  db.prepare('INSERT INTO last_pages (user_id, seen, pages, came, active) VALUES (1, ?1, ?2, ?3, ?4), (2, ?3, ?2, ?3, ?4)').run(now - 60_000, JSON.stringify(known), now - hour, now - hour / 2)
  db.prepare('INSERT INTO monitor_past VALUES (?, 2, 1, 80), (?, 9, 9, 9)').run(now - 60_000, now - 25 * hour)
  const mute = { build: 'old', about: null, looking: false }
  const m = monitor(db, { here: () => [1, 2], online: () => true, attending: () => false, visit: () => ({ since: now, pages: 1, looking: false }), pagesOf: () => [mute] } as any, { release: () => null, programs: () => ({ desktop: null, rift: null }), closed: () => null, changed: () => {}, voidlink: 'http://localhost:1' })
  const app = express().use(express.json(), m.door), s = app.listen(0)
  await new Promise(r => s.once('listening', r))
  try {
    const r = await fetch(`http://localhost:${(s.address() as AddressInfo).port}${m.path()!.slice(4)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'status' } }) })
    const v = JSON.parse((await r.json() as any).result.content[0].text), [back, later] = v.voidsync.users
    assert.deepEqual([back.since, back.active, back.kept, back.pages], [now - hour, now - hour / 2, true, known])
    // Away for an hour is a new visit.
    assert.equal(later.since, now)
    assert.deepEqual(v.history, [[now - 60_000, 2, 1, 80]])
  } finally { m.stop(); s.close() }
})

test('says when Voidlink is down', async () => {
  const db = openDb(join(mkdtempSync(join(tmpdir(), 'voidsync-')), 'voidsync.db'))
  db.prepare("INSERT INTO settings VALUES ('monitor', ?)").run('k'.repeat(43))
  const m = monitor(db, { here: () => [] } as any, { release: () => null, programs: () => ({ desktop: null, rift: null }), closed: () => null, changed: () => {}, voidlink: 'http://localhost:1' })
  const app = express().use(express.json(), m.door), s = app.listen(0)
  await new Promise(r => s.once('listening', r))
  try {
    const r = await fetch(`http://localhost:${(s.address() as AddressInfo).port}${m.path()!.slice(4)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'status' } }) })
    const v = JSON.parse((await r.json() as any).result.content[0].text).voidlink
    assert.deepEqual([v.up, v.ms, v.online, v.totals, v.error], [false, null, null, null, 'Can’t be reached'])
  } finally { m.stop(); s.close() }
})
