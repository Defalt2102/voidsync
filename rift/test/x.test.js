/** Signing in to X in its small window: the block shows it at once, and it's still there after a restart. */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { createServer } from 'node:https'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { pause, until } from '../../desktop/test/drive.js'
import { HOME, seen, setUp, shot } from './rift.test.js'

/** Stands in for x.com, with the cookies the real one sets, December 2026. Someone without a sign-in loses `ct0`. */
async function x() {
  const dir = mkdtempSync(join(tmpdir(), 'x-')), key = join(dir, 'key.pem'), cert = join(dir, 'cert.pem'), asked = []
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '2', '-subj', '/CN=x.com'], { stdio: 'ignore', env: { ...process.env, MSYS_NO_PATHCONV: '1' } })
  const year = 'Max-Age=31536000; Path=/; Domain=.x.com; Secure'
  const server = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (q, r) => {
    const path = q.url.split('?')[0], has = Object.fromEntries((q.headers.cookie ?? '').split('; ').filter(Boolean).map(c => c.split(/=(.*)/s).slice(0, 2))), on = !!has.auth_token && has.ct0 !== undefined
    if (path === '/favicon.ico') return r.writeHead(404).end()
    asked.push({ path, dest: q.headers['sec-fetch-dest'], site: q.headers['sec-fetch-site'], has: Object.keys(has).sort().join(' '), ct0: has.ct0 })
    const cookies = [`guest_id=v1%3A1; ${year}; SameSite=None`]
    if (path === '/i/api/task') cookies.push(`kdt=k1; ${year}; HttpOnly`, `twid="u=7"; ${year}; SameSite=None`, `ct0=first; ${year}; SameSite=Lax`, `auth_token=secret; ${year}; HttpOnly; SameSite=None`, 'att=; Max-Age=-1; Path=/; Domain=.x.com; Secure; SameSite=None')
    else if (!has.auth_token) cookies.push('ct0=; Max-Age=-1; Path=/; Domain=.x.com; Secure; SameSite=Lax')
    r.writeHead(200, { 'content-type': 'text/html', 'x-frame-options': 'SAMEORIGIN', 'cross-origin-opener-policy': 'same-origin-allow-popups', 'cross-origin-resource-policy': 'same-origin', 'set-cookie': cookies })
    r.end(path === '/i/api/task' ? '{}' : `<!doctype html><title>${path === '/home' ? 'Home' : 'Log in'} / X</title><body data-on="${on}"><p>${on ? 'Your timeline' : 'Signed out'}</p>${path.includes('login') ? '<button id="in">Log in</button>' : ''}<script>
      document.cookie = 'gt=1; Max-Age=9000; Path=/; Domain=.x.com; Secure'
      document.getElementById('in')?.addEventListener('click', async () => { await fetch('/i/api/task', { method: 'POST' }); location.href = '/home' })</script>`)
  })
  await new Promise(r => server.listen(0, r))
  return { server, asked }
}

const FRAME = () => document.querySelector('.block-twitter iframe')?.src, inX = async (app, page) => until('X in the block', async () => (await page.run(FRAME)) === 'https://x.com/home')
for (const closed of [false, true]) test(`A sign-in to X stays${closed ? ', made with VoidSync closed' : ''}`, { timeout: 200_000, skip: !process.env.REST }, async () => {
  const { server, asked } = await x(), { app, button, end, restart } = await setUp({ demo: false, more: ['--rest=1500', '--ignore-certificate-errors', `--host-resolver-rules=MAP x.com:443 127.0.0.1:${server.address().port}`, '--no-proxy-server'] })
  /** What the block's X was asked for with, the last time. */
  const block = () => until('the block asks X', () => asked.findLast(a => a.path === '/home' && a.site === 'none'))
  let on = app
  try {
    await button.see('button'); await pause(1500); await button.click('button')
    let page = await app.page(HOME); await until('VoidSync', () => seen(page)); await page.see('[name=username]')
    await page.run(() => localStorage.setItem('voidsync-welcome', 'done'))
    await page.fill('[name=username]', 'reader'); await page.fill('[name=password]', 'correct horse'); await page.click('.auth-card .primary'); await page.see('.empty')
    await page.api('PATCH', '/board', { upsert: [{ id: 'x', type: 'twitter', x: 24, y: 84, w: 420, h: 420, z: 1, config: { mode: 'home', watch: [] } }], remove: [] })
    await page.run(() => { location.reload() }); await until('it offers to sign in', () => page.run(() => /Sign in to X/.test(document.querySelector('.block-twitter')?.innerText))); shot('60-x-out')

    // Closed, VoidSync's page is gone by the time of the sign-in.
    await page.run(() => { document.querySelector('.block-twitter .btn.primary').click() })
    const login = await app.page('x.com/i/flow/login'); await login.see('#in')
    if (closed) { await button.click('button'); await until('VoidSync is gone', async () => !(await app.targets()).some(t => t.url.startsWith(HOME)), 20_000) }
    asked.length = 0; await login.click('#in'); await until('X itself', async () => (await app.targets()).some(t => t.type === 'page' && t.url === 'https://x.com/home'))
    if (closed) { await button.click('button'); page = await app.page(HOME) }
    await inX(app, page); let a = await block(); assert.match(a.has, /auth_token.*ct0/); await pause(1000); shot('61-x-in')

    // Quit in the ordinary way, and started again.
    const next = await restart(); on = next.app; asked.length = 0
    await next.button.see('button'); await pause(1500); await next.button.click('button'); page = await on.page(HOME); await until('VoidSync', () => seen(page))
    await inX(on, page); a = await block(); assert.match(a.has, /auth_token.*ct0/); await pause(1000); shot('62-x-again')
  } catch (e) { console.log(asked.map(a => JSON.stringify(a)).join('\n')); shot('69-x-failed'); console.error(on.said().slice(-2500)); throw e } finally { await end(); server.closeAllConnections(); server.close() }
})
