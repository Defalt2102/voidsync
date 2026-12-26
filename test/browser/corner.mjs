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
  await a.click('.is-corner[data-block=b0] [aria-label="Open it again"]'); await a.waitForTimeout(400); ok('link and list are back when open', await a.isVisible('.pane.is-open .player form') && await a.isVisible('.pane.is-open .player ol') && await a.evaluate(() => document.querySelector('.pane.is-open iframe').marked === 1))
})
