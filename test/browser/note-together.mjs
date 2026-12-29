/** Two people writing in one note, offline too */
import { desk, ok, pal, run } from './lib.mjs'

run(async ({ mk }) => {
  const a = await mk('ann'), b = await mk('bob'), wait = ms => a.waitForTimeout(ms); await pal(a, b)
  // The list of what's on the board reaches bob late, after ann has added the note. He sees it all the same.
  let held = 0; await b.route(/\/desks\/\d+\/blocks$/, async r => { const got = await r.fetch(); if (!held++) await wait(900); await r.fulfill({ response: got }) })
  const d = await desk(a, b, [{ type: 'note', config: { text: '# Together\nfirst line\nlast line' } }])
  const ea = a.locator('.block-note .page'), eb = b.locator('.block-note .page'); await ea.waitFor(); await eb.waitFor(); await wait(400)
  const lines = p => p.evaluate(() => [...document.querySelectorAll('.block-note .ln')].map(e => e.textContent)), both = async () => { await wait(1300); return [await lines(a), await lines(b)] }
  await a.locator('.block-note .ln').nth(1).click(); await a.keyboard.press('End'); await b.locator('.block-note .ln').nth(2).click(); await b.keyboard.press('End')
  // Both at once, on neighbouring lines.
  await Promise.all([a.keyboard.type(' and more from ann, at length', { delay: 35 }), b.keyboard.type(' while bob writes here', { delay: 45 })])
  let [x, y] = await both(); ok('both kept', x[1] === 'first line and more from ann, at length' && x[2] === 'last line while bob writes here', x); ok('same', x.join('|') === y.join('|'), y)
  await a.keyboard.press('Enter'); await a.keyboard.type('- [] new'); await b.keyboard.type('!'); [x, y] = await both(); ok('caret stayed', x.at(-1).endsWith('here!') && x[2] === 'new', x); ok('same 2', x.join('|') === y.join('|'), y)
  // The same line, different ends.
  await a.locator('.block-note .ln').nth(1).click(); await a.keyboard.press('Home'); await b.locator('.block-note .ln').nth(1).click(); await b.keyboard.press('End')
  await Promise.all([a.keyboard.type('AAAA ', { delay: 60 }), b.keyboard.type(' BBBB', { delay: 60 })]); [x, y] = await both(); ok('one line, two people', x[1].startsWith('AAAA first') && x[1].endsWith('length BBBB') && x[1] === y[1], [x[1], y[1]])
  await a.keyboard.press('Control+z'); [x, y] = await both(); ok('undo takes back only mine', !x[1].includes('AAAA') && x[1].includes('BBBB') && x[1] === y[1], x[1])
  const box = await b.locator('.block-note .todo').boundingBox(); await b.mouse.click(box.x + 12, box.y + 12); await wait(700); ok('tick seen', await a.locator('.block-note .todo.done').count() === 1)
  // Connection gone for a while.
  await b.context().setOffline(true); await b.locator('.block-note .ln').nth(3).click(); await b.keyboard.press('End'); await b.keyboard.type(' offline words'); await a.locator('.block-note .ln').nth(0).click(); await a.keyboard.press('End'); await a.keyboard.type(' again'); await wait(1500); await b.context().setOffline(false); await wait(5500); [x, y] = await both(); ok('after being offline', x[0] === 'Together again' && x[3].endsWith('offline words') && x.join('|') === y.join('|'), [x, y])
  await b.evaluate(async () => { const c = document.createElement('canvas'); c.width = 200; c.height = 120; c.getContext('2d').fillRect(0, 0, 200, 120); const f = await new Promise(r => c.toBlob(r)); const t = new DataTransfer(); t.items.add(new File([f], 'x.png', { type: 'image/png' })); document.querySelector('.block-note .page').dispatchEvent(new ClipboardEvent('paste', { clipboardData: t, bubbles: true, cancelable: true })) })
  await wait(2500); ok('picture on both', await a.evaluate(() => !!document.querySelector('.block-note .pic img')?.naturalWidth) && await b.evaluate(() => !!document.querySelector('.block-note .pic img')?.naturalWidth))
  await a.keyboard.press('Control+End'); await a.keyboard.type(' bye'); await wait(60); await a.reload(); await wait(1500); [x, y] = await both(); ok('nothing lost on closing', y.join('|').includes('bye'), y)
 
})
