import assert from 'node:assert/strict'
import { afterEach, mock, test } from 'node:test'
import { danbooruImage, pixivImage } from '../server/image.ts'
import * as danbooru from '../sources/danbooru.ts'
import { parseNews } from '../sources/news.ts'
import { parseHolodex, parseYoutube } from '../sources/streams.ts'
import { keys } from '../sources/keys.ts'
import { parseEmbed, parseTweets, tweets } from '../sources/twitter.ts'
import * as pixiv from '../sources/pixiv.ts'

afterEach(() => mock.restoreAll())
const answer = (fn: (url: string) => unknown) =>
  mock.method(globalThis, 'fetch', async (u: string | URL) => {
    const body = fn(String(u))
    return body instanceof Response ? body : new Response(typeof body === 'string' ? body : JSON.stringify(body))
  })

const post = (id: number, rating = 'g', tags = 'moon') => ({
  id, rating, created_at: `2026-01-0${id}T00:00:00Z`, file_ext: 'jpg', image_width: 800, image_height: 1200,
  file_url: 'https://cdn.donmai.us/o.jpg', large_file_url: 'https://cdn.donmai.us/l.jpg',
  tag_string_artist: 'some_artist', tag_string_character: 'gawr_gura', tag_string_copyright: 'hololive', tag_string_general: tags,
  media_asset: { variants: [{ type: '720x720', url: 'https://cdn.donmai.us/720.webp' }] },
})

test('danbooru merges tags, drops duplicates, ratings and hidden tags', async () => {
  answer(u => (u.includes('tags=a&') ? [post(1), post(3, 'e'), post(4, 's')] : [post(1), post(2), post(5, 'g', 'spiders'), { id: 9, rating: 'g' }]))
  const r = await danbooru.posts({ queries: ['a', 'b'], hide: ['spiders'], sensitive: false, explicit: false, page: 1 })
  assert.deepEqual(r.items.map(i => i.key), ['danbooru:2', 'danbooru:1'])
  assert.equal(r.items[0].title, 'gawr gura')
  const s = await danbooru.posts({ queries: ['a', 'b'], hide: [], sensitive: true, explicit: false, page: 1 })
  assert.ok(s.items.some(i => i.key === 'danbooru:4'))
  assert.ok(!s.items.some(i => i.key === 'danbooru:3'))
})

test('one failing tag does not empty the feed, all failing does', async () => {
  answer(u => (u.includes('tags=bad') ? new Response('', { status: 500 }) : [post(1)]))
  const r = await danbooru.posts({ queries: ['fine', 'bad1'], hide: [], sensitive: false, explicit: false, page: 1 })
  assert.equal(r.items.length, 1)
  assert.match(r.notice!, /bad1/)
  await assert.rejects(danbooru.posts({ queries: ['bad2'], hide: [], sensitive: false, explicit: false, page: 1 }), /HTTP 500/)
})

test('pixiv rebuilds uncropped images and only proxies pixiv', async () => {
  const { thumb, full } = pixiv.images('https://i.pximg.net/c/250x250_80_a2/custom-thumb/img/2026/01/02/03/04/05/123_p0_custom1200.jpg')
  assert.match(decodeURIComponent(thumb), /540x540_70\/img-master\/img\/2026\/01\/02\/03\/04\/05\/123_p0_master1200\.jpg$/)
  assert.match(decodeURIComponent(full), /pximg\.net\/img-master\/img\/2026/)
  for (const u of ['http://127.0.0.1/', 'https://i.pximg.net.evil.com/x', 'https://a@i.pximg.net/x', 'nope']) await assert.rejects(pixivImage(u))
})

test('pixiv filters restricted and AI works', async () => {
  const w = (id: string, x: object = {}) => ({ id, title: 't', url: 'https://i.pximg.net/c/250x250_80_a2/img-master/img/2026/01/02/03/04/05/1_p0_square1200.jpg', userName: 'n', userId: '7', width: 1, height: 1, tags: [], createDate: '2026-01-01T00:00:00+09:00', xRestrict: 0, aiType: 1, ...x })
  answer(() => ({ error: false, body: { illustManga: { data: [w('1'), w('2', { xRestrict: 1 }), w('3', { aiType: 2 }), { isAdContainer: true }], lastPage: 3 } } }))
  const r = await pixiv.byTags(['moon'], { page: 1, sensitive: false, ai: false })
  assert.deepEqual(r.items.map(i => i.key), ['pixiv:1'])
  assert.equal(r.next, 2)
})

test('news reads RSS and Atom, and drops unsafe links', () => {
  const rss = parseNews(`<rss><channel><item><title>Big &amp; bold - Paper</title><link>https://n.example/1</link><guid>1</guid><pubDate>Mon, 05 Jan 2026 10:00:00 GMT</pubDate><source url="https://p">Paper</source></item><item><title>x</title><link>javascript:alert(1)</link></item></channel></rss>`, 'Google News')
  assert.deepEqual(rss, [{ id: '1', title: 'Big & bold', url: 'https://n.example/1', source: 'Paper', createdAt: '2026-01-05T10:00:00.000Z' }])
  const atom = parseNews(`<feed><entry><id>t3_1</id><title>Post</title><link href="https://www.reddit.com/r/x/1"/><published>2026-01-05T10:00:00+00:00</published></entry></feed>`, 'r/x')
  assert.equal(atom[0].url, 'https://www.reddit.com/r/x/1')
})

test('youtube, holodex and X answers are understood', () => {
  const yt = parseYoutube(`<feed><entry><yt:videoId>abc</yt:videoId><yt:channelId>UC1</yt:channelId><title>Hi</title><author><name>Chan</name></author><published>2026-01-05T10:00:00+00:00</published></entry></feed>`)
  assert.deepEqual([yt[0].id, yt[0].channel, yt[0].status], ['abc', 'Chan', 'video'])
  const h = parseHolodex([{ id: 'v', title: 't', status: 'live', start_actual: '2026-01-05T10:00:00Z', live_viewers: 5, channel: { id: 'UC1', name: '名', english_name: 'Name' } }])
  assert.deepEqual([h[0].channel, h[0].viewers], ['Name', 5])
  const x = parseTweets({ data: [{ id: '1', author_id: 'u', text: 'a &amp; b https://t.co/abc', created_at: '2026-01-05T10:00:00Z', attachments: { media_keys: ['m'] } }], includes: { users: [{ id: 'u', username: 'h', name: 'H' }], media: [{ media_key: 'm', url: 'https://pbs.twimg.com/1.jpg' }] } })
  assert.deepEqual([x[0].text, x[0].media.length, x[0].url], ['a & b', 1, 'https://x.com/h/status/1'])
})

test('explicit posts need the switch, and never include minors', async () => {
  const long = Array.from({ length: 80 }, (_, i) => `t${i}`).join(' ')
  answer(() => [post(1), post(2, 'q'), post(3, 'e'), post(4, 'e', `${long} loli`), post(5, 's', 'child'), post(6, 'e', `${long} spiders`)])
  const run = (o: object) => danbooru.posts({ queries: ['x'], hide: ['spiders'], sensitive: true, explicit: false, page: 1, ...o }).then(r => r.items.map(i => i.key.slice(9)).sort().join())
  assert.equal(await run({}), '1')
  assert.equal(await run({ explicit: true }), '1,2,3')
})

test('danbooru images are only fetched from its image host', async () => {
  const f = answer(() => new Response('x', { headers: { 'content-type': 'image/webp' } }))
  assert.equal((await danbooruImage('https://cdn.donmai.us/720x720/a.webp')).type, 'image/webp')
  for (const u of ['http://cdn.donmai.us/a', 'https://cdn.donmai.us.evil.com/a', 'http://127.0.0.1/']) await assert.rejects(danbooruImage(u))
  assert.equal(f.mock.callCount(), 1)
})

test('news: reddit posts bring their text and picture', () => {
  const [r] = parseNews(`<feed><entry><id>1</id><title>T</title><link href="https://www.reddit.com/r/a/1"/><content type="html">&lt;p&gt;Hi &lt;img src="https://preview.redd.it/a.jpg?x=1&amp;amp;y=2"&gt;&lt;/p&gt;</content></entry></feed>`, 'r/a')
  assert.match(r.html!, /^<p>Hi/)
  assert.equal(r.image, 'https://preview.redd.it/a.jpg?x=1&y=2')
})

test('x embeds: posts are read, and a limit stops further requests', async () => {
  const page = (t: object[]) => `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { timeline: { entries: t.map(tweet => ({ content: { tweet } })) } } } })}</script>`
  const t = { id_str: '5', full_text: 'Hi &amp; bye https://t.co/abc', created_at: 'Mon Dec 21 10:00:00 +0000 2026', user: { screen_name: 'ab', name: 'A' }, entities: { media: [{ media_url_https: 'https://pbs.twimg.com/a.jpg' }] }, favorite_count: 3, retweet_count: 1 }
  assert.deepEqual(parseEmbed(page([t, { ...t, id_str: '6', retweeted_status: {} }]))[0], { id: '5', handle: 'ab', name: 'A', avatar: undefined, text: 'Hi & bye', createdAt: '2026-12-21T10:00:00.000Z', media: ['https://pbs.twimg.com/a.jpg'], url: 'https://x.com/ab/status/5', likes: 3, reposts: 1 })
  assert.equal((await tweets(['ab'])).mode, 'embed')
  keys.embeds = true
  const f = answer(() => new Response('', { status: 429 }))
  await assert.rejects(tweets(['ab']), /limiting requests/)
  await assert.rejects(tweets(['cd']), /limiting requests/)
  assert.equal(f.mock.callCount(), 1)
  keys.embeds = false
})
