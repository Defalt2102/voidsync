/** Application mode's sidebar: sorting blocks, holding two together for a group */
import { api, ART, ok, pal, run } from './lib.mjs'

run(async ({ mk, db }) => {
  const V = { viewport: { width: 1440, height: 900 } }, base = db()
  const a = await mk('mira', [ART, { type: 'note', x: 520, config: { text: '# Plans' } }, { type: 'checklist', x: 1040 }, { type: 'countdown', x: 1560 }, { type: 'room', x: 2080, config: { room: null } }], V), b = await mk('jonas', [], V), c = await mk('leonie', [], V); await pal(a, b)
  base.exec("UPDATE users SET admin = 1 WHERE username = 'mira'"); await a.waitForTimeout(2300)
  const g = await api(a, 'POST', '/conversations', { type: 'group', name: 'Movie night', members: [b.uid] }); for (const t of ['One', 'Two', 'Three']) await api(b, 'POST', `/conversations/${g.id}/messages`, { body: t })
  // the popup that shows people Application mode
  await a.click('[aria-label=Admin]'); await a.click('.admin-part:has-text("Application mode") >> text=See the popup'); await a.waitForSelector('.pitch'); await a.waitForTimeout(2400); await a.waitForTimeout(3300); await a.click('.pitch >> text=Not now')
  await c.close(); await a.click('text=Show it to everyone'); await b.waitForSelector('.pitch'); ok('pushed', true); await a.waitForTimeout(500)
  await b.click('text=Not now'); await b.reload(); await b.waitForSelector('.empty'); await b.waitForTimeout(1200); ok('not again', await b.locator('.pitch').count() === 0)
  await a.keyboard.press('Escape'); await a.waitForTimeout(400)
  await a.click('.mode-switch'); await a.waitForSelector('.app-mode'); await a.waitForFunction(() => !document.documentElement.classList.contains('diving')); ok('flown through the hole', await a.locator('.dive-sky, .dive-hole').count() === 0)
  // dragging
  const row = t => a.locator(`.app-blocks li[data-seat]:has-text("${t}")`), names = () => a.evaluate(() => [...document.querySelectorAll('.app-blocks > li')].map(l => l.dataset.folder ? 'G(' + [...l.querySelectorAll('li[data-seat] .row-btn > span')].map(s => s.textContent) + ')' : l.querySelector('.row-btn > span').textContent).join(' ')), mid = async l => { const r = await l.boundingBox(); return [r.x + 60, r.y + r.height / 2, r.height] }
  let [x, y] = await mid(row('Countdown')), [, y2, h] = await mid(row('Note')); await a.mouse.move(x, y); await a.mouse.down(); await a.mouse.move(x, y - 10, { steps: 3 }); await a.mouse.move(x + 8, y2 - h * .4, { steps: 12 }); await a.waitForTimeout(90); await a.mouse.up(); await a.waitForTimeout(350); ok('live order', (await names()).startsWith('Danbooru Countdown'), await names())
  ;[x, y] = await mid(row('Checklist')); [, y2] = await mid(row('Note')); await a.mouse.move(x, y); await a.mouse.down(); await a.mouse.move(x, y2, { steps: 12 }); await a.waitForTimeout(1600); ok('no group yet', !(await names()).includes('G(')); await a.waitForTimeout(1700); ok('group while held', (await names()).includes('G(Note,Checklist)'), await names()); await a.mouse.up(); await a.waitForTimeout(300)
  await a.keyboard.type('Weekend'); await a.keyboard.press('Enter'); await a.waitForTimeout(300); ok('named', (await a.locator('.folder-head').innerText()).includes('Weekend'), await a.locator('.folder-head').innerText())
  const list = async () => (await api(a, 'GET', '/board')), mats = async () => (await list()).filter(b => b.type === 'group')
  await a.waitForTimeout(600); const m = (await mats())[0], on = (await list()).filter(b => b.group === m?.id); ok('on the canvas too', on.length === 2 && on.every(b => b.x > m.x && b.x + b.w < m.x + m.w && b.y + b.h < m.y + m.h) && Math.abs(on[0].x - on[1].x) >= Math.min(on[0].w, on[1].w), [m, on.map(b => [b.x, b.y, b.w, b.h])])
  // group moves with everything
  ;[x, y] = await mid(a.locator('.folder-head')); const last = await a.locator('.app-blocks').boundingBox(); await a.mouse.move(x, y); await a.mouse.down(); await a.mouse.move(x, last.y + last.height - 4, { steps: 14 }); await a.waitForTimeout(150); await a.mouse.up(); await a.waitForTimeout(300); ok('group last', (await names()).endsWith('G(Note,Checklist)'), await names())
  // out again
  ;[x, y] = await mid(row('Checklist')); const top = await a.locator('.app-blocks').boundingBox(); await a.mouse.move(x, y); await a.mouse.down(); await a.mouse.move(x, top.y + 3, { steps: 14 }); await a.waitForTimeout(100); await a.mouse.up(); await a.waitForTimeout(800); ok('dissolved', !(await names()).includes('G(') && (await names()).startsWith('Checklist') && (await mats()).length === 0 && (await list()).every(b => !b.group), await names())
  await a.keyboard.press('Control+z'); await a.waitForTimeout(300); ok('undo', (await names()).includes('G('), await names())
})
