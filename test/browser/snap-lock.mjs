/** Lines while dragging, locked blocks, own background, themes with a code */
import { api, ok, pal, run } from './lib.mjs'

run(async ({ mk }) => {
  const a = await mk('snapa', [{ type: 'note', x: 100, y: 100, w: 300, h: 240, config: { text: 'one' } }, { type: 'note', x: 520, y: 380, w: 300, h: 240, config: { text: 'two' } }])
  const rect = i => a.evaluate(i => { const b = document.querySelectorAll('.block')[i], r = b.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } }, i), blk = async i => (await api(a, 'GET', '/board')).find(b => b.id === 'b' + i)
  const s = await a.evaluate(() => { const b = document.querySelector('.block'); return b.getBoundingClientRect().width / b.offsetWidth })
  const h = await a.locator('.block').nth(1).locator('header').first().boundingBox()
  const mv = async (dx, dy, alt) => { const h = await a.locator('.block').nth(1).locator('header').first().boundingBox(); await a.mouse.move(h.x + 60, h.y + 12); await a.mouse.down(); if (alt) await a.keyboard.down('Alt'); await a.mouse.move(h.x + 60 + dx / 2, h.y + 12 + dy / 2, { steps: 4 }); await a.mouse.move(h.x + 60 + dx, h.y + 12 + dy, { steps: 6 }); await a.waitForTimeout(80) }
  const one = await blk(0), two = await blk(1)
  await mv((one.x - two.x + 5) * s, 30 * s)
  ok('lines show', await a.locator('#guides > *').count() > 0);
  await a.mouse.up(); await a.waitForTimeout(900)
  ok('clicked in', (await blk(1)).x === one.x, await blk(1)); ok('lines gone', await a.locator('#guides > *').count() === 0)
  // lock
  await a.locator('.block').nth(1).hover(); await a.locator('.block').nth(1).locator('header').first().click({ button: 'right', position: { x: 60, y: 12 } })
  await a.locator('.menu button', { hasText: /^Lock/ }).first().click(); await a.waitForTimeout(700)
  ok('locked saved', (await blk(1)).config.lock, await blk(1))
  const was = await blk(1); await mv(200, 60); await a.mouse.up(); await a.waitForTimeout(700)
  ok('stays', (await blk(1)).x === was.x)
  await a.locator('.block').nth(1).locator('header').first().click({ position: { x: 60, y: 12 } }); await a.keyboard.press('Delete'); await a.waitForTimeout(500); ok('not deleted', !!(await blk(1)))
  await a.locator('text=Tidy up').click(); await a.waitForTimeout(900); ok('tidy leaves it', (await blk(1)).x === was.x && (await blk(1)).y === was.y)
  // background
  await a.click('.me'); await a.waitForTimeout(500); const look = a.locator('text=/Appearance/').first(); await look.click(); await a.waitForTimeout(500)
  await a.locator('.fold > summary', { hasText: 'Background' }).click(); await a.locator('button', { hasText: 'Your own picture' }).click(); await a.waitForTimeout(300)
  const png = await a.evaluate(() => { const c = document.createElement('canvas'); c.width = 1600; c.height = 1000; const g = c.getContext('2d'), k = g.createLinearGradient(0, 0, 1600, 1000); k.addColorStop(0, '#3568c8'); k.addColorStop(.5, '#e39a4d'); k.addColorStop(1, '#255d43'); g.fillStyle = k; g.fillRect(0, 0, 1600, 1000); g.fillStyle = '#fff'; for (let i = 0; i < 14; i++) g.fillRect(i * 120, 200 + i * 30, 60, 60); return c.toDataURL('image/png').split(',')[1] })
  await a.locator('.own-back input[type=file]').setInputFiles({ name: 'x.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await a.waitForSelector('.backdrop.is-picture img.on'); ok('shown', true)
  await a.locator('[aria-label=Blur]').fill('12'); await a.locator('[aria-label=Dim]').fill('50'); await a.waitForTimeout(1600)
  let me = await api(a, 'GET', '/me'); ok('saved', me.look.back === 'picture' && me.look.pic.blur === 12 && me.look.pic.dim === 50 && me.look.pic.file, me.look)
  ok('sliders painted', await a.evaluate(() => getComputedStyle(document.querySelector('.backdrop img')).filter) === 'blur(12px)')
 
  // theme
  await a.locator('.workshop button', { hasText: 'Save this look' }).click(); await a.fill('[aria-label="Name of the theme"]', 'Meadow'); await a.locator('.workshop .toggle').click(); await a.locator('.workshop form .primary').click(); await a.waitForSelector('.workshop li'); await a.waitForTimeout(500)
  await a.locator('.workshop').scrollIntoViewIfNeeded();
  const b = await mk('snapb', [{ type: 'note', config: { text: 'hey' } }]); await pal(a, b); const t = (await api(a, 'GET', '/themes')).mine[0]
  await b.click('.me'); await b.waitForTimeout(500); await b.locator('text=/Appearance/').first().click(); await b.waitForSelector('.workshop .dresses button'); await b.locator('.workshop .dresses button', { hasText: 'Meadow' }).click()
  await b.waitForSelector('.strip'); await b.waitForSelector('.backdrop.is-picture img.on'); ok('trying, not saved', (await api(b, 'GET', '/me')).look.back === 'dots'); await b.waitForTimeout(1200);
  await b.locator('.strip button', { hasText: 'Take it off' }).click(); await b.waitForTimeout(900); ok('off', await b.locator('.backdrop').count() === 0)
  await b.locator('.workshop button', { hasText: 'Use a code' }).click(); await b.fill('[aria-label="Code of a theme"]', t.code.toLowerCase()); await b.locator('.workshop form .primary').click(); await b.waitForSelector('.strip'); await b.waitForTimeout(500); await b.locator('.strip .primary').click(); await b.waitForTimeout(1500)
  const l = (await api(b, 'GET', '/me')).look; ok('kept with a copy', l.back === 'picture' && l.pic.file && l.pic.file !== t.look.pic.file, l); await b.reload(); await b.waitForSelector('.backdrop.is-picture img.on'); ok('after a reload', true)
})
