/** A video that keeps playing in the corner of Application mode: no link box or list, also after coming back */
import { api, ok, run } from './lib.mjs'

run(async ({ mk, inApp, shot }) => {
  const film = 'https://youtu.be/aqz-KE-bpKQ', a = await mk('mira'); await a.route(/youtube/, r => r.fulfill({ contentType: 'text/html', body: '<body style="background:#246">film' }))
  const room = await api(a, 'POST', '/rooms', { name: 'Cinema' })
  await api(a, 'PATCH', '/board', { upsert: [{ type: 'room', title: 'Alone', config: { room: null, solo: true, film, films: [film], play: true } }, { type: 'room', title: 'Together', config: { room: room.id } }, { type: 'note', title: 'Notes', config: {} }].map((b, i) => ({ id: 'b' + i, x: 20 + i * 500, y: 80, w: 480, h: 600, z: 1, ...b })), remove: [] }); await inApp(a)
  const row = i => a.locator(`[data-seat=b${i}] .row-btn`).click()
  await row(1); await a.fill('[aria-label="Video link"]', film); await a.keyboard.press('Enter'); await a.waitForSelector('.pane.is-open iframe')
  for (const [i, name] of [[0, 'alone'], [1, 'together']]) {
    await row(i); await a.waitForSelector('.pane.is-open iframe'); await a.evaluate(() => { document.querySelector('.pane.is-open iframe').marked = 1 }); await row(2); await a.waitForSelector(`.is-corner[data-block=b${i}] iframe`); await a.waitForTimeout(500)
    const m = await a.evaluate(i => { const p = document.querySelector(`.is-corner[data-block=b${i}]`), f = p.querySelector('iframe'), r = f.getBoundingClientRect(), b = p.querySelector('.block-body').getBoundingClientRect(); return { same: f.marked === 1, w: r.width / b.width, h: r.height / b.height, more: [...p.querySelectorAll('.block-body :is(form, input:not([type=range]), ol)')].filter(e => e.checkVisibility()).length } }, i)
    // The shared one keeps its own play and volume buttons below the picture.
    ok(`${name}: no link box, and it plays on`, m.same && m.w > .98 && (i === 1 || m.h > .98) && !m.more, m); await shot(a, name)
  }
  // Moved and sized like a pinned chat, without the film starting over.
  const box = async i => { await a.waitForTimeout(800); return a.locator(`.is-corner[data-block=b${i}]`).boundingBox() }, near = (x, y) => Math.abs(x - y) < 2, pull = async (from, to) => { await a.mouse.move(...from); await a.mouse.down(); await a.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 4 }); await a.mouse.move(...to, { steps: 4 }); await a.waitForTimeout(120); await a.mouse.up() }
  const was = await box(1), other = await box(0); await pull([was.x + 60, was.y + 18], [360, 218]); const now = await box(1); ok('dragged, also over the sidebar', near(now.x, 300) && near(now.y, 200) && near(now.w ?? now.width, was.width) && near((await box(0)).y, other.y), [was, now])
  ok('on top there', await a.evaluate(({ x, y }) => !!document.elementFromPoint(x + 20, y + 20)?.closest('.is-corner[data-block=b1]'), now)); await shot(a, 'moved')
  await pull([now.x + now.width, now.y + now.height], [now.x + now.width + 160, now.y + now.height + 90]); const large = await box(1); ok('sized at its corner', near(large.width, now.width + 160) && near(large.height, now.height + 90) && near(large.x, now.x), [now, large])
  await pull([large.x, large.y + 80], [large.x + 2000, large.y + 80]); const slim = await box(1); ok('not too small, and the other side stays', near(slim.width, 240) && near(slim.x + slim.width, large.x + large.width), slim)
  await pull([slim.x + 60, slim.y + 18], [70, 30]); const edge = await box(1); ok('settles at the edges', near(edge.x, 12) && near(edge.y, 12), edge)
  await a.locator('.is-corner[data-block=b1] .block-head').focus(); await a.keyboard.press('ArrowRight'); ok('arrow keys move it', near((await box(1)).x, 36)); ok('the film went on', await a.evaluate(() => document.querySelector('.is-corner[data-block=b1] iframe').marked === 1))
  await pull([96, 30], [560, 318]); const last = await box(1); await row(1); await a.waitForTimeout(500); const open = await a.evaluate(() => { const p = document.querySelector('.pane.is-open').getBoundingClientRect(), m = document.querySelector('.app-main').getBoundingClientRect(); return [p.x - m.x, p.y - m.y, p.width - m.width, p.height - m.height] }); ok('fills the window when open', open.every(n => Math.abs(n) < 1), open)
  await row(2); await a.waitForSelector('.is-corner[data-block=b1]'); ok('and goes back to its place', near((await box(1)).x, last.x) && near((await box(1)).y, last.y) && near((await box(1)).width, 240), [last, await box(1)])
  await a.click('.is-corner[data-block=b0] [aria-label="Open it again"]'); await a.waitForTimeout(400); ok('link and list are back when open', await a.isVisible('.pane.is-open .player form') && await a.isVisible('.pane.is-open .player ol') && await a.evaluate(() => document.querySelector('.pane.is-open iframe').marked === 1))
})
