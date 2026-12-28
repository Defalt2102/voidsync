/** Note Delivery */
import { api, board, desk, ok, pal, run } from './lib.mjs'

run(async ({ mk }) => {
  const a = await mk('ann', [], { viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 }); a.setDefaultTimeout(5000); const b = await mk('bob'); await pal(a, b); await api(a, 'POST', '/conversations', { type: 'dm', userId: b.uid })
  await board(a, [{ type: 'delivery', x: 900, y: 90, w: 336, h: 432 }, { type: 'chat', x: 24, y: 90, w: 480, h: 480 }]); await a.waitForSelector('.key-chip')
    const list = () => a.locator('.deliveries article').allTextContents()
    ok('chip says Alt+N', (await a.textContent('.key-chip')) === 'AltN');
    await a.keyboard.press('Alt+n'); await a.waitForSelector('dialog.capture textarea'); await a.keyboard.type('Call the dentist about Tuesday, and ask for the new bill'); await a.waitForTimeout(400);
    await a.keyboard.press('Enter'); await a.waitForTimeout(240)
    for (const i of [2, 3, 4]) { await a.waitForTimeout(i * 40) }
    await a.waitForSelector('.capture', { state: 'detached' }); await a.waitForTimeout(500); ok('landed', (await list()).length === 1, await list());
    await api(a, 'POST', '/captures', { text: 'From another device' }); await a.waitForTimeout(500); ok('live', (await list()).length === 2)
    await a.keyboard.press('Alt+n'); await a.keyboard.type('Kept'); await a.keyboard.press('Escape'); await a.waitForSelector('.capture', { state: 'detached' }); await a.keyboard.press('Alt+n'); ok('draft kept', await a.inputValue('.capture textarea') === 'Kept')
    await a.evaluate(() => { window.f0 = window.fetch; window.fetch = (u, o) => String(u.url ?? u).includes('/captures') ? Promise.reject(new TypeError('no')) : window.f0(u, o) }); await a.keyboard.press('Enter'); await a.waitForFunction(() => document.querySelector('.capture-error').textContent); await a.waitForTimeout(1500); ok('failed: text is back', await a.isVisible('.capture textarea') && await a.inputValue('.capture textarea') === 'Kept', await a.textContent('.capture-error')); await a.evaluate(() => { window.fetch = window.f0 })
    await a.fill('.capture textarea', ''); await a.keyboard.press('Escape'); await a.waitForSelector('.capture', { state: 'detached' })
    await a.dragAndDrop('.deliveries article >> nth=1', '.viewport', { targetPosition: { x: 700, y: 640 } }); await a.waitForSelector('.block-note'); await a.waitForTimeout(500); ok('onto the board', (await a.textContent('.block-note')).includes('dentist') && (await list()).length === 1)
    await a.click('text=bob'); await a.waitForSelector('.composer textarea'); await a.dragAndDrop('.deliveries article', '.composer textarea'); await a.waitForTimeout(500); ok('into a chat', (await a.inputValue('.composer textarea')).includes('another device') && !(await list()).length, [await a.inputValue('.composer textarea'), await list()])
    await a.click('.toast >> text=Undo >> nth=-1'); await a.waitForTimeout(500); ok('undo', (await list()).length === 1)
    await a.click('.key-chip'); await a.keyboard.press('Control+Shift+j'); await a.waitForTimeout(200); ok('new key', (await a.textContent('.key-chip')) === 'CtrlShiftJ'); await a.keyboard.press('Alt+n'); const old = await a.locator('.capture').count(); await a.keyboard.press('Control+Shift+j'); ok('only the new one works', !old && await a.locator('.capture').count() === 1); await a.keyboard.press('Escape')
    await a.waitForSelector('.capture', { state: 'detached' }); await a.dblclick('.deliveries article p'); await a.keyboard.type('!'); await a.keyboard.press('Enter'); await a.waitForTimeout(400); ok('edited', (await list())[0].includes('device!'), await list());
    await a.emulateMedia({ reducedMotion: 'reduce' }); await a.keyboard.press('Control+Shift+j'); await a.keyboard.type('Calm'); await a.keyboard.press('Enter'); await a.waitForTimeout(500); ok('calm', (await list()).length === 2 && !await a.locator('.capture').count())
})
