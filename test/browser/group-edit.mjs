/** Text of every size fits in groups, and a group's name and picture */
import { api, ok, pal, picture, run } from './lib.mjs'

run(async ({ mk }) => {
  const a = await mk('mira', [], { viewport: { width: 1300, height: 860 }, deviceScaleFactor: 1 }), b = await mk('zoe'); await pal(a, b)
  const g = (await api(a, 'POST', '/conversations', { type: 'group', name: 'Groupchat', members: [b.uid] })).id
  for (const p of [a, b]) { for (const t of ['Hello there', 'Second line', 'Third line with a lot more words '.repeat(9)]) await api(p, 'POST', `/conversations/${g}/messages`, { body: t }) }
  const look = await api(a, 'GET', '/me').then(m => m.look)
  for (const p of [a, b]) { await api(p, 'PATCH', '/me', { view: 'app' }); await p.reload(); await p.waitForSelector('.app-rail .group-face'); await p.click('.app-rail button:has(.group-face)'); await p.waitForSelector('.msg.flat .later') }
  await a.click('text=Group settings').catch(async () => { await a.click('.members'); await a.click('text=Group settings') }); await a.waitForSelector('.group-info')
  for (const text of [0.8, 1, 1.25, 1.5]) {
    await api(a, 'PATCH', '/me', { look: { ...look, text } }); await a.waitForTimeout(350); await a.locator('.msg.flat:has(.later)').first().hover(); await a.waitForTimeout(250)
    const m = await a.evaluate(() => { const r = e => e.getBoundingClientRect(), l = document.querySelector('.msg.flat .later'), t = r(l.firstElementChild), msg = r(l.closest('.msg')), p = r(l.closest('.bubble').querySelector('p')); const side = r(document.querySelector('.app-right')), info = document.querySelector('.app-info')
      return { left: t.left - msg.left, gap: p.left - t.right, inside: t.top >= msg.top - .5 && t.bottom <= msg.bottom + .5, border: getComputedStyle(l).borderTopWidth, over: info.scrollWidth - info.clientWidth, out: [...info.querySelectorAll('button')].filter(e => r(e).right > side.right + .5).length } })
    ok('text ' + text, m.left >= 0 && m.gap >= 2 && m.inside && m.border === '0px' && m.over <= 0 && !m.out, m)
  }
  await api(a, 'PATCH', '/me', { look })
  await b.click('.app-rail button:has(.group-face)', { button: 'right' }); ok('no edit for members', await b.locator('text=Edit group').count() === 0); await b.keyboard.press('Escape')
  await a.click('.app-rail button:has(.group-face)', { button: 'right' }); await a.click('text=Edit group >> nth=-1'); await a.waitForSelector('.edit-group[open]'); await a.setInputFiles('.edit-group input[type=file]', picture(3, 900, 600)); await a.waitForSelector('.crop canvas'); await a.waitForTimeout(500);
  await a.click('text=Use this picture'); await a.waitForSelector('.edit-group .face img'); await a.fill('.edit-group .field input', 'Orbit crew'); await a.waitForTimeout(300);
  ok('not before saving', await b.locator('.app-rail .group-face img').count() === 0)
  await a.click('.edit-group >> text=Save'); await b.waitForSelector('.app-rail .group-face img'); await b.waitForFunction(() => document.querySelector('.app-place b').textContent === 'Orbit crew' && document.querySelector('.app-rail .group-face img').naturalWidth > 0); ok('live for others', await a.locator('.edit-group[open]').count() === 0)
  await a.waitForTimeout(300);
  await a.click('.app-info >> text=Edit group'); await a.click('text=Remove picture'); await a.keyboard.press('Escape'); await a.waitForTimeout(200); ok('Escape changes nothing', await a.locator('.edit-group[open]').count() === 0 && await a.locator('.app-rail .group-face img').count() === 1)
  await a.click('.app-info >> text=Edit group'); await a.click('text=Remove picture'); await a.click('.edit-group >> text=Save'); await b.waitForFunction(() => !document.querySelector('.app-rail .group-face img')); ok('removed', true)
})
