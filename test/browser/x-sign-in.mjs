/** X in a block: it knows of a sign-in from before, and of one made while the page is open. A stand-in answers for the companion. */
import { board, ok, run } from './lib.mjs'

await run(async ({ mk, shot }) => {
  const a = await mk('mira')
  await a.route('https://x.com/**', r => r.fulfill({ contentType: 'text/html', body: 'Your timeline' }))
  await a.addInitScript(() => {
    if (window !== top) return
    const tell = d => window.postMessage({ ...d, v: 2 }, location.origin), hello = () => tell({ voidsync: 'ready', version: '1.12.0' })
    addEventListener('message', e => {
      const d = e.data ?? {}
      if (d.voidsync === 'hello') hello()
      if (d.voidsync === 'request2') tell({ voidsync: 'answer', id: d.id, ...(d.x ? { signedIn: localStorage.getItem('x') === 'in' } : { status: 404, type: '', text: '' }) })
    })
    hello()
  })
  await board(a, [{ type: 'twitter', config: { mode: 'home', watch: [] } }]); const block = a.locator('.block-twitter')
  await block.locator('button:has-text("Sign in")').waitFor().catch(() => {}); await shot(a, 'out')
  ok('without a sign-in, it offers one', /Sign in to X/.test(await block.innerText()), await block.innerText())
  await a.evaluate(() => { localStorage.setItem('x', 'in'); window.postMessage({ voidsync: 'x', signedIn: true, v: 2 }, location.origin) })
  await block.locator('iframe').waitFor().catch(() => {}); ok('signing in shows X at once', await block.locator('iframe').count() === 1, await block.innerText())
  await a.reload(); await block.locator('iframe').waitFor().catch(() => {}); await shot(a, 'in')
  ok('and it’s still there after loading again', await block.locator('iframe').count() === 1, await block.innerText())
}, { DEMO: '' })
