/** The News block with a companion: headlines, subreddits through Google News, and where a click leads. */
import { board, ok, run } from './lib.mjs'

run(async ({ mk }) => {
  const a = await mk('mira'), one = a.locator('.block-news').first()
  await a.context().addInitScript(() => {
    const tell = d => window.postMessage({ ...d, v: 2 }, location.origin), hello = () => tell({ voidsync: 'ready', version: '1.12.0' })
    const item = (title, source) => `<item><title>${title} - ${source}</title><link>https://news.google.com/rss/articles/${title.length}</link><guid>${title}</guid><pubDate>${new Date().toUTCString()}</pubDate><source url="https://s">${source}</source></item>`
    window.opened = []; window.open = u => { window.opened.push(u); return null }
    addEventListener('message', ({ data: d }) => {
      if (d?.voidsync === 'hello') hello()
      if (d?.voidsync !== 'request2') return
      const q = d.url?.startsWith('https://news.google.com/rss/search?') && new URL(d.url).searchParams.get('q')
      tell({ voidsync: 'answer', id: d.id, ...(q ? { status: 200, type: 'application/xml', text: `<rss><channel>${/r\/Busy/.test(q) ? item('A post', 'Reddit') : /^Cats/.test(q) ? item('A headline', 'Paper') : ''}</channel></rss>` } : { status: 404, type: '', text: '' }) })
    })
    hello()
  })
  await board(a, [{ type: 'news', config: { topics: ['Cats'], subs: ['Busy', 'Gone'] } }, { type: 'news', x: 520, config: { topics: [], subs: ['Gone'] } }])
  await one.locator('.headline').nth(1).waitFor()
  ok('headlines and posts stand together', (await one.locator('.headline b').allTextContents()).sort().join() === 'A headline,A post')
  ok('it names the subreddit that has nothing', (await one.locator('.notice').textContent()).includes('r/Gone'))
  ok('also where that’s all there is', (await a.locator('.block-news').nth(1).locator('.state').textContent()).includes('r/Gone'))
  await one.locator('.headline', { hasText: 'A post' }).click()
  ok('a post opens in a window', (await a.evaluate(() => window.opened)).join() === 'https://news.google.com/rss/articles/6' && await a.locator('.viewer[open]').count() === 0, await a.evaluate(() => window.opened))
}, {})
