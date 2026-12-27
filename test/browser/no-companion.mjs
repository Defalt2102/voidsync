/** Artworks sent in a chat, on a phone: their website refuses, so they come through the server. Feeds don't. */
import { api, ok, pal, picture, run } from './lib.mjs'

run(async ({ mk, shot }) => {
  const a = await mk('mira'), b = await mk('zoe', [], { viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true }); await pal(a, b)
  const asked = [], direct = []; let dead = false
  await b.context().route(/^https:\/\/(cdn\.donmai\.us|img\d\.gelbooru\.com|i\.pximg\.net)\//, r => { direct.push(r.request().url()); return r.fulfill({ status: 403, body: 'no' }) })
  await b.context().route('**/api/relay?**', r => { asked.push(new URL(r.request().url()).searchParams.get('u')); return dead ? r.fulfill({ status: 502, body: '{}' }) : r.fulfill({ contentType: 'image/png', body: picture(asked.length).buffer }) })
  const { id } = await api(a, 'POST', '/conversations', { type: 'dm', userId: b.uid })
  const art = (i, host = 'cdn.donmai.us') => ({ key: `danbooru:${i}`, source: 'danbooru', title: `Star ${i}`, artist: 'orbit', artistKey: 'orbit', createdAt: '2026-12-01T00:00:00.000Z', tags: ['star'], thumb: `https://${host}/360x360/${i}.jpg`, full: `https://${host}/original/${i}.jpg`, w: 400, h: 300, url: `https://danbooru.donmai.us/posts/${i}` })
  const send = attachment => api(a, 'POST', `/conversations/${id}/messages`, { attachment })
  const sent = [await send({ stack: [1, 2, 3, 4, 5].map(i => ({ art: art(i) })) }), await send({ art: art(7) })]; ok('sent', sent.every(m => m?.id), sent)
  await b.reload(); await b.click('[aria-label^=Chats]'); await b.click('.chat-row'); await b.waitForSelector('.piece')
  const there = () => b.evaluate(() => [...document.querySelectorAll('.piece img, .shared.post img')].filter(i => i.complete && i.naturalWidth > 1).length)
  await b.waitForFunction(() => [...document.querySelectorAll('.piece img, .shared.post img')].filter(i => i.complete && i.naturalWidth > 1).length === 6).catch(() => {})
  ok('all six are there', await there() === 6, [await there(), asked, direct]); ok('tried directly first', direct.length > 0); await shot(b, 'phone')
  await b.locator('.piece .open').first().click(); await b.waitForSelector('dialog.lightbox[open] img'); await b.waitForFunction(() => document.querySelector('dialog.lightbox[open] img').naturalWidth > 1).catch(() => {})
  ok('and large', asked.some(u => u.includes('/original/')), asked); await shot(b, 'large')
  // Opened, the site's copy gives way to the original. Its ending has to be found out: here it's the second one tried.
  const hash = 'ab'.repeat(16), copy = { ...art(9), full: `https://cdn.donmai.us/sample/ab/ab/sample-${hash}.jpg` }, want = `https://cdn.donmai.us/original/ab/ab/${hash}.png`
  await b.context().route(u => u.pathname === '/api/relay' && u.searchParams.get('u').endsWith(`${hash}.jpg`) && u.searchParams.get('u').includes('/original/'), r => r.fulfill({ status: 502, body: '{}' }))
  await b.click('dialog.lightbox [aria-label=Close]'); await send({ art: copy }); await b.locator('.shared.post img').last().waitFor(); await b.waitForTimeout(500)
  await b.locator('.shared.post .pic').last().click(); const shown = () => b.evaluate(() => { const i = document.querySelector('dialog.lightbox[open] img'); return i && new URL(i.src).searchParams.get('u') })
  await b.waitForFunction(u => new URL(document.querySelector('dialog.lightbox[open] img')?.src || location).searchParams.get('u') === u, want, { timeout: 8000 }).catch(() => {}); ok('opens the original', await shown() === want, [await shown(), asked.slice(-4)])
  await b.click('dialog.lightbox [aria-label=Close]')
  // When the server doesn't get through either, it says so, and nothing lies on top of it.
  dead = true; await b.reload(); await b.waitForTimeout(400); if (!await b.locator('.thread').count()) { await b.click('[aria-label^=Chats]'); await b.click('.chat-row') }
  await b.waitForSelector('text=This picture didn’t load'); ok('no star over the words', !await b.locator('.piece .save').count()); await shot(b, 'failed')
}, {})
