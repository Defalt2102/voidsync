/** Importing from MyAnimeList: from the block's settings through the small window to the list. MyAnimeList and AniList are played here */
import { api, ok, run } from './lib.mjs'

run(async ({ mk, db, shot, B }) => {
  const a = await mk('mira', [{ type: 'watchlist' }]), c = a.context(), asked = []
  await a.hover('.block-watchlist'); await a.click('.block-watchlist [aria-label="Block settings"]'); await a.waitForSelector('.mal >> text=has to set it up first'); ok('says who sets it up', true)
  db().prepare('UPDATE users SET admin = 1').run(); await a.waitForSelector('.mal >> text=Open the admin panel'); await a.click('.mal >> text=Open the admin panel'); await a.waitForSelector('text=myanimelist.net/apiconfig'); await a.waitForSelector(`text=${B}/api/mal/callback`); ok('says which address', true)
  await a.fill('[aria-label="Client ID of your MyAnimeList app"]', 'ab'.repeat(16)); await a.keyboard.press('Enter'); await a.waitForSelector('text=People can import their list'); await a.locator('text=People can import their list').scrollIntoViewIfNeeded(); await shot(a, 'admin'); await a.keyboard.press('Escape')
  await api(a, 'PUT', '/watchlist/101', { title: 'Further here', cover: '', total: 12, state: 'watching', episode: 9 })
  let answer = 'ready'
  await c.route(/^https:\/\/myanimelist\.net\//, r => { asked.push(r.request().url()); return r.fulfill({ contentType: 'text/html', body: `<title>MyAnimeList</title><a href="${B}/api/mal/callback?${answer === 'ready' ? 'code=1&' : ''}state=x">Allow</a>` }) })
  await c.route('**/api/mal/callback?**', r => r.fulfill({ status: 303, headers: { location: `/mal.html?${answer}` } }))
  await c.route('**/api/mal/list', r => r.fulfill({ json: [[1, 'One', 'watching', 4], [2, 'Two', 'completed', 24], [3, 'Three', 'plan_to_watch', 0], [4, 'Four', 'dropped', 2], [5, 'Five', 'watching', 3], [6, 'Lost one', 'on_hold', 1]].map(([id, title, status, episode]) => ({ id, title, status, episode, at: 1e12 + id })) }))
  await c.route('https://graphql.anilist.co/**', r => { const { ids } = r.request().postDataJSON().variables; return r.fulfill({ json: { data: { Page: { media: ids.filter(i => i !== 6).map(i => ({ idMal: i, id: i === 5 ? 101 : 200 + i, title: { english: `Show ${i}` }, coverImage: { large: '' }, episodes: i === 2 ? 24 : 12 })) } } } }) })
  const sign = async () => { const [w] = await Promise.all([a.waitForEvent('popup'), a.click('.mal >> text=Import from MyAnimeList')]); await w.waitForSelector('text=Allow'); return w }
  let w = await sign(); const q = new URL(asked[0]).searchParams; ok('asks MyAnimeList the right way', q.get('client_id') === 'ab'.repeat(16) && q.get('code_challenge_method') === 'plain' && q.get('code_challenge').length >= 43 && q.get('redirect_uri') === `${B}/api/mal/callback`, asked); ok('waits', await a.locator('.mal >> text=Cancel').count() === 1)
  const shut = w.waitForEvent('close', { timeout: 5000 }).then(() => true, () => false); await w.click('text=Allow'); await a.waitForSelector('.mal >> text=3 shows imported', { timeout: 3000 }).catch(() => {}); const said = await a.locator('.mal').innerText()
  ok('says what came of it', /3 shows imported\. 1 show was already as far here\. 1 dropped show left out\. Not found: Lost one\./.test(said), said); ok('the window closes', await shut); await shot(a, 'done')
  const { items } = await api(a, 'GET', '/watchlist'); ok('on the list', JSON.stringify(items.map(i => [i.id, i.state, i.episode]).sort()) === JSON.stringify([[101, 'watching', 9], [201, 'watching', 4], [202, 'finished', 24], [203, 'planned', 0]]), items)
  answer = 'cancelled'; w = await sign(); await w.click('text=Allow'); await a.waitForSelector('.mal >> text=You didn’t let VoidSync read'); ok('says when it was turned down', true)
  await a.keyboard.press('Escape'); await a.waitForSelector('text=Show 1'); ok('shown live', true)
}, {})
