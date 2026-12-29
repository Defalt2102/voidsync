/** Groups that are put away and come back, the compass, a note that grows with its text, and saving a picture that was pulled out */
import { api, board, ok, picture, run } from './lib.mjs'

await run(async ({ mk, shot }) => {
  const a = await mk('mira'), blocks = () => api(a, 'GET', '/board'), one = async id => (await blocks()).find(b => b.id === id), wait = ms => a.waitForTimeout(ms)
  await board(a, [
    { type: 'group', title: 'Evening', x: 24, y: 96, w: 696, h: 432, z: 0 }, { type: 'note', x: 48, y: 144, w: 312, h: 240, group: 'b0', config: { text: 'Kept' } }, { type: 'checklist', x: 384, y: 144, w: 312, h: 336, group: 'b0' },
    { type: 'note', title: 'Diary', x: 768, y: 96, w: 312, h: 216 }, { type: 'countdown', title: 'Far away', x: 3000, y: 96, w: 312, h: 312 }, { type: 'frame', x: 1128, y: 96, w: 264, h: 240 }, { type: 'note', title: 'Below', x: 768, y: 720, w: 312, h: 240 }])
  await a.waitForSelector('.compass')
  // The compass.
  const names = await a.locator('.compass button').allTextContents()
  ok('the compass goes from left to right', names.at(-1) === 'Far away' && names.indexOf('Evening') < names.indexOf('Diary'), names)
  const [c, brand, nav] = await a.evaluate(() => ['.compass', '.brand', '.bar.top'].map(s => { const r = document.querySelector(s).getBoundingClientRect(); return { l: r.left, r: r.right } })); ok('it fits between the logo and the buttons', c.l > brand.r && c.r < nav.l, { c, brand, nav }); await shot(a, 'compass')
  await a.hover('.compass'); await a.mouse.wheel(0, 2000); await wait(200); await a.click('.compass >> text=Far away'); await wait(900)
  ok('a click flies there', await a.locator('[data-block=b4]').evaluate(n => { const r = n.getBoundingClientRect(); return r.left > 0 && r.right < innerWidth }))
  ok('it’s the one that’s lit', await a.locator('.compass [data-now]').textContent() === 'Far away')
  // A note that grows, until it meets what's below.
  await a.click('.bar.zoom [aria-label="Show everything"]'); await wait(800); await a.locator('[data-block=b3] .page').click()
  for (let i = 0; i < 9; i++) { await a.keyboard.type(`Line ${i}`); await a.keyboard.press('Enter') } await wait(700)
  const grown = (await one('b3')).h; ok('the note grew with the text', grown > 216, grown)
  for (let i = 0; i < 24; i++) { await a.keyboard.type(`More ${i}`); await a.keyboard.press('Enter') } await wait(700)
  const full = await one('b3'); ok('and stops above the next block', full.h > grown && full.y + full.h <= 720 - 24, full); await shot(a, 'note')
  // Away and back.
  await a.click('[data-mat=b0] .mat-head h2', { button: 'right' }); await a.click('.menu >> text=Put away for later'); await wait(700)
  ok('the group and its blocks are gone from the board', !await a.locator('[data-mat=b0], [data-block=b1], [data-block=b2]').count() && (await blocks()).filter(b => b.board === 'away').length === 3)
  await a.reload(); await a.waitForSelector('[data-block=b3]'); ok('also after a reload', !await a.locator('[data-block=b1]').count())
  await a.click('#void'); await a.waitForSelector('.void-menu .away .btn'); await wait(500); await shot(a, 'menu'); await a.click('.void-menu .away .btn'); await a.waitForSelector('[data-mat=b0]'); await wait(900)
  const back = await one('b1'), mat = await one('b0'); ok('they come back as they were', back.board === 'main' && back.group === 'b0' && back.config.text === 'Kept' && back.x - mat.x === 24 && !await a.locator('.void-menu').count(), { back, mat })
  await a.click('[data-mat=b0] .mat-head h2', { button: 'right' }); await a.click('.menu >> text=Put away for later'); await a.click('.toast >> text=Undo'); await a.waitForSelector('[data-mat=b0]'); await wait(500); ok('undo brings them back too', (await blocks()).every(b => b.board !== 'away'))
  // A pulled-out picture.
  await a.click('.bar.zoom [aria-label="Show everything"]'); await wait(800)
  await a.setInputFiles('[data-block=b5] input[type=file]', picture(1)); await a.waitForSelector('[data-block=b5] .media img'); await a.hover('[data-block=b5]'); await wait(300); await shot(a, 'frame')
  await a.click('[data-block=b5] .keep'); await a.click('.menu >> text=Save to collection'); await a.waitForSelector('[data-block=b5] .keep.on'); await wait(300); ok('the picture is in the collection', (await api(a, 'GET', '/saves')).length === 1)
  await a.click('[data-block=b5] .media', { button: 'right', position: { x: 20, y: 60 } }); ok('its menu has it too', await a.locator('.menu >> text=Remove from collection').count() === 1)
})
