import assert from 'node:assert/strict'
import { createHash, createSign, generateKeyPairSync, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { proven, purpose } from '../src/proof.js'
import { newer, updater } from '../src/update.js'

const pair = () => generateKeyPairSync('rsa', { modulusLength: 2048 }), mine = pair(), other = pair()
const keys = [{ ...mine.publicKey.export({ format: 'jwk' }), kid: 'one' }]
const CLAIMS = { iss: 'https://token.actions.githubusercontent.com', repository: 'defalt2102/voidsync', ref: 'refs/heads/desktop', event_name: 'push', workflow_ref: 'defalt2102/voidsync/.github/workflows/desktop.yml@refs/heads/desktop', exp: 1 }
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url')
export function describe(version, exe, { claims = {}, key = mine.privateKey, head = {} } = {}) {
  const sha256 = createHash('sha256').update(exe).digest('hex'), text = `${b64({ alg: 'RS256', kid: 'one', ...head })}.${b64({ ...CLAIMS, aud: purpose(version, sha256), ...claims })}`
  return { version, sha256, size: exe.length, proof: `${text}.${createSign('RSA-SHA256').update(text).sign(key).toString('base64url')}` }
}

test('only takes what GitHub built from the right place', () => {
  const exe = randomBytes(100), p = describe('1.3.0', exe)
  assert.equal(proven(p, keys), true)
  assert.equal(proven({ ...p, version: '1.4.0' }, keys), false)
  assert.equal(proven({ ...p, sha256: 'f'.repeat(64) }, keys), false)
  for (const claims of [{ repository: 'someone/voidsync' }, { ref: 'refs/heads/main' }, { event_name: 'pull_request' }, { iss: 'https://example.com' }, { workflow_ref: 'defalt2102/voidsync/.github/workflows/release.yml@refs/heads/desktop' }]) assert.equal(proven(describe('1.3.0', exe, { claims }), keys), false, JSON.stringify(claims))
  assert.equal(proven(describe('1.3.0', exe, { key: other.privateKey }), keys), false)
  for (const head of [{ alg: 'none' }, { alg: 'HS256' }, { kid: 'two' }]) assert.equal(proven(describe('1.3.0', exe, { head }), keys), false)
  for (const proof of ['', 'a.b.c', p.proof.split('.').slice(0, 2).join('.') + '.']) assert.equal(proven({ ...p, proof }, keys), false)
})
test('the two programs can’t pass for each other', () => {
  const exe = randomBytes(100), p = describe('1.3.0', exe), rift = describe('1.3.0', exe, { claims: { ref: 'refs/heads/shared', workflow_ref: 'defalt2102/voidsync/.github/workflows/shared.yml@refs/heads/shared', aud: purpose('1.3.0', p.sha256, 'rift') } })
  assert.deepEqual([proven(p, keys, 'rift'), proven(rift, keys), proven(rift, keys, 'rift'), proven(rift, keys, 'rift-linux')], [false, false, true, false])
})
test('knows which version is newer', () => {
  assert.deepEqual([['1.10.0', '1.9.9'], ['2.0.0', '1.9.9'], ['1.2.0', '1.2.0'], ['1.1.9', '1.2.0']].map(([a, b]) => newer(a, b)), [true, true, false, false])
})

function rig(over = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'voidsync-')), got = { installed: [], ready: [], loads: 0 }, exe = randomBytes(50_000), box = { tried: null, p: describe('1.3.0', exe), exe }
  const make = () => updater({ version: '1.2.0', dir, keys: () => keys, install: f => got.installed.push(f), ready: v => got.ready.push(v), later: () => 3600_000,
    tried: { get: () => box.tried, set: t => { box.tried = t } }, ask: async path => (path === '/desktop' ? Response.json(box.p) : (got.loads++, box.answer?.() ?? new Response(box.exe))), ...over })
  return { dir, got, box, make }
}
test('loads, waits, and installs after the next start', async () => {
  const { dir, got, box, make } = rig(), one = make(), seen = []
  const [s] = await Promise.all([one.check(n => seen.push(n)), one.check()])
  assert.deepEqual([s, got.ready, got.loads, seen.at(-1)], [{ phase: 'ready', version: '1.3.0' }, ['1.3.0'], 1, 1])
  await one.check(); assert.equal(got.loads, 1); one.stop()

  const two = make()
  assert.equal(await two.left(), true); assert.equal(await two.install(), true)
  assert.deepEqual(got.installed, [join(dir, 'VoidSync-Setup-1.3.0.exe')]); assert.deepEqual(readFileSync(got.installed[0]), box.exe)
  assert.deepEqual(box.tried, { version: '1.3.0', n: 1 }); two.stop()
  // It didn't work out, twice. Then it stops trying.
  const three = make(); assert.equal(await three.left(), true); await three.install(); three.stop()
  const four = make(); assert.equal(await four.left(), false); assert.deepEqual(await four.check(), { phase: 'stuck', version: '1.3.0' }); four.stop()
  assert.deepEqual([got.installed.length, got.loads, readdirSync(dir)], [2, 1, []])
})
test('throws the used installer away as soon as Windows lets go of it', async () => {
  const { dir, make } = rig({ again: 20 }), used = join(dir, 'VoidSync-Setup-1.2.0.exe'), u = make()
  // A folder can't be deleted like a file either.
  mkdirSync(used); writeFileSync(join(dir, 'ready.json'), '{}')
  assert.equal(await u.left(), false); assert.deepEqual(readdirSync(dir), ['VoidSync-Setup-1.2.0.exe'])
  rmdirSync(used); writeFileSync(used, 'x')
  await new Promise(r => setTimeout(r, 200)); assert.deepEqual(readdirSync(dir), []); u.stop()
})
test('keeps nothing that is wrong', async () => {
  const { dir, got, box, make } = rig(), u = make(), quiet = console.error
  console.error = () => {}
  try {
    box.p = { ...describe('1.3.0', box.exe, { key: other.privateKey }) }; assert.equal((await u.check()).phase, 'none'); assert.equal(got.loads, 0)
    box.p = describe('1.3.0', box.exe); box.answer = () => new Response(randomBytes(50_000)); assert.equal((await u.check()).phase, 'none'); assert.equal(got.loads, 1)
    box.answer = () => new Response(randomBytes(90_000)); assert.equal((await u.check()).phase, 'none')
    box.answer = () => new Response('', { status: 503 }); assert.equal((await u.check()).phase, 'none')
    box.p = describe('1.2.0', box.exe); assert.equal((await u.check()).phase, 'none')
    box.p = null; assert.equal((await u.check()).phase, 'none')
    // Changed on the disk after it was loaded.
    box.p = describe('1.3.0', box.exe); box.answer = null; assert.equal((await u.check()).phase, 'ready')
    writeFileSync(join(dir, 'VoidSync-Setup-1.3.0.exe'), 'something else'); assert.equal(await u.install(), false); assert.deepEqual(got.installed, [])
    assert.ok(!existsSync(join(dir, 'VoidSync-Setup-1.3.0.exe')))
  } finally { console.error = quiet; u.stop() }
})
