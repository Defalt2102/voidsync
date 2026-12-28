/** The popup about importing from MyAnimeList: by itself after an update, from the admin panel, and connecting in it */
import { api, ok, run } from './lib.mjs'

run(async ({ mk, inApp, db, shot }) => {
  const a = await mk('mira'), b = await mk('jonas'), p = '.is-mal-news', c = b.context()
  db().exec("UPDATE users SET created = created - 5000, admin = username = 'mira'"); await a.waitForSelector('[aria-label=Admin]')
  // Before it's set up nobody hears of it, but an admin can look.
  await b.reload(); await b.waitForSelector('.empty'); await b.waitForTimeout(1200); ok('nothing before it works', await b.locator(p).count() === 0)
  await a.click('[aria-label=Admin]'); const part = a.locator('.admin-part:has(h3:text-is("MyAnimeList"))'); await part.locator('text=See the popup').click(); await a.waitForSelector(p); await a.waitForTimeout(700); await shot(a, 'popup'); await a.click(`${p} >> text=Not now`)
  ok('can’t be sent yet', await part.locator('text=Show it to everyone now').isDisabled())
  await api(a, 'PUT', '/admin/mal', { client: 'ab'.repeat(16) }); await part.locator('text=Turn off').waitFor()
  // Comes by itself with the next page, in both layouts, and once.
  await inApp(b); await b.waitForSelector(p); ok('by itself, in Application mode', true); await b.click(`${p} >> text=Not now`); await b.reload(); await b.waitForSelector('.app-mode'); await b.waitForTimeout(1800); ok('not again', await b.locator(p).count() === 0)
  await part.locator('text=Show it to everyone now').click(); await b.waitForSelector(p); ok('sent by an admin', await a.locator(p).count() === 0); await part.scrollIntoViewIfNeeded(); await shot(a, 'admin')
  await c.route(/^https:\/\/myanimelist\.net\//, r => r.fulfill({ contentType: 'text/html', body: '<a href="' + new URL(b.url()).origin + '/api/mal/callback?code=1&state=x">Allow</a>' })); await c.route('**/api/mal/callback?**', r => r.fulfill({ status: 303, headers: { location: '/mal.html?ready' } }))
  await c.route('**/api/mal/list', r => r.fulfill({ json: [{ id: 1, title: 'One', status: 'watching', episode: 4, at: 1e12 }] })); await c.route('https://graphql.anilist.co/**', r => r.fulfill({ json: { data: { Page: { media: [{ idMal: 1, id: 201, title: { english: 'Show 1' }, coverImage: { large: '' }, episodes: 12 }] } } } }))
  const [w] = await Promise.all([b.waitForEvent('popup'), b.click(`${p} >> text=Connect MyAnimeList`)]); await w.waitForSelector('text=Allow'); ok('stays while signing in', await b.locator(`${p} >> text=Cancel`).count() === 1); await w.click('text=Allow')
  await b.waitForSelector(`${p} >> text=1 show imported.`); await b.waitForTimeout(400); await shot(b, 'done'); await b.click(`${p} >> text=Open the watchlist`); await b.waitForSelector('.watchlist >> text=Show 1'); ok('imported, and the watchlist opens', await b.locator(p).count() === 0)
  await b.setViewportSize({ width: 390, height: 800 }); await b.reload(); await api(a, 'POST', '/admin/mal-news'); await b.waitForSelector(p); await b.waitForTimeout(700); const r = await b.locator(p).boundingBox(); ok('fits a phone', r.x >= 0 && r.x + r.width <= 390 && r.y >= 0 && r.y + r.height <= 800, r); await shot(b, 'phone')
}, {})
