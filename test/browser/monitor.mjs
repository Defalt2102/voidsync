/** VoidMonitor in the admin panel: off, on with an address that answers, a new one, and off again. */
import { api, ok, run } from './lib.mjs'

run(async ({ mk, db, shot, B }) => {
  const a = await mk('mira'); db().prepare('UPDATE users SET admin = 1').run(); await a.reload(); await a.waitForSelector('.empty')
  await a.click('[aria-label=Admin]')
  const part = a.locator('.admin-part', { has: a.locator('h3:text-is("VoidMonitor")') }), ask = at => fetch(at, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }) }).then(r => r.status)
  await part.waitFor(); ok('off at first', await part.locator('.link').count() === 0)
  await part.locator('text=Turn on').click(); await part.locator('.link').waitFor(); const first = await part.locator('.link').textContent(); ok('a full address', first.startsWith(`${B}/api/monitor/`), first); ok('it answers', await ask(first) === 200)
  await part.scrollIntoViewIfNeeded(); await shot(a, 'on'); ok('it fits', await part.evaluate(e => e.scrollWidth <= e.clientWidth))
  await part.locator('text=Make a new address').click(); await a.waitForFunction(x => { const l = [...document.querySelectorAll('.admin-part .link')].find(e => e.textContent.includes('/api/monitor/')); return l && l.textContent !== x }, first); ok('the old one is gone', await ask(first) === 404)
  await part.locator('text=Turn off').click(); await part.locator('text=Turn on').waitFor(); ok('off again', (await api(a, 'GET', '/admin')).monitor === null)
})
