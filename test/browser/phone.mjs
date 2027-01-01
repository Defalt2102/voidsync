/** On a phone: no top bar, and everything it had is at the bottom, beside the names or in the profile. */
import { ART, board, ok, run } from './lib.mjs'

run(async ({ mk, db, shot }) => {
  const a = await mk('ann', [], { viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true })
  db().exec('UPDATE users SET admin = 1')
  await board(a, [ART, { type: 'note', x: 600, title: 'Plan', config: { text: 'Hi' } }]); await a.reload(); await a.waitForSelector('.phone-nav'); await a.waitForSelector('.block'); await a.waitForTimeout(600)
  const box = s => a.locator(s).first().boundingBox(), nav = n => a.locator(`.phone-nav button >> nth=${n}`), side = a.locator('.side')
  ok('no top bar', !await a.locator('.brand, .bar.top').count())
  const view = await box('.viewport'); ok('the blocks get the room', view.y <= 42 && view.height >= 700, view); await shot(a, 'start')
  const hole = await box('.void-btn'), chats = await nav(1).boundingBox(), bell = await nav(2).boundingBox(); ok('the black hole covers no button', chats.x + chats.width <= hole.x + 15 && bell.x >= hole.x + hole.width - 15, [chats, hole, bell])
  // The names make way while scrolling down.
  const reading = () => a.evaluate(() => document.documentElement.hasAttribute('data-reading')), cdp = await a.context().newCDPSession(a)
  const drag = async (x0, y0, x1, y1) => { const at = (x, y) => [{ x, y }]; await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(x0, y0) }); for (let i = 1; i <= 10; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(x0 + (x1 - x0) * i / 10, y0 + (y1 - y0) * i / 10) }); await a.waitForTimeout(16) } await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await a.waitForTimeout(900) }
  await drag(195, 600, 195, 250); ok('gone while scrolling down', await reading()); const tall = await box('.viewport'); ok('the block gets their room', tall.y < 1 && tall.height >= view.height + 41, tall); await shot(a, 'reading')
  await drag(195, 300, 195, 380); ok('back on the way up', !await reading()); ok('as it was', (await box('.viewport')).height === view.height)
  await drag(195, 600, 195, 250); ok('gone again', await reading()); await drag(350, 400, 40, 400); ok('back with the next block', !await reading()); await drag(40, 400, 350, 400); await a.waitForTimeout(600)
  await a.evaluate(() => { const s = [...document.querySelectorAll('.viewport .block *')].find(n => n.scrollTop > 0); s.scrollTop += 300 }); await a.waitForTimeout(200); ok('stays when it scrolls by itself', !await reading())
  await nav(2).click(); await a.waitForSelector('.side[aria-label="What you missed"]'); await a.waitForTimeout(700)
  const s = await box('.side'), n = await box('.phone-nav'); ok('the panel ends above the bar', Math.abs(s.y + s.height - n.y) < 2, [s, n]); await shot(a, 'bell')
  await nav(3).click(); await a.waitForSelector('.side[aria-label="Your profile"]'); await a.waitForTimeout(500); await shot(a, 'you')
  await a.click('.side .categories >> text=Admin'); await a.waitForSelector('.side[aria-label="Admin"]'); ok('admins get there', true)
  await nav(3).click(); await side.waitFor({ state: 'detached' }); await nav(3).click(); await a.click('.side .categories >> text=Following'); await a.waitForSelector('.side[aria-label="Following"]'); ok('and everyone to Following', true)
  await nav(1).click(); await a.waitForSelector('.phone-sheet.block-chat'); await side.waitFor({ state: 'detached' }); ok('chats take its place', true); await a.waitForTimeout(400); await shot(a, 'chats')
  await nav(2).click(); await side.waitFor(); await a.waitForTimeout(600); await a.click('.void-btn'); await a.waitForSelector('.void-menu'); await side.waitFor({ state: 'detached' }); ok('the black hole closes a panel', true)
  await a.click('.void-btn'); await a.waitForSelector('.void-menu', { state: 'detached' })
  await a.click('.phone-top [aria-label="Quick search"]'); await a.waitForSelector('.quick[open]'); ok('search opens', true); await a.keyboard.press('Escape')
  await a.click('.block-strip >> text=Plan'); await a.waitForFunction(() => document.querySelector('.block-strip [aria-current=true]')?.textContent === 'Plan'); ok('names lead to blocks', true)
  await a.context().setOffline(true); await a.evaluate(() => dispatchEvent(new Event('offline')))
  await a.setViewportSize({ width: 320, height: 568 }); await a.waitForTimeout(400); ok('nothing wider than a small phone', await a.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await shot(a, 'small')
  await a.setViewportSize({ width: 800, height: 380 }); await a.waitForTimeout(400); const wide = await box('.viewport'); ok('room on its side', wide.height >= 295, wide); await shot(a, 'side')
})
