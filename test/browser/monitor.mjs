/** VoidMonitor in the admin panel: off, on with an address that answers, a new one, and off again. */
import { api, ok, run } from './lib.mjs'

run(async ({ mk, db, shot, B }) => {
  const a = await mk('mira'); db().prepare('UPDATE users SET admin = 1').run(); await a.reload(); await a.waitForSelector('.empty')
  await a.click('[aria-label=Admin]')
  const part = a.locator('.admin-part', { has: a.locator('h3:text-is("VoidMonitor")') }), ask = at => fetch(at, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }) }).then(r => r.status)
  await part.waitFor(); ok('off at first', await part.locator('.link').count() === 0)
  await part.locator('text=Turn on').click(); await part.locator('.link').waitFor(); const first = await part.locator('.link').textContent(); ok('a full address', first.startsWith(`${B}/api/monitor/`), first); ok('it answers', await ask(first) === 200)
  const users = async () => { const r = await fetch(first, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'status' } }) }); return JSON.parse((await r.json()).result.content[0].text).voidsync.users }
  let [u] = await users(); ok('the page says its version, and that there’s no companion', u.online && u.pages[0].known && /^\d+\.\d+\.\d+$/.test(u.pages[0].version) && u.pages[0].companion === null && u.pages[0].program === null, u)
  await a.evaluate(() => window.postMessage({ voidsync: 'ready', v: 2, version: '1.12.0' }, location.origin)); await a.waitForTimeout(300); [u] = await users(); ok('and the companion once it’s there', u.pages[0].companion === '1.12.0', u)
  await part.scrollIntoViewIfNeeded(); await shot(a, 'on'); ok('it fits', await part.evaluate(e => e.scrollWidth <= e.clientWidth))
  await part.locator('text=Make a new address').click(); await a.waitForFunction(x => { const l = [...document.querySelectorAll('.admin-part .link')].find(e => e.textContent.includes('/api/monitor/')); return l && l.textContent !== x }, first); ok('the old one is gone', await ask(first) === 404)
  await part.locator('text=Turn off').click(); await part.locator('text=Turn on').waitFor(); ok('off again', (await api(a, 'GET', '/admin')).monitor === null)
})
