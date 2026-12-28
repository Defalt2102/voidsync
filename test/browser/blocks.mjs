/** Every block opens without an error: on the canvas, in Application mode and on a phone */
import { readFileSync } from 'node:fs'
import { api, board, ok, run } from './lib.mjs'

// Read from the source, so that a new block is checked by itself.
// Name, size and settings are on one line there.
const { room, ...rest } = Object.fromEntries([...readFileSync(new URL('../../web/src/blocks/meta.ts', import.meta.url), 'utf8').matchAll(/^ {2}([a-z]+): \{.*?\bw: (\d+), h: (\d+)(?:.*?config: (\{[^{}]*\}))?/gm)].map(([, type, w, h, config]) => [type, { type, w: +w, h: +h, config: config ? new Function(`return (${config})`)() : {} }]))
const types = Object.values({ room, ...rest }).filter(t => t.type !== 'group')

run(async ({ mk, inApp, db, shot }) => {
  const a = await mk('mira', [], { viewport: { width: 1600, height: 1000 } }), broken = []
  // One block is for admins.
  db().exec('UPDATE users SET admin = 1'); await a.reload(); ok('found the blocks in meta.ts', types.length > 30, types.length)
  a.on('console', m => m.type() === 'error' && /React|Uncaught|TypeError/.test(m.text()) && broken.push(m.text().slice(0, 200)))
  await board(a, types.map((t, i) => ({ ...t, x: 20 + (i % 9) * 560, y: 80 + Math.floor(i / 9) * 700 })))
  await a.waitForTimeout(1200)
  const gone = await a.evaluate(() => [...document.querySelectorAll('.block')].filter(b => !b.querySelector('.block-body')?.childElementCount).map(b => b.className)); ok(`all ${types.length} on the canvas`, !gone.length, gone); await shot(a, 'canvas')
  await inApp(a); const rows = a.locator('[data-seat] .row-btn'), n = await rows.count(), empty = []; ok('all in the sidebar', n > 0, n)
  for (let i = 0; i < n; i++) { await rows.nth(i).click(); await a.waitForSelector('.pane.is-open .block-body > *', { timeout: 2500 }).catch(async () => empty.push(await rows.nth(i).innerText())) }
  ok('each opens in Application mode', !empty.length, empty); await shot(a, 'app')
  await api(a, 'PATCH', '/me', { view: 'canvas' }); await a.setViewportSize({ width: 390, height: 800 }); await a.reload(); await a.waitForSelector('.block'); await a.waitForTimeout(800); await shot(a, 'phone')
  ok('nothing wider than a phone', await a.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); ok('nothing broke', !broken.length, broken)
})
