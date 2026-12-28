/** Arrows between blocks: drawing, settings, following, undo */
import { api, board, ok, run } from './lib.mjs'

run(async ({ mk }) => {
  const a = await mk('ann', [], { viewport: { width: 1200, height: 860 } }), wait = ms => a.waitForTimeout(ms), g = () => a.evaluate(() => [...document.querySelectorAll('g[data-arrow]:not(.draft)')].map(x => x.children[1].getAttribute('d')))
  const n = (id, x, y, m = {}) => ({ id, type: 'note', x, y, w: 260, h: 168, z: 2, config: { text: id }, ...m })
  await board(a, [n('a', 96, 96), n('b', 624, 144), n('c', 624, 480), { id: 'g', type: 'group', x: 72, y: 456, w: 336, h: 264, z: 0, title: 'Ideas', config: {} }])
  await a.waitForSelector('[data-block=a] .block-head'); await wait(900)
  const box = id => a.locator(`[data-block=${id}], [data-mat=${id}]`).boundingBox()
  const pull = async (from, side, to) => { const r = await box(from), t = await box(to); await a.mouse.move(r.x + r.width / 2, r.y + r.height / 2); const p = side === 'e' ? [r.x + r.width + 14, r.y + r.height / 2] : [r.x + r.width / 2, r.y + r.height + 14]; await a.mouse.move(...p, { steps: 4 }); await wait(250); await a.mouse.down(); await a.mouse.move(p[0] + 60, p[1] + 30, { steps: 5 }); await a.mouse.move(t.x + 40, t.y + 60, { steps: 8 }); await wait(120); await a.mouse.up(); await wait(300) }
  await pull('a', 'e', 'b', true); ok('drawn', (await g()).length === 1, await g()); ok('its settings are open', await a.locator('.tie-settings').count() === 1)
  await a.keyboard.type('leads to'); await wait(150); ok('label', await a.locator('button.arrow').innerText() === 'leads to');
  for (const l of ['Angled', 'Dashed', 'Thick', 'Both ways', 'Dot']) await a.locator(`.tie-settings [role=radio]:has([aria-label="${l}"])`).first().click()
  await a.click('.tie-settings [aria-label=rose]'); await a.keyboard.press('Escape'); await wait(500)
  const cfg = async id => Object.entries((await api(a, 'GET', '/board')).find(b => b.id === id).config).filter(([k]) => k.startsWith('arrow:')).map(e => e[1])
  let c = (await cfg('a'))[0]; ok('saved', c.shape === 'angle' && c.line === 'dashed' && c.width === 'thick' && c.ends === 'both' && c.tip === 'dot' && c.color === 'rose' && c.label === 'leads to', c)
  await a.keyboard.press('Control+z'); await wait(100); ok('undo changes', await a.locator('button.arrow').count() === 0 && (await g()).length === 1); await a.keyboard.press('Control+z'); await wait(100); ok('undo the arrow', (await g()).length === 0)
  await a.keyboard.press('Control+Shift+z'); await a.keyboard.press('Control+Shift+z'); await wait(700); ok('redo', await a.locator('button.arrow').count() === 1)
  await pull('g', 'e', 'c'); await a.click('.tie-settings [role=radio]:has([aria-label=Curved])'); await a.click('.tie-settings [role=radio]:has([aria-label=Dotted])'); await a.click('.tie-settings [role=radio]:has([aria-label=Arrowhead])'); await a.click('.tie-settings [aria-label=teal]'); await a.keyboard.press('Escape')
  await pull('b', 's', 'c'); await a.keyboard.press('Escape'); await pull('a', 's', 'c'); await a.keyboard.press('Escape'); ok('four, with a group', (await g()).length === 4)
  // to nowhere
  const r = await box('a'); await a.mouse.move(r.x + 50, r.y + 90); await a.mouse.move(r.x + r.width + 14, r.y + r.height / 2); await a.mouse.down(); await a.mouse.move(r.x + 380, r.y + 250, { steps: 6 }); await a.mouse.up(); await wait(200); ok('nothing on the empty canvas', (await g()).length === 4 && await a.evaluate(() => document.querySelector('.draft').style.display === 'none' && !document.body.className.includes('tying')))
  // follows a drag, frame by frame, and the spring after it
  const gap = () => a.evaluate(() => { const b = document.querySelector('[data-block=b]').getBoundingClientRect(), t = [...document.querySelectorAll('g[data-arrow]')].map(x => x.children[2].getBoundingClientRect()); return Math.min(...t.map(q => Math.hypot(Math.max(b.left - q.right, 0, q.left - b.right), Math.max(b.top - q.bottom, 0, q.top - b.bottom)))) })
  const h = await a.locator('[data-block=b] .block-head h2').boundingBox(), before = await g(); await a.mouse.move(h.x + 20, h.y + 8); await a.mouse.down(); const far = []; for (let i = 1; i <= 8; i++) { await a.mouse.move(h.x + 20 + i * 25, h.y + 8 - i * 4); await wait(40); far.push(await gap()) } await a.mouse.up(); for (let i = 0; i < 6; i++) { await wait(70); far.push(await gap()) }
  ok('follows', JSON.stringify(before) !== JSON.stringify(await g()) && Math.max(...far) < 9, far.map(Math.round)); await wait(700)
  const idle = await a.evaluate(async () => { let n = 0; const o = window.getComputedStyle; window.getComputedStyle = (...x) => { n++; return o(...x) }; await new Promise(r => setTimeout(r, 500)); window.getComputedStyle = o; return n }); ok('rests when nothing moves', idle < 5, idle)
  await a.mouse.move(500, 700);
  // by the line itself; menu; duplicate; delete
  const p = await a.evaluate(() => { const l = document.querySelectorAll('g[data-arrow]')[1].children[1], q = l.getPointAtLength(l.getTotalLength() * .5), m = l.getScreenCTM(); return [q.x * m.a + m.e, q.y * m.d + m.f] }); await a.mouse.click(...p); await wait(200); ok('opens by its line', await a.locator('.tie-settings').count() === 1); await a.click('.tie-settings .danger'); await wait(200); ok('removed', (await g()).length === 3)
  await a.locator('[data-block=a] .block-head h2').click({ button: 'right' }); await a.click('.menu >> text=Draw an arrow to'); await wait(250); const names = await a.locator('.menu .inner').innerText(); await a.locator('.menu .inner button >> text=Ideas').click(); await wait(300); ok('from the menu', (await g()).length === 4, names); await a.keyboard.press('Escape')
  await a.locator('[data-block=a] .block-head h2').click({ button: 'right' }); await a.click('.menu >> text=Duplicate'); await wait(900); ok('a copy has none', (await g()).length === 4); await a.keyboard.press('Control+z'); await wait(500)
  // removing a block hides them, undo brings them back
  await a.locator('[data-block=c] .block-head').focus(); await a.keyboard.press('Delete'); await wait(900); const less = (await g()).length; await a.keyboard.press('Control+z'); await wait(1200); ok('with a block gone and back', less < 4 && (await g()).length === 4, less)
  await a.reload(); await a.waitForSelector('button.arrow'); await wait(500); ok('there after a reload', (await g()).length === 4 && (await g()).every(Boolean))
  await a.evaluate(() => document.querySelector('[aria-label*="light mode" i]')?.click()); await wait(900);
  await a.setViewportSize({ width: 390, height: 800 }); await wait(500); ok('phones have none', await a.locator('.arrows').count() === 0)
})
