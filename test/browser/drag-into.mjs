/** Application mode: the friends list, and pictures dragged into other blocks by holding them over the sidebar */
import { api, ART, mid, ok, pal, run } from './lib.mjs'

run(async ({ mk, inApp, shot }) => {
  const a = await mk('mira', [ART, { type: 'gallery', x: 520 }, { type: 'frame', x: 1040 }, { type: 'saved', x: 1500 }, { type: 'note', x: 2000 }, { type: 'gallery', x: 2500 }])
  const pals = []; for (const n of ['zoe', 'busy', 'awayy', 'ada', 'gone']) { const p = await mk(n); await pal(a, p); pals.push(p) }
  await api(pals[1], 'PATCH', '/me', { mode: 'dnd' }); await api(pals[2], 'PATCH', '/me', { mode: 'away' }); await pals[4].context().close()
  const dm = await api(a, 'POST', '/conversations', { type: 'dm', userId: pals[0].uid })
  await inApp(a); await a.click('text=Friends >> nth=0'); await a.waitForSelector('.people .person')
  await a.waitForFunction(() => /Offline/.test(document.querySelector('.people').innerText), null, { timeout: 9000 })
  const names = () => a.locator('.people .person b').allInnerTexts()
  ok('order, offline folded', String(await names()) === 'ada,zoe,busy,awayy', await names());
  await a.click('.people-title button'); ok('unfolds', (await names()).at(-1) === 'gone'); await a.reload(); await a.waitForSelector('.people .person'); await a.waitForTimeout(300); ok('remembered', (await names()).at(-1) === 'gone', await names())
  await api(pals[3], 'PATCH', '/me', { mode: 'away' }); await a.waitForTimeout(500); ok('order is live', String((await names()).slice(0, 4)) === 'zoe,busy,ada,awayy', await names())
  const row = i => a.locator(`[data-seat=b${i}] .row-btn`)
  const hold = async (from, to, ms = 1300) => { await a.mouse.move(...from); await a.mouse.down(); await a.mouse.move(from[0] + 12, from[1] + 12, { steps: 4 }); const t = await mid(to); await a.mouse.move(...t, { steps: 6 }); for (let i = 0; i < ms / 100; i++) { await a.waitForTimeout(100); await a.mouse.move(t[0] + (i % 2), t[1]) } }
  const main = async (y = 400) => { await a.mouse.move(700, y, { steps: 5 }); await a.waitForTimeout(500); await a.mouse.move(705, y, { steps: 3 }); await a.waitForTimeout(150); await a.mouse.up(); await a.waitForTimeout(900) }
  await row(0).click(); await a.waitForSelector('.pane.is-open .tile img'); await a.waitForTimeout(500)
  const tile = await mid(a.locator('.pane.is-open .tile').first())
  await hold(tile, row(1), 400); ok('not yet', await row(0).getAttribute('aria-current') === 'true'); for (let i = 0; i < 15; i++) { await a.waitForTimeout(100); const t = await mid(row(1)); await a.mouse.move(t[0] + i % 2, t[1]) }
  ok('gallery opened', await row(1).getAttribute('aria-current') === 'true'); await main(); ok('art into gallery', await a.locator('.pane.is-open .gallery [data-pic], .pane.is-open .gallery li img').count() === 1)
  // from gallery to a chat (the source goes behind)
  await hold(await mid(a.locator('.pane.is-open .gallery li img').first()), a.locator('.row-btn.dm').first()); ok('chat opened', await a.locator('.app-main > .thread').count() === 1); await main(); await a.waitForSelector('.compose img, .compose .post-chip'); ok('into chat', true); await a.locator('.app-main .compose textarea, .app-main .compose [contenteditable]').first().press('Enter'); await a.waitForSelector('.app-main .msg .shared, .app-main .msg .piece'); await a.waitForTimeout(400)
  // from the chat (which is gone then) to the frame, from the frame to the collection
  await hold(await mid(a.locator('.app-main .msg img').last()), row(2)); ok('frame opened', await row(2).getAttribute('aria-current') === 'true'); await main(430); await a.waitForSelector('.pane.is-open .frame .media img'); ok('into frame', true)
  await hold(await mid(a.locator('.pane.is-open .frame .media img')), row(4)); await main(); ok('frame into note', await a.locator('.pane.is-open .notepad img').count() === 1)
})
