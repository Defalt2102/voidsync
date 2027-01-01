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
  const own = a.getByLabel('Search watching')
  await own.fill('zzz'); await a.waitForSelector('.block-watchlist >> text=Nothing here goes by that name.'); await a.waitForSelector('.block-watchlist article', { state: 'detached' })
  await own.fill('quiet'); await a.waitForSelector('.block-watchlist article'); ok('each page has a search of its own', (await rows(a)).join() === 'Quiet Star' && await b.getByLabel('Search planned').inputValue() === ''); await shot(a, 'find'); await own.fill('')
  await a.click('.block-watchlist article [aria-label="Take off the list"]'); await a.waitForSelector('.block-watchlist .show-add'); await a.click('text=Undo'); await a.waitForSelector('.block-watchlist >> text=Episode 4 of 12'); ok('the bin takes a show off, and Undo brings it back', (await rows(a)).join() === 'Quiet Star')
  await a.click('.block-watchlist article .cover'); await a.waitForSelector('.menu >> text=Take off the list'); ok('its menu is about your own list', await a.locator('.menu >> text=/everyone|my own/i').count() === 0)

  const c = await mk('lena'), d = await mk('jonas'); await pal(c, d)
  await api(c, 'PUT', '/watchlist/101', show('Quiet Star', 'watching', 3)); await api(d, 'PUT', '/watchlist/101', show('Quiet Star', 'watching', 7)); await board(c, [{ type: 'watchlist' }]); await c.waitForSelector('.watch-track button')
  ok('a friend is a dot that names them', await c.locator('.watch-track button').getAttribute('aria-label') === 'jonas: episode 7' && await c.locator('.watch-track button i').count() === 1)

  await c.click('.block-watchlist >> text=Season'); const find = c.locator('.season input'), season = c.locator('.season'); await season.locator('article:not(.ghost)').first().waitFor()
  await season.locator('[aria-label="Show"]').selectOption('films'); await find.fill('paper'); await season.locator('text=Paper Satellites').waitFor()
  ok('a search goes over all anime, whatever is picked', await season.locator('article').count() === 1 && await season.locator('[aria-label="Season after"]').isDisabled() && await season.locator('[aria-label="Show"]').isDisabled())
  await find.fill('zzz'); await season.locator('text=Nothing goes by that name.').waitFor(); await find.fill(''); await season.locator('text=The Tea Shop at Pier 9').waitFor({ state: 'detached' })
  ok('and the season is back after it', await season.locator('[aria-label="Season after"]').isEnabled() && await season.locator('article').count() === 1)
  await season.locator('article .cover').click(); await season.locator('article.on').waitFor()
  const mine = (await api(c, 'GET', '/watchlist')), saved = (mine.items ?? mine).find(i => i.title !== 'Quiet Star')
  await api(c, 'PUT', `/watchlist/${saved.id}`, { ...saved, state: 'finished' }); await season.locator('article.done .cover[aria-label^="Finished"]').waitFor()
  ok('a finished show is marked', await season.locator('article.done .bell svg.lucide-check').count() === 1); await c.mouse.move(900, 600); await c.waitForTimeout(700); await shot(c, 'done')
})
