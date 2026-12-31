/** The Anime Watchlist on a shared board: everyone sees their own list, and nothing is watched together, also where a board still has such a list. */
import { api, board, desk, ok, pal, run } from './lib.mjs'

run(async ({ mk, shot }) => {
  const a = await mk('mira'), b = await mk('zoe'), show = (title, state, episode) => ({ title, cover: '', total: 12, state, episode })
  await api(a, 'PUT', '/watchlist/101', show('Quiet Star', 'watching', 3)); await api(b, 'PUT', '/watchlist/102', show('Harbour Street', 'watching', 5)); await api(b, 'PUT', '/watchlist/103', show('Paper Moon', 'planned', 0))
  await desk(a, b, [{ type: 'watchlist', config: { shows: [{ id: 104, title: 'Everyone’s show', cover: '' }], tab: 'together' } }])
  const rows = p => p.locator('.block-watchlist article b').allTextContents()
  for (const p of [a, b]) await p.waitForSelector('.block-watchlist article')
  ok('everyone sees their own', (await rows(a)).join() === 'Quiet Star' && (await rows(b)).join() === 'Harbour Street', [await rows(a), await rows(b)])
  ok('nothing is there together', await a.locator('.block-watchlist >> text=/together|everyone/i').count() === 0)
  await b.click('.block-watchlist >> text=Planned'); await b.waitForSelector('.block-watchlist >> text=Paper Moon'); await a.waitForTimeout(400); ok('one person’s page stays theirs', (await rows(a)).join() === 'Quiet Star')
  await a.click('.block-watchlist [aria-label="I’ve seen episode 4"]'); await a.waitForSelector('.block-watchlist >> text=Episode 4 of 12'); await b.waitForTimeout(300); ok('and so does progress', !(await b.locator('.block-watchlist').textContent()).includes('Quiet Star')); await shot(a, 'own')
  await a.click('.block-watchlist article .cover'); await a.waitForSelector('.menu >> text=Take off the list'); ok('its menu is about your own list', await a.locator('.menu >> text=/everyone|my own/i').count() === 0)

  const c = await mk('lena'), d = await mk('jonas'); await pal(c, d)
  await api(c, 'PUT', '/watchlist/101', show('Quiet Star', 'watching', 3)); await api(d, 'PUT', '/watchlist/101', show('Quiet Star', 'watching', 7)); await board(c, [{ type: 'watchlist' }]); await c.waitForSelector('.watch-bar .avatar')
  const off = await c.evaluate(() => { const mid = e => { const r = e.getBoundingClientRect(); return r.y + r.height / 2 }, bar = document.querySelector('.watch-bar'); return mid(bar.querySelector('.avatar')) - mid(bar) })
  ok('a friend’s picture lies in the middle of the bar', Math.abs(off) < 0.6, off)
})
