import assert from 'node:assert/strict'
import { createVerify, generateKeyPairSync } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { createApp } from '../server/app.ts'

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs1', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } })
const dir = mkdtempSync(join(tmpdir(), 'issues-')), calls: { path: string; method: string; body: any; auth: string }[] = []
let github: Server, app: ReturnType<typeof createApp>, base = '', installed = false, down = false, n = 0, count = 0
before(async () => {
  github = createServer(async (req, res) => {
    let raw = ''; for await (const c of req) raw += c
    const path = req.url!, auth = req.headers.authorization ?? '', body = raw ? JSON.parse(raw) : null, say = (s: number, b: unknown) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(b)) }
    calls.push({ path, method: req.method!, body, auth })
    if (path.startsWith('/app-manifests/')) return say(path.includes('good-code-123') ? 201 : 404, { id: 77, slug: 'vs-x', pem: privateKey, webhook_secret: 'w' })
    if (path.endsWith('/installation') || path.includes('access_tokens')) {
      const [h, p, s] = auth.replace('Bearer ', '').split('.'), v = createVerify('RSA-SHA256').update(`${h}.${p}`)
      if (!v.verify(publicKey, s, 'base64url') || JSON.parse(Buffer.from(p, 'base64url').toString()).iss !== '77') return say(401, {})
      return path.endsWith('/installation') ? installed ? say(200, { id: 5 }) : say(404, {}) : say(201, { token: 'ghs_pass', expires_at: new Date(Date.now() + 3600_000) })
    }
    if (down) return say(502, {})
    if (auth !== 'Bearer ghs_pass') return say(401, {})
    return req.method === 'POST' ? say(201, { number: ++count }) : say(200, {})
  })
  await new Promise<void>(r => github.listen(0, r))
  app = createApp({ dbPath: join(dir, 'v.db'), demo: true, trustProxy: true, githubApi: `http://localhost:${(github.address() as AddressInfo).port}` })
  await new Promise<void>(r => app.server.listen(0, r)); base = `http://localhost:${(app.server.address() as AddressInfo).port}/api`
})
after(() => { for (const s of [app.server, github]) { s.close(); s.closeAllConnections() } rmSync(dir, { recursive: true, force: true }) })
async function signUp(username: string) {
  let cookie = ''
  const call = async (method: string, path: string, body?: unknown) => { const r = await fetch(base + path, { method, redirect: 'manual', headers: { 'Content-Type': 'application/json', cookie, 'x-forwarded-for': `10.2.0.${n}` }, body: body === undefined ? undefined : JSON.stringify(body) }); cookie = r.headers.get('set-cookie')?.split(';')[0] ?? cookie; const t = await r.text(); return { status: r.status, to: r.headers.get('location'), body: t.startsWith('{') || t.startsWith('[') ? JSON.parse(t) : null } }
  n++; const r = await call('POST', '/auth/register', { username, password: 'correct horse' })
  return { call, id: r.body.id as number }
}
const until = async (f: () => boolean) => { for (let i = 0; i < 100 && !f(); i++) await new Promise(r => setTimeout(r, 20)); assert.ok(f()) }

test('suggestions become issues, written by the owner’s app', async () => {
  const a = await signUp('writer'), boss = await signUp('boss'), other = await signUp('boss2')
  app.db.prepare('UPDATE users SET admin = 1 WHERE id IN (?, ?)').run(boss.id, other.id)
  const old = (await a.call('POST', '/suggestions', { kind: 'idea', text: 'From before' })).body; assert.equal(old.wanted, undefined)
  assert.equal((await a.call('POST', '/admin/issues')).status, 403)
  const form = (await boss.call('POST', '/admin/issues')).body, m = JSON.parse(form.manifest), state = new URL(form.to).searchParams.get('state')
  assert.ok(form.to.startsWith('https://github.com/settings/apps/new?')); assert.deepEqual(m.default_permissions, { issues: 'write' }); assert.equal(m.public, false); assert.ok(m.name.length <= 34)
  // Only whoever began, once, and with a code GitHub knows.
  assert.equal((await boss.call('GET', '/admin/issues/made?code=good-code-123&state=wrong')).to, '/?issues=failed')
  assert.equal((await other.call('GET', `/admin/issues/made?code=good-code-123&state=${state}`)).to, '/?issues=failed'); assert.equal((await boss.call('GET', `/admin/issues/made?code=good-code-123&state=${state}`)).to, '/?issues=failed')
  const again = new URL((await boss.call('POST', '/admin/issues')).body.to).searchParams.get('state')
  assert.equal((await boss.call('GET', `/admin/issues/made?code=good-code-123&state=${again}`)).to, 'https://github.com/apps/vs-x/installations/new')
  assert.equal((await boss.call('GET', '/admin/issues/installed')).to, '/?issues=failed'); assert.match((await boss.call('GET', '/admin')).body.issues.trouble, /install the app/)

  installed = true; assert.equal((await boss.call('GET', '/admin/issues/installed')).to, '/?issues=ready'); assert.equal(count, 0)
  const view = JSON.stringify((await boss.call('GET', '/admin')).body); assert.ok(!view.includes('PRIVATE') && !view.includes('ghs_'))
  const s = (await a.call('POST', '/suggestions', { kind: 'bug', about: 'Radio', text: 'It stops, @octocat\nafter a while' })).body, all = async () => (await boss.call('GET', '/admin/suggestions')).body
  await until(() => count === 1); const sent = calls.find(c => c.path.endsWith('/issues') && c.method === 'POST')!
  assert.equal(sent.path, '/repos/defalt2102/voidsync/issues'); assert.equal(sent.body.title, 'Radio: It stops, @\u200boctocat'); assert.deepEqual(sent.body.labels, ['bug']); assert.ok(!JSON.stringify(sent.body).includes('writer') && !/@\w/.test(sent.body.body)); assert.ok(sent.body.body.includes(s.id))
  await new Promise(r => setTimeout(r, 50)); assert.equal((await all())[0].issue, 1)
  await boss.call('PUT', `/admin/suggestions/${s.id}`, { state: 'done' }); await until(() => calls.at(-1)!.method === 'PATCH'); assert.deepEqual(calls.at(-1)!.body, { state: 'closed', state_reason: 'completed' })
  // Missed while GitHub is down, sent afterwards, and only once.
  down = true; await a.call('POST', '/suggestions', { kind: 'idea', text: 'While it’s down' }); await boss.call('POST', '/admin/issues/check'); assert.match((await boss.call('GET', '/admin')).body.issues.trouble, /502/)
  down = false; await boss.call('POST', '/admin/issues/check'); await boss.call('POST', '/admin/issues/check'); assert.equal(count, 2); assert.equal((await boss.call('GET', '/admin')).body.issues.trouble, null)
  await boss.call('POST', '/admin/suggestions/issues'); assert.equal(count, 3); assert.ok((await all()).every((x: any) => x.issue))
  await a.call('DELETE', `/suggestions/${old.id}`); await until(() => calls.at(-1)!.path.endsWith('/issues/3')); assert.equal(calls.at(-1)!.body.state_reason, 'not_planned')
  await boss.call('DELETE', '/admin/issues'); await a.call('POST', '/suggestions', { kind: 'idea', text: 'After it’s off' }); assert.equal(count, 3)
})
