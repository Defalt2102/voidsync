// Pictures leave the browser as files, whole ones and not their small copies. The browser adds the file by itself, so this looks at what it added.
import { api, ART, board, mid, ok, pal, picture, run } from './lib.mjs'

run(async ({ mk, shot }) => {
  const a = await mk('mira'), b = await mk('zoe'); await pal(a, b); await api(a, 'POST', '/conversations', { type: 'dm', userId: b.uid })
  await board(a, [{ type: 'gallery', w: 420, h: 420 }, { type: 'gallery', x: 460, w: 420, h: 420, config: { layout: 'free' } }, { ...ART, x: 900, w: 420, h: 420 }, { type: 'chat', x: 20, y: 520, w: 420, h: 340 }, { type: 'radio', x: 460, y: 520, w: 420, h: 340 }])
  const row = '[data-block=b0] .pics li', free = '[data-block=b1] [data-pic]'
  await a.setInputFiles('[data-block=b0] input[type=file]', picture(1, 1600, 1200)); await a.waitForSelector(`${row} img`)
  await a.setInputFiles('[data-block=b1] input[type=file]', picture(2, 1600, 1200)); await a.waitForSelector(`${free} img`); await a.waitForSelector('[data-block=b2] .tile img'); await a.waitForTimeout(800)
  await a.evaluate(() => { window.seen = null; addEventListener('dragstart', e => { const i = e.target.closest('li, .tile, img'), img = i.matches('img') ? i : i.querySelector('img'); const seen = window.seen = { types: [...e.dataTransfer.types], src: img.currentSrc, wide: img.naturalWidth }; setTimeout(() => { seen.given = e.defaultPrevented }) }, true) })
  const lift = async s => { const [x, y] = await mid(a.locator(s).first()); await a.mouse.move(x, y); await a.waitForTimeout(500); await a.mouse.down(); await a.mouse.move(x + 6, y + 6, { steps: 3 }); await a.waitForTimeout(80); return [x, y] }
  const over = () => a.locator('.carried, [data-grab], [data-out], .drop-here, .gallery.over').count()
  for (const [what, s, wide] of [['rows', row, 1600], ['free layout', free, 1600], ['a feed', '[data-block=b2] .tile', 1]]) {
    await a.evaluate(() => { window.seen = null }); await lift(s); const seen = await a.evaluate(() => window.seen)
    ok(`${what}: a file is on the drag`, seen?.types.includes('Files') && !seen.given, seen); ok(`${what}: the whole picture`, seen?.wide >= wide && !/\/small\//.test(seen.src), seen)
    await a.keyboard.press('Escape'); await a.mouse.up(); await a.waitForTimeout(200); ok(`${what}: nothing stays when it's given up`, !await over(), await over())
  }
  // Passing by loads nothing: whole pictures would hold up everything else.
  await a.mouse.move(5, 5); await a.waitForTimeout(4300); const asked = []; a.on('request', r => { if (/\/files\/[0-9a-f]{32}$/.test(r.url())) asked.push(r.url()) })
  await a.evaluate(() => { window.big = 0; new MutationObserver(l => { for (const m of l) if (/files\/[0-9a-f]{32}$/.test(m.target.src)) window.big++ }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['src'] }) })
  const [px, py] = await mid(a.locator(row).first()); await a.mouse.move(px - 20, py); await a.mouse.move(px + 20, py, { steps: 5 }); await a.mouse.move(5, 5); await a.waitForTimeout(700)
  ok('passing over one loads nothing', !asked.length && !await a.evaluate(() => window.big), asked)
  // The free layout moves pictures with the same drag.
  const place = () => a.locator(free).first().evaluate(e => e.style.transform)
  const before = await place(), [x, y] = await lift(free); await a.mouse.move(x + 60, y + 40, { steps: 6 }); await a.waitForTimeout(80); const during = await place(); await a.mouse.up(); await a.waitForTimeout(500)
  ok('free: it follows the pointer', during !== before, during); ok('free: it stays where it was let go', await place() !== before && !await over(), [before, await place()]); const kept = await place()
  await a.reload(); await a.waitForSelector(`${free} img`); await a.waitForTimeout(700); ok('free: and is still there later', await place() === kept, [kept, await place()])
  await lift(free); await a.mouse.move(700, 460, { steps: 3 }); await a.mouse.move(620, 700, { steps: 5 }); await a.mouse.move(622, 701); await a.waitForTimeout(100); await shot(a, 'out')
  ok('free: the radio takes no pictures', !await a.locator('.radio .drop-here, .radio.over').count()); ok('free: outside its gallery it shows at the pointer', await a.locator('.carried img').count() === 1)
  await a.mouse.move(...await mid(a.locator(row).first()), { steps: 6 }); await a.waitForTimeout(80); await a.mouse.up(); await a.waitForFunction(s => document.querySelectorAll(s).length === 2, row); ok('free: into another gallery', await place() === kept && !await over())
  await lift(free); const [cx, cy] = await mid(a.locator('.chat-row').first()); await a.mouse.move(cx, cy, { steps: 6 }); await a.mouse.move(cx + 2, cy); await a.waitForTimeout(80); ok('free: a chat in the list says that it takes it', await a.locator('.chat-row.taking').count() === 1); await a.mouse.up()
  await a.waitForSelector('.compose img'); ok('free: into a chat of the list', !await over())
})
