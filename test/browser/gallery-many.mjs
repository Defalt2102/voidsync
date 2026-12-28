/** A gallery with hundreds of pictures: only those near the view are there, in both layouts, and adding, moving and removing still work. */
import { api, mid, ok, picture, run } from './lib.mjs'

await run(async ({ mk, db }) => {
  const a = await mk('mira', [{ type: 'gallery', w: 620, h: 700 }]); await a.waitForSelector('.gallery .first')
  await a.setInputFiles('.block-gallery input[type=file]', picture(1)); await a.waitForSelector('.gallery li img')
  await a.waitForFunction(() => !document.querySelector('.coming')); const g = (await api(a, 'GET', '/gallerys'))[0], d = db(), one = d.prepare('SELECT * FROM gallery_pics').get(), id = i => String(i).padStart(24, '0')
  d.exec('BEGIN'); for (let i = 0; i < 399; i++) d.prepare('INSERT INTO gallery_pics (gallery_id, id, data, pos, by) VALUES (?, ?, ?, ?, ?)').run(one.gallery_id, id(i), one.data, 100 + i, one.by); d.exec('COMMIT')
  await a.reload(); await a.waitForSelector('.gallery li img'); await a.waitForTimeout(600)
  const li = a.locator('.gallery .pics li'), n = () => li.count(), said = () => a.textContent('.gallery .count')
  ok('all of them count', (await said()).startsWith('400'), await said()); ok('only some are there', await n() > 8 && await n() < 120, await n())
  const at = async x => li.nth(x).evaluate(e => { const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width)] }), scroll = y => a.evaluate(y => { const s = document.querySelector('.gallery .scroll'); s.scrollTop = y < 0 ? s.scrollHeight : y; return s.scrollTop }, y)
  ok('it scrolls to the end', await scroll(-1) > 5000); await a.waitForTimeout(400)
  ok('and the last ones are in view', await a.evaluate(() => { const s = document.querySelector('.gallery .scroll').getBoundingClientRect(), r = [...document.querySelectorAll('.gallery .pics li')].at(-1).getBoundingClientRect(); return r.bottom <= s.bottom + 1 && r.top > s.top })); ok('without popping up again', await a.locator('.pics .fresh').count() === 0); await scroll(0); await a.waitForTimeout(300)

  // Someone else's changes, or those of another tab.
  const was = await at(1); await api(a, 'PATCH', `/gallerys/${g.id}/pics/${id(0)}`, { pos: 900 }); await a.waitForTimeout(800); ok('one that moves away makes room', JSON.stringify(await at(1)) === JSON.stringify(was), [was, await at(1)])
  await li.nth(1).hover(); await li.nth(1).locator('.take').click(); await a.waitForSelector('.pics li.gone', { state: 'attached' }); await a.waitForSelector('.pics li.gone', { state: 'detached' }); ok('removed ones shrink away', (await said()).startsWith('399'), await said())
  await a.click('text=Undo'); await a.waitForFunction(() => document.querySelector('.gallery .count').textContent.startsWith('400')); await a.waitForTimeout(700)
  await a.setInputFiles('.gallery header input[type=file]', picture(4)); await a.waitForFunction(() => document.querySelector('.gallery .count').textContent.startsWith('401')); ok('another one is added', true)
  const [x, y] = await mid(li.nth(0)), first = await li.nth(0).locator('.see').getAttribute('title'), [tx, ty] = await mid(li.nth(4)); await a.mouse.move(x, y); await a.mouse.down(); await a.mouse.move(tx + 5, ty, { steps: 8 }); await a.waitForSelector('.pics :is(.before, .after)'); await a.mouse.up(); await a.waitForTimeout(700)
  const now = (await api(a, 'GET', '/gallerys'))[0].pics.sort((p, q) => p.pos - q.pos).findIndex(p => p.id === one.id); ok('dragging one along the rows', now >= 3 && now <= 4, [now, first])

  await a.click('[aria-label^="Free:"]'); await a.waitForSelector('.pinboard li img'); await a.waitForTimeout(900)
  const all = await a.locator('.pinboard li').count(); ok('freely, everything can be in view', all === 401, all); ok('with small copies', await a.evaluate(() => [...document.querySelectorAll('.pinboard img')].every(i => i.naturalWidth <= 320)))
  const p = await a.locator('.pinboard').boundingBox(); await a.mouse.click(p.x + 30, p.y + 60); await a.mouse.move(...await mid(a.locator('.pinboard li').nth(200))); for (let i = 0; i < 14; i++) { await a.mouse.wheel(0, -120); await a.waitForTimeout(25) } const size = () => a.locator('.pinboard li:hover .pic-star').evaluate(e => Math.round(e.getBoundingClientRect().width)), mid1 = await size(); await a.waitForTimeout(900); ok('stars stay as big as ever, also meanwhile', Math.abs(mid1 - 32) < 2 && Math.abs(await size() - 32) < 2, [mid1, await size()])
  const near = await a.locator('.pinboard li').count(); ok('closer, only those around it', near > 0 && near < 200, near)
  const seen = () => a.evaluate(() => { const b = document.querySelector('.pinboard').getBoundingClientRect(); return [...document.querySelectorAll('.pinboard li')].filter(l => { const r = l.getBoundingClientRect(); return r.right > b.left && r.left < b.right && r.bottom > b.top && r.top < b.bottom }).map(l => l.dataset.pic) })
  const before = await seen(); await a.mouse.down({ button: 'middle' }); for (let i = 0; i < 4; i++) await a.mouse.move(p.x + p.width / 2, p.y + p.height / 2 - 70 * i, { steps: 4 }); await a.mouse.up({ button: 'middle' }); const after = await seen(); ok('others come when it’s pushed aside', before.length > 0 && after.some(i => !before.includes(i)), [before.length, after.length]); ok('without popping up', await a.locator('.pinboard .fresh').count() === 0)
  await a.click('[aria-label="Fit everything"]'); await a.waitForTimeout(800); ok('and all are back', await a.locator('.pinboard li').count() === 401)
})
