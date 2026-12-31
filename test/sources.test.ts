import assert from 'node:assert/strict'
import { afterEach, mock, test } from 'node:test'
import { danbooruImage, pixivImage } from '../server/image.ts'
import * as danbooru from '../sources/danbooru.ts'
import { createFeeds } from '../sources/index.ts'
import { keys } from '../sources/keys.ts'
import { news, parseNews } from '../sources/news.ts'
import { parseHolodex, parseKick, parseTwitch, parseYoutube, parseYoutubeLive, streams } from '../sources/streams.ts'
import { parseTweets } from '../sources/twitter.ts'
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

test('danbooru trending keeps its order and asks for the allowed ratings', async () => {
  const asked: string[] = []
  answer(u => { asked.push(new URL(u).searchParams.get('tags')!); return [post(1), post(3), post(2, 's')] })
  const run = (o: object) => danbooru.posts({ trend: 'now', queries: ['ignored'], hide: [], sensitive: false, explicit: false, page: 1, ...o })
  assert.deepEqual((await run({})).items.map(i => i.key), ['danbooru:1', 'danbooru:3'])
  assert.deepEqual((await run({ trend: 'week', sensitive: true })).items.map(i => i.key), ['danbooru:1', 'danbooru:3', 'danbooru:2'])
  assert.deepEqual(asked, ['order:rank rating:g', 'order:score age:<1w rating:g,s'])
})

test('a key danbooru refuses does not empty the feed', async () => {
  Object.assign(keys, { danbooruLogin: 'me', danbooruKey: 'old' })
  try {
    const asked: string[] = []
    answer(u => { asked.push(u); return u.includes('api_key=old') ? new Response('{}', { status: 401 }) : [post(1)] })
    const run = (q: string) => danbooru.posts({ queries: [q], hide: [], sensitive: false, explicit: false, page: 1 })
    const r = await run('k1')
    assert.equal(r.items.length, 1)
    assert.match(r.notice!, /HTTP 401/)
    await run('k2')
    assert.deepEqual(asked.map(u => u.includes('api_key')), [true, false, false])
    keys.danbooruKey = 'new'
    assert.equal((await run('k3')).notice, undefined)
    assert.match(asked.at(-1)!, /login=me&api_key=new/)
  } finally { delete keys.danbooruLogin; delete keys.danbooruKey }
})

test('a danbooru key is only given up for good reason', async () => {
  Object.assign(keys, { danbooruLogin: 'me', danbooruKey: 'limited' })
  try {
    const run = (q: string) => danbooru.posts({ queries: [q], hide: [], sensitive: false, explicit: false, page: 1 })
    const asked: string[] = []
    // A key that may only read posts: suggestions do without it.
    answer(u => { asked.push(u); return u.includes('autocomplete') ? (u.includes('api_key') ? new Response('{}', { status: 403 }) : []) : [post(1)] })
    await danbooru.autocomplete('moo')
    assert.equal((await run('l1')).notice, undefined)
    assert.ok(asked.at(-1)!.includes('api_key=limited'))
    mock.restoreAll()
    // A protection page in between says nothing about the key.
    let first = true
    answer(u => { if (u.includes('api_key') && first) { first = false; return new Response('<html>Just a moment', { status: 403 }) } return [post(1)] })
    assert.equal((await run('l2')).notice, undefined)
    assert.equal((await run('l3')).notice, undefined)
    mock.restoreAll()
    // Signed in to Danbooru in the same browser: that counts, and there's nothing to complain about.
    let both = 0
    answer(u => (u.includes('api_key') ? (both++, Response.json({ success: false, message: 'Requests can’t include both an API key and a login cookie.' }, { status: 401 })) : [post(1)]))
    keys.danbooruKey = 'fine'
    for (const q of ['c1', 'c2']) { const r = await run(q); assert.equal(r.items.length, 1); assert.equal(r.notice, undefined) }
    assert.equal(both, 1)
    keys.danbooruKey = 'limited'
    mock.restoreAll()
    // Danbooru's own words are passed on.
    answer(u => (u.includes('api_key') ? Response.json({ success: false, message: 'Access denied' }, { status: 403 }) : [post(1)]))
    assert.match((await run('l4')).notice!, /“Access denied”.*HTTP 403.*limited/)
  } finally { delete keys.danbooruLogin; delete keys.danbooruKey }
})

test('searches with more than two tags are up to the account', async () => {
  const run = (queries: string[]) => danbooru.posts({ queries, hide: [], sensitive: false, explicit: false, page: 1 })
  const limit = () => Response.json({ message: 'You cannot search for more than 2 tags at a time.' }, { status: 422 })
  const asked: string[] = []
  answer(u => { const t = new URL(u).searchParams.get('tags')!; asked.push(t); return t.includes('gold') || !t.includes('c3') ? [post(1)] : limit() })
  assert.equal((await run(['gold b3 c3 d3 e3 f3'])).items.length, 1)
  assert.equal(asked[0], 'gold b3 c3 d3 e3 f3')
  await assert.rejects(run(['a3 b3 c3']), /2 tags at a time.*Gold/)
  const some = await run(['fine3', 'x3 b3 c3'])
  assert.equal(some.items.length, 1)
  assert.match(some.notice!, /x3 b3 c3\. .*Gold/)
  const feeds = createFeeds()
  assert.ok(feeds('danbooru?q=a+b+c+d+e+f'))
  assert.throws(() => feeds('danbooru?q=' + 'a+'.repeat(12) + 'a'), /Up to 12/)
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

test('pixiv shows R-18 works only when asked, and never minors', async () => {
  const w = (id: string, x: object = {}) => ({ id, title: 't', url: 'https://i.pximg.net/c/250x250_80_a2/img-master/img/2026/01/02/03/04/05/1_p0_square1200.jpg', userName: 'n', userId: '7', width: 1, height: 1, tags: ['moon'], createDate: '2026-01-01T00:00:00+09:00', xRestrict: 0, sl: 2, aiType: 1, ...x })
  const asked: string[] = []
  answer(u => { asked.push(u); return { error: false, body: { illustManga: { lastPage: 1, data: [w('1'), w('2', { sl: 4 }), w('3', { xRestrict: 1, sl: 6 }), w('4', { xRestrict: 2, sl: 6 }), w('5', { xRestrict: 1, sl: 6, tags: ['ロリ巨乳'] }), w('6', { sl: 4, tags: ['JK'] }), w('7', { xRestrict: 1, isMasked: true })] } } } })
  const run = async (o: object) => (await pixiv.byTags(['adult'], { page: 1, sensitive: false, ai: false, ...o })).items
  const ids = async (o: object) => (await run(o)).map(i => i.key.slice(6)).sort().join()
  assert.equal(await ids({}), '1')
  assert.equal(await ids({ sensitive: true }), '1,2')
  assert.equal(await ids({ explicit: true }), '1,3')
  assert.equal(await ids({ sensitive: true, explicit: true }), '1,2,3')
  assert.equal((await run({ explicit: true })).find(i => i.key === 'pixiv:3')!.explicit, true)
  assert.deepEqual(asked.map(u => new URL(u).searchParams.get('mode')), ['safe', 'all'])
})

test('pixiv rankings mix in R-18 works, and work without them', async () => {
  const w = (id: number, x: object = {}) => ({ illust_id: id, title: 't', url: 'https://i.pximg.net/c/480x960/img-master/img/2026/01/02/03/04/05/1_p0_master1200.jpg', user_name: 'n', user_id: 7, width: 1, height: 1, tags: [], illust_upload_timestamp: 1760000000, illust_content_type: { sexual: 0, lo: false }, ...x })
  answer(u => ({ next: false, contents: u.includes('_r18') ? [w(3), w(4, { illust_content_type: { sexual: 2, lo: true } })] : [w(1), w(2)] }))
  const o = { page: 1, sensitive: false, ai: false }
  assert.deepEqual((await pixiv.ranking('daily', o)).items.map(i => i.key), ['pixiv:1', 'pixiv:2'])
  const r = await pixiv.ranking('daily', { ...o, explicit: true })
  assert.deepEqual(r.items.map(i => [i.key, i.explicit]), [['pixiv:1', false], ['pixiv:3', true], ['pixiv:2', false]])
  mock.restoreAll()
  answer(u => (u.includes('_r18') ? new Response('', { status: 403 }) : { next: false, contents: [w(1)] }))
  const without = await pixiv.ranking('weekly', { ...o, explicit: true })
  assert.equal(without.items.length, 1)
  assert.match(without.notice!, /R-18/)
})

test('news reads RSS, and drops unsafe links', () => {
  const rss = parseNews(`<rss><channel><item><title>Big &amp; bold - Paper</title><link>https://n.example/1</link><guid>1</guid><pubDate>Mon, 05 Jan 2026 10:00:00 GMT</pubDate><source url="https://p">Paper</source></item><item><title>x</title><link>javascript:alert(1)</link></item></channel></rss>`)
  assert.deepEqual(rss, [{ id: '1', title: 'Big & bold', url: 'https://n.example/1', source: 'Paper', createdAt: '2026-01-05T10:00:00.000Z' }])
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

test('news: subreddits come through Google News, and one it lacks is named', async () => {
  const asked: string[] = []
  const item = (title: string, source: string, n: number) => `<item><title>${title} - ${source}</title><link>https://news.google.com/rss/articles/${title.length}${n}</link><guid>${title}${n}</guid><pubDate>${new Date(Date.UTC(2026, 0, 5, 10, n)).toUTCString()}</pubDate><source url="https://s">${source}</source></item>`
  const f = answer((u: any) => {
    const q = new URL(u).searchParams.get('q')!
    asked.push(new URL(u).host + ' ' + q)
    return new Response(`<rss><channel>${/r\/Busy/.test(q) ? Array.from({ length: 40 }, (_, n) => item(`r/Busy on Reddit: Post ${n}`, 'Reddit', n)).join('') : /^Cats/.test(q) ? item('Cats', 'Paper', 0) : ''}</channel></rss>`)
  })
  const page = await news(['Cats'], ['Busy', 'Gone'])
  assert.equal(f.mock.callCount(), 3)
  assert.deepEqual(asked.sort(), ['news.google.com Cats when:14d', 'news.google.com site:reddit.com/r/Busy when:14d', 'news.google.com site:reddit.com/r/Gone when:14d'])
  assert.equal(page.items.length, 31)
  assert.deepEqual([page.items[0].title, page.items[0].source], ['Post 39', 'r/Busy'])
  assert.equal(page.notice, 'Google News has no recent posts from r/Gone.')
})

const UC = 'UC1DCedRgGHBdm81E1llLhOQ'
const livePage = (id: string, more: string) => `<link rel="canonical" href="https://www.youtube.com/watch?v=${id}"><meta name="title" content="Karaoke &amp; chat">"ownerChannelName":"Pek\\u006f",${more}`
test('streams: live, upcoming and quiet channels on each site', () => {
  const [live] = parseYoutubeLive(livePage('abcdefghijk', '"isLiveNow":true,"startTimestamp":"2026-01-05T10:00:00+00:00","originalViewCount":"1234"'), UC)
  assert.deepEqual([live.status, live.title, live.channel, live.viewers, live.start], ['live', 'Karaoke & chat', 'Peko', 1234, '2026-01-05T10:00:00.000Z'])
  assert.equal(parseYoutubeLive(livePage('abcdefghijk', '"isLiveNow":false,"isUpcoming":true,"startTimestamp":"2026-01-05T10:00:00+00:00"'), UC)[0].status, 'upcoming')
  assert.deepEqual(parseYoutubeLive('<link rel="canonical" href="https://www.youtube.com/channel/UC1">"isLiveNow":true', UC), [])
  const og = '<meta property="og:title" content="Nova - Twitch"/><meta property="og:image" content="https://static-cdn.jtvnw.net/a.png"/>'
  const on = parseTwitch(`${og}<script type="application/ld+json">{"@graph":[{"@type":"VideoObject","description":"Ranked!","publication":{"isLiveBroadcast":true,"startDate":"2026-01-05T10:00:00Z"}}]}</script>`, 'nova')
  assert.deepEqual([on.status, on.title, on.channel, on.url], ['live', 'Ranked!', 'Nova', 'https://www.twitch.tv/nova'])
  assert.deepEqual([parseTwitch(og, 'nova').status, parseTwitch(og, 'nova').title], ['channel', 'Nova'])
  const k = parseKick({ user: { username: 'Rin' }, livestream: { is_live: true, session_title: 'Hi', viewer_count: 7, start_time: '2026-01-05 10:00:00', thumbnail: { url: 'https://images.kick.com/a.webp' } } }, 'rin')
  assert.deepEqual([k.status, k.viewers, k.start], ['live', 7, '2026-01-05T10:00:00.000Z'])
  assert.equal(parseKick({ user: { username: 'Rin' }, livestream: null }, 'rin').status, 'channel')
})
test('streams: a live video is listed once, and one failing site leaves the rest', async () => {
  answer((u: any) => {
    const url = String(u)
    if (url.includes('videos.xml')) return new Response(`<feed><entry><yt:videoId>abcdefghijk</yt:videoId><yt:channelId>${UC}</yt:channelId><title>K</title><author><name>P</name></author><published>2026-01-05T10:00:00+00:00</published></entry></feed>`)
    if (url.endsWith('/live')) return new Response(livePage('abcdefghijk', '"isLiveNow":true'))
    return new Response('', { status: 503 })
  })
  const r = await streams({ org: '', everyone: false, channels: [UC, 'twitch:nova'] })
  assert.deepEqual(r.items.map(s => s.status), ['live'])
  assert.match(r.notice!, /1 of 2/)
})
