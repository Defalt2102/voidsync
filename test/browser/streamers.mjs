/** Friend activity: a Twitch channel shows its banner, or else its picture on a gradient of that picture's colours */
import { api, board, ok, pal, picture, run } from './lib.mjs'

await run(async ({ mk, shot }) => {
  const a = await mk('mira'), b = await mk('zoe'), asked = []; await pal(a, b); await api(b, 'PUT', '/activity/shares', { shares: ['watched'] })
  const cdn = 'https://static-cdn.jtvnw.net/jtv_user_pictures/'
  await a.context().route('https://api.ivr.fi/**', r => { asked.push(r.request().url()); return r.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, json: [{ login: 'withbanner', logo: `${cdn}1-profile_image-600x600.png`, banner: `${cdn}1-profile_banner-480.png` }, { login: 'without', logo: `${cdn}2-profile_image-600x600.png`, banner: null }] }) })
  await a.context().route('https://static-cdn.jtvnw.net/**', r => r.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'image/png', body: picture(r.request().url().includes('/1-') ? 3 : 6, 200, 200).buffer }))
  for (const [n, u] of [['withbanner', 'https://www.twitch.tv/withbanner'], ['without', 'https://www.twitch.tv/without'], ['nobody', 'https://twitch.tv/nobodyknows'], ['past stream', 'https://www.twitch.tv/videos/123']]) await api(b, 'POST', '/activity/watched', { url: u, title: `${n} on Twitch` })
  await board(a, [{ type: 'activity' }]); const clip = t => a.locator('.clip', { hasText: t }).locator('> span')
  await clip('withbanner').locator('img[src*=banner]').waitFor(); ok('the banner', true)
  await a.waitForFunction(() => document.querySelector('.clip .channel')?.style.background.includes('gradient')); ok('the picture on its own colours', await clip('without').locator('img').count() === 1, await clip('without').innerHTML())
  ok('otherwise the play sign', await clip('nobody').locator('svg').count() === 1 && await clip('past stream').locator('svg').count() === 1)
  ok('one request for all of them', asked.length === 1 && /login=[a-z]+,[a-z]+,[a-z]+$/.test(asked[0]), asked); await shot(a, 'block')
  await a.reload(); await clip('withbanner').locator('img[src*=banner]').waitFor(); ok('kept for next time', asked.every((u, i) => !i || !u.includes('withbanner')), asked)
})
