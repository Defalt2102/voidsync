/** Several pictures in one message, reactions, undo for Tidy up */
import { api, board, ok, pal, picture, run } from './lib.mjs'

run(async ({ mk, db }) => {
  const a = await mk('ann', [], { viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 }), b = await mk('bob'), more = []
  await pal(a, b); const chat = (await api(a, 'GET', '/social')).conversations?.[0]?.id ?? (await api(a, 'POST', '/conversations', { type: 'dm', userId: b.uid })).id
  const g = (await api(a, 'POST', '/conversations', { type: 'group', name: 'Trip', members: [b.uid] })).id
  const base = db()
  for (const [by, t] of [[b, 'Morning! Who has the photos?'], [a, 'I do, one second'], [b, 'Great'], [b, 'Take your time']]) await api(by, 'POST', `/conversations/${g}/messages`, { body: t })
  base.exec(`UPDATE messages SET created = created - 86400000 WHERE id < (SELECT max(id) - 1 FROM messages)`)
  await board(a, [{ type: 'chat', w: 760, h: 780, config: { open: g } }, { type: 'note', x: 900, y: 300, w: 288, h: 240 }]); await board(b, [{ type: 'chat', w: 700, h: 740, config: { open: g } }])
 
  const files = n => Array.from({ length: n }, (_, i) => picture(i)), send = async (n, text) => { await a.setInputFiles('.composer input[type=file]', files(n)); if (text) await a.fill('.composer textarea', text); await a.waitForFunction(n => document.querySelectorAll('.pending li').length === n && !document.querySelector('.pending progress'), n); await a.press('.composer textarea', 'Enter'); await a.waitForFunction(() => !document.querySelector('.pending')) }
  await a.waitForSelector('.composer'); await send(5, 'Here they are')
  await b.waitForSelector('.stack .piece'); ok('one message of five, live', await b.locator('.stack').count() === 1 && await b.locator('.piece').count() === 5)
  const m = (await api(b, 'GET', `/conversations/${g}/messages`)).at(-1); await api(b, 'PUT', `/conversations/${g}/messages/${m.id}/reactions`, { emoji: '🚀' }); await api(a, 'PUT', `/conversations/${g}/messages/${m.id}/reactions`, { emoji: '🚀' })
  await a.waitForSelector('.reactions button'); await a.waitForTimeout(900); await a.hover('.reactions button >> nth=0'); await a.waitForSelector('.reacted'); await a.waitForTimeout(350); ok('who reacted', (await a.textContent('.reacted')).includes('You'), await a.textContent('.reacted'));
  await a.mouse.move(1300, 800); await a.waitForTimeout(200); await a.hover('.msg .by time >> nth=0'); await a.waitForSelector('.when'); await a.waitForTimeout(350); ok('hint goes', (await a.mouse.move(1300, 800), await a.waitForTimeout(100), await a.locator('.hint').count() === 0))
  await a.click('.piece .open >> nth=1'); await a.waitForSelector('.viewer .count'); const n1 = await a.textContent('.viewer .count'); await a.keyboard.press('ArrowRight'); ok('goes through', n1 === '2 of 5' && await a.textContent('.viewer .count') === '3 of 5', n1); await a.keyboard.press('Escape')
  for (const n of [2, 3, 7, 10]) { await send(n); await a.waitForTimeout(500); }
  const place = () => a.evaluate(() => fetch('/api/board').then(r => r.json()).then(b => JSON.stringify((b.blocks ?? b).map(x => [x.id, x.x, x.y]).sort()))), was = await place()
  await a.click('text=Tidy up'); await a.waitForSelector('.toast .left'); await a.waitForTimeout(700); const tidy = await place(); await a.waitForTimeout(6500); await a.click('.toast >> text=Undo'); await a.waitForTimeout(900); ok('undo for tidy', was !== tidy && await place() === was, [was, tidy])
})
