/** Makes the still pictures for the choice of how VoidSync opens, with the choice itself: `node scripts/stills.mjs`, after a drawing has changed, with its name for just that one. Needs Playwright. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'

const { chromium } = createRequire(import.meta.url)('playwright'), pages = join(import.meta.dirname, '../pages'), types = { html: 'text/html', js: 'text/javascript', css: 'text/css' }
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 668, height: 720 }, deviceScaleFactor: 4 })
p.on('pageerror', e => console.error(e))
await p.route('http://rift.test/**', r => { const f = new URL(r.request().url()).pathname; try { return r.fulfill({ contentType: types[f.split('.').pop()] ?? 'image/webp', body: readFileSync(join(pages, f)) }) } catch { return r.fulfill({ status: 404 }) } })
await p.addInitScript(() => { globalThis.best = 1; globalThis.program = { onChoose: f => { globalThis.choose = f }, chosen: () => {} } })
await p.goto('http://rift.test/choose.html'); await p.waitForFunction(() => globalThis.choose); await p.evaluate(() => globalThis.choose({ effect: 'rift' }))
mkdirSync(join(pages, 'stills'), { recursive: true })
const kinds = await p.evaluate(() => [...document.querySelectorAll('button')].map(b => b.dataset.kind))
for (const [i, kind] of kinds.entries()) {
  // Pointed at and left again, a picture stands still at its best moment.
  if (process.argv[2] && process.argv[2] !== kind) continue
  await p.focus(`[data-kind=${kind}]`); await p.waitForFunction(k => { const c = document.querySelector(`[data-kind=${k}] canvas`); return c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data[3] }, kind)
  await p.focus(`[data-kind=${kinds[(i + 1) % kinds.length]}]`)
  const url = await p.evaluate(k => { const from = document.querySelector(`[data-kind=${k}] canvas`), to = document.createElement('canvas'); to.width = from.width / 2; to.height = from.height / 2; const g = to.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(from, 0, 0, to.width, to.height); return to.toDataURL('image/webp', .9) }, kind)
  writeFileSync(join(pages, 'stills', `${kind}.webp`), Buffer.from(url.split(',')[1], 'base64'))
}
await b.close()
