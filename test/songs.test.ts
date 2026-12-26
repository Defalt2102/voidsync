import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { test } from 'node:test'
import { createContext, runInContext } from 'node:vm'
import { createApp } from '../server/app.ts'
import { fits, inSoundCloud, inSpotify, songsIn, videoIn } from '../web/src/lib/songpages.ts'
import { clean } from '../web/src/lib/stationlist.ts'
import { sniffSound } from '../shared/media.ts'

const video = (videoId: string, title: string, length?: string, by = 'Someone') => ({ videoRenderer: { videoId, title: { runs: [{ text: title }] }, ...(length && { lengthText: { simpleText: length } }), ownerText: { runs: [{ text: by }] }, secret: 'mail@example.org' } })
const page = (list: object[]) => `<html><script>var ytInitialData = ${JSON.stringify({ contents: { two: [{ list }], account: 'mail@example.org' } })};</script></html>`

test('songs: read from YouTube’s page, and from what the companion takes of it', () => {
  const html = page([video('aaaaaaaaaa1', 'One', '3:07'), video('aaaaaaaaaa2', 'Two', '1:02:03'), video('aaaaaaaaaa3', 'Live now'), video('no', 'Bad')])
  assert.deepEqual(songsIn(html), [{ id: 'aaaaaaaaaa1', title: 'One', by: 'Someone', s: 187 }, { id: 'aaaaaaaaaa2', title: 'Two', by: 'Someone', s: 3723 }, { id: 'aaaaaaaaaa3', title: 'Live now', by: 'Someone', s: 0 }])
  // The companion's own copy passes on nothing else.
  const code = readFileSync(new URL('../extension/background.js', import.meta.url), 'utf8').match(/function found\(text\) \{[\s\S]*?\n\}/)![0], box = createContext({ html })
  const passed = runInContext(`${code}; found(html)`, box) as string
  assert.ok(!passed.includes('example.org')); assert.deepEqual(songsIn(passed), songsIn(html))
  assert.deepEqual([songsIn('<html>Before you continue</html>'), songsIn('var ytInitialData = {broken};</script>'), runInContext('found("nothing")', box)], [[], [], '[]'])
})
test('songs: the right video for a song', () => {
  const s = (title: string, sec: number, by = 'X') => ({ id: 'aaaaaaaaaa1', title, by, s: sec }), q = 'Never Gonna Give You Up Rick Astley', n = (x: any) => fits(x, q, 214)
  assert.ok(n(s('Rick Astley - Never Gonna Give You Up (Official Video)', 213)) > n(s('Never Gonna Give You Up (nightcore)', 180)))
  assert.ok(n(s('Never Gonna Give You Up', 214, 'Rick Astley - Topic')) > n(s('Never Gonna Give You Up 10 hours', 36000, 'Rick Astley')))
  assert.ok(n(s('Cooking pasta', 214)) < 0.45 && fits(s('Song nightcore', 100), 'song nightcore') > 0.9)
  assert.deepEqual(['https://youtu.be/dQw4w9WgXcQ?t=3', 'https://www.youtube.com/watch?list=x&v=dQw4w9WgXcQ', 'https://x.com/a'].map(videoIn), ['dQw4w9WgXcQ', 'dQw4w9WgXcQ', undefined])
})
test('songs: Spotify and SoundCloud pages', () => {
  const next = (entity: object) => `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { state: { data: { entity } } } } })}</script>`, id = '4uLU6hMCjMI75M1A2tKUQC'
  assert.deepEqual(inSpotify(next({ type: 'track', name: 'Song', artists: [{ name: 'A' }, { name: 'B' }], duration: 213560, uri: `spotify:track:${id}` })), [{ url: `https://open.spotify.com/track/${id}`, title: 'Song – A, B', find: { q: 'Song A, B', s: 214 } }])
  assert.equal(inSpotify(next({ type: 'playlist', trackList: [{ title: 'T', subtitle: 'A', duration: 1000, uri: `spotify:track:${id}` }, { title: 'Local', subtitle: '', uri: 'spotify:local:x' }] })).length, 1)
  assert.deepEqual(inSpotify('<html>'), [])
  assert.deepEqual(inSoundCloud(`<script>window.__sc_hydration = ${JSON.stringify([{ hydratable: 'user' }, { hydratable: 'playlist', data: { tracks: [{ id: 5, title: 'T', permalink_url: 'https://soundcloud.com/a/t', user: { username: 'A' } }, { id: 6 }, { id: 'x' }] } }])};</script>`), [{ url: 'https://soundcloud.com/a/t', title: 'T – A' }, { url: 'https://api.soundcloud.com/tracks/6' }])
})
test('stations: only what every browser plays, each once', () => {
  const s = (more: object) => ({ stationuuid: 'u', name: 'Radio_One ', url_resolved: 'https://a.example/1', favicon: 'http://a.example/i.png', tags: 'pop, rock,,x,y', countrycode: 'DE', codec: 'MP3', hls: 0, ...more })
  assert.deepEqual(clean([s({}), s({ url_resolved: 'https://a.example/2' }), s({ name: 'Soma: Salad (128k MP3)', url_resolved: 'https://a.example/6' }), s({ name: 'Rock 320k', url_resolved: 'https://a.example/7' }), s({ name: 'B', url_resolved: 'http://a.example/3' }), s({ name: 'C', url_resolved: 'https://a.example/4', hls: 1 }), s({ name: 'D', url_resolved: 'https://a.example/5', codec: 'OGG' }), {}]),
    [['Radio One', 1], ['Soma: Salad', 6], ['Rock', 7]].map(([name, n]) => ({ id: 'u', name, url: `https://a.example/${n}`, cover: null, country: 'DE', about: 'pop, rock, x' })))
})
test('sound files are told by their content', () => {
  const b = (s: string) => sniffSound(Buffer.concat([Buffer.from(s, 'latin1'), Buffer.alloc(64)]))
  assert.deepEqual([b('ID3'), b('\xff\xfb\x90'), b('fLaC'), b('RIFF\0\0\0\0WAVE'), b('OggS'), b('\x1a\x45\xdf\xa3'), b('\0\0\0\x20ftypM4A '), b('\0\0\0\x20ftypheic'), b('<html>'), b('\x89PNG')], ['audio/mpeg', 'audio/mpeg', 'audio/flac', 'audio/wav', 'audio/ogg', 'audio/webm', 'audio/mp4', null, null, null])
})
test('song search with the server’s key: nobody else sees it, and answers are kept', async () => {
  const asked: URL[] = [], KEY = `AIza${'x'.repeat(35)}`
  let full = false
  const yt = createServer((req, res) => {
    const u = new URL(req.url!, 'http://x'); asked.push(u); res.setHeader('Content-Type', 'application/json')
    if (u.searchParams.get('key') !== KEY) { res.statusCode = 400; return res.end('{}') }
    if (full) { res.statusCode = 403; return res.end(JSON.stringify({ error: { errors: [{ reason: 'quotaExceeded' }] } })) }
    res.end(JSON.stringify({ items: u.pathname === '/search' ? [{ id: { videoId: 'aaaaaaaaaa1' }, snippet: { title: 'Me &amp; you', channelTitle: 'C' } }] : [{ id: 'aaaaaaaaaa1', contentDetails: { duration: 'PT3M7S' } }] }))
  })
  await new Promise<void>(r => yt.listen(0, r))
  const { server, db } = createApp({ dbPath: ':memory:', youtubeApi: `http://localhost:${(yt.address() as AddressInfo).port}` })
  await new Promise<void>(r => server.listen(0, r))
  const base = `http://localhost:${(server.address() as AddressInfo).port}/api`
  let cookie = ''
  const call = async (method: string, path: string, body?: unknown) => { const r = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', cookie }, body: body ? JSON.stringify(body) : undefined }); cookie = r.headers.get('set-cookie')?.split(';')[0] ?? cookie; const t = await r.text(); return { status: r.status, text: t, body: t ? JSON.parse(t) : null } }
  try {
    await call('POST', '/auth/register', { username: 'boss', password: 'correct horse' })
    assert.equal((await call('GET', '/songs?q=me')).status, 404)
    assert.equal((await call('PUT', '/admin/youtube', { key: KEY })).status, 403)
    db.prepare('UPDATE users SET admin = 1').run()
    assert.equal((await call('PUT', '/admin/youtube', { key: `AIza${'y'.repeat(35)}` })).status, 400)
    assert.equal((await call('PUT', '/admin/youtube', { key: KEY })).status, 204)
    const all = [await call('GET', '/admin'), await call('GET', '/features'), await call('GET', '/me')]
    assert.deepEqual([all[0].body.youtube, all[1].body.songs, all.some(a => a.text.includes(KEY))], [true, true, false])
    asked.length = 0
    assert.deepEqual((await call('GET', '/songs?q=Me%20and%20you')).body, [{ id: 'aaaaaaaaaa1', title: 'Me & you', by: 'C', s: 187 }]); await call('GET', '/songs?q=me%20%20and%20YOU')
    assert.equal(asked.length, 2)
    full = true; assert.equal((await call('GET', '/songs?q=other')).status, 429); const n = asked.length; assert.equal((await call('GET', '/songs?q=third')).status, 429); assert.equal(asked.length, n)
    await call('PUT', '/admin/youtube', { key: null }); assert.equal((await call('GET', '/features')).body.songs, false)
  } finally { server.close(); server.closeAllConnections(); yt.close(); yt.closeAllConnections() }
})
