/** Friend activity: the Animes tab, with what a friend ticked off but nothing of an import */
import { api, board, ok, pal, run } from './lib.mjs'

run(async ({ mk, shot }) => {
  const a = await mk('mira'), b = await mk('zoe'); await pal(a, b); await api(b, 'PUT', '/activity/shares', { shares: ['anime', 'watched'] })
  const show = { title: 'Frieren: Beyond Journey’s End', cover: '/api/demo/art/1', total: 28, state: 'watching', episode: 5 }
  await api(b, 'POST', '/watchlist/import', { items: [{ ...show, id: 9, title: 'Imported', at: 1 }] })
  await api(b, 'POST', '/activity/watched', { url: 'https://youtu.be/abcdefghijk', title: 'A video' })
  await board(a, [{ type: 'activity', w: 360 }]); const said = a.locator('.activity article')
  await api(b, 'PUT', '/watchlist/7', show); await a.locator('text=watched episode 5 of').waitFor()
  await api(b, 'PUT', '/watchlist/7', { ...show, episode: 6 }); await a.locator('text=watched episode 6 of').waitFor(); ok('one line for each show', await said.count() === 2)
  await a.click('.activity [role=radio] >> text=Animes'); await a.waitForTimeout(500)
  ok('only anime there, and nothing imported', await said.count() === 1 && !await a.locator('text=Imported').count())
  const fits = await a.locator('.activity .segmented').evaluate(e => e.scrollWidth <= e.clientWidth && [...e.children].every(c => c.scrollWidth <= c.clientWidth))
  ok('the tabs fit a narrow block', fits); await shot(a, 'animes')
})
