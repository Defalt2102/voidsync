import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { get, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { brotliCompressSync, brotliDecompressSync, gunzipSync, gzipSync } from 'node:zlib'
import express from 'express'
import { openDb } from '../server/db.ts'
import { answers, assets } from '../server/packed.ts'

test('files and long answers travel compressed, and arrive whole', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'packed-')), code = `console.log(${JSON.stringify('void '.repeat(400))})`, list = Array.from({ length: 300 }, (_, i) => ({ id: i, name: `Émile ${i}` }))
  writeFileSync(join(dir, 'a.js'), code); writeFileSync(join(dir, 'a.js.br'), brotliCompressSync(code)); writeFileSync(join(dir, 'a.js.gz'), gzipSync(code)); writeFileSync(join(dir, 'b.js'), 'tiny')
  const app = express(); app.use('/assets', ...assets(dir)); app.use(answers); app.get('/long', (_q, r) => { r.json(list) }); app.get('/short', (_q, r) => { r.json({ ok: true }) }); app.get('/gone', (_q, r) => { r.status(400).json(list) })
  const server = app.listen(0), port = await new Promise<number>(r => server.once('listening', () => r((server.address() as AddressInfo).port)))
  t.after(() => { server.close(); server.closeAllConnections(); rmSync(dir, { recursive: true }) })
  const ask = (path: string, way = '', more = {}) => new Promise<{ r: IncomingMessage; data: Buffer }>((done, no) => get({ port, path, headers: { ...(way && { 'Accept-Encoding': way }), ...more } }, r => { const all: Buffer[] = []; r.on('data', d => all.push(d)).on('end', () => done({ r, data: Buffer.concat(all) })) }).on('error', no))

  // What browsers send: gzip comes first in it, and Brotli is still the one to take.
  const br = await ask('/assets/a.js', 'gzip, deflate, br, zstd')
  assert.equal(br.r.headers['content-encoding'], 'br'); assert.equal(brotliDecompressSync(br.data).toString(), code)
  assert.match(br.r.headers['content-type']!, /^text\/javascript/); assert.match(br.r.headers.vary!, /Accept-Encoding/); assert.match(br.r.headers['cache-control']!, /immutable/)
  const gz = await ask('/assets/a.js', 'gzip')
  assert.equal(gz.r.headers['content-encoding'], 'gzip'); assert.equal(gunzipSync(gz.data).toString(), code)
  for (const [path, way, more] of [['/assets/a.js', ''], ['/assets/a.js', 'br', { Range: 'bytes=0-9' }], ['/assets/b.js', 'br, gzip']] as [string, string, object?][]) {
    const { r, data } = await ask(path, way, more)
    assert.equal(r.headers['content-encoding'], undefined); assert.equal(data.toString(), more ? code.slice(0, 10) : path.includes('b.js') ? 'tiny' : code)
  }
  assert.equal((await ask('/assets/none.js', 'br')).r.statusCode, 404)

  const long = await ask('/long', 'gzip, br')
  assert.equal(long.r.headers['content-encoding'], 'gzip'); assert.deepEqual(JSON.parse(gunzipSync(long.data).toString()), list)
  assert.deepEqual(JSON.parse((await ask('/long')).data.toString()), list)
  assert.equal((await ask('/short', 'gzip')).r.headers['content-encoding'], undefined)
  assert.equal((await ask('/gone', 'gzip')).r.statusCode, 400)
})

test('the database keeps its statements, and finds things without reading whole tables', () => {
  const db = openDb(':memory:')
  assert.equal(db.prepare('SELECT 1 AS a'), db.prepare('SELECT 1 AS a'))
  for (const [q, index] of [['SELECT * FROM sessions WHERE user_id = 1', 'sessions_user'], ['SELECT * FROM files WHERE conversation_id = 1', 'files_conversation'], ['SELECT * FROM saves WHERE folder = 1', 'saves_folder']]) {
    assert.match(JSON.stringify(db.prepare(`EXPLAIN QUERY PLAN ${q}`).all()), new RegExp(index), q)
  }
})
