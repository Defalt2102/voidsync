import assert from 'node:assert/strict'
import { afterEach, mock, test } from 'node:test'
import { gelbooruImage } from '../server/image.ts'
import { sharedArt } from '../server/board.ts'
import * as gelbooru from '../sources/gelbooru.ts'
import { createFeeds } from '../sources/index.ts'

afterEach(() => mock.restoreAll())
const HASH = 'a09a16507fb96addd4fdd9aef0fc76d3'
const tile = (id: number, rating: string, tags: string) => `<article class="thumbnail-preview">
  <a id="p${id}" href="https://gelbooru.com/index.php?page=post&amp;s=view&amp;id=${id}">
    <img src="https://img4.gelbooru.com/thumbnails/a0/9a/thumbnail_${HASH}.jpg" title=" ${tags}  score:3${rating && ` rating:${rating}`}"  alt="" class=""/></a></article>`
const side = (kind: string, tag: string) => `<li class="tag-type-${kind}"><span><a href="index.php?page=wiki&amp;s=list&amp;search=${tag}">?</a> </span><a href="index.php?page=post&amp;s=list&amp;tags=${encodeURIComponent(tag)}">x</a></li>`
const asked: URL[] = []
const answer = (fn: (u: URL) => string) => { asked.length = 0; mock.method(globalThis, 'fetch', async (u: string | URL) => { asked.push(new URL(u)); return new Response(fn(new URL(u))) }) }
const base = { hide: [], sensitive: false, explicit: false, page: 1 }

test('gelbooru reads lists, and never shows sexualised minors', async () => {
  answer(() => side('character', 'gawr_gura') + side('artist', 'some_artist') + [
    tile(9, 'general', 'gawr_gura some_artist o&#039;brien'), tile(12, 'general', 'moon'), tile(8, 'explicit', 'moon'), tile(7, 'general', 'spider'), tile(6, 'sensitive', 'loli'), tile(5, 'explicit', 'aged_down'), tile(4, 'questionable', 'young'), tile(3, '', 'moon')].join(''))
  const keys = (r: { items: { key: string }[] }) => r.items.map(i => i.key.slice(9))
  const plain = await gelbooru.posts({ ...base, queries: ['a'], hide: ['spider'] })
  assert.deepEqual(keys(plain), ['12', '9'])
  assert.match(asked[0].searchParams.get('tags')!, /^a -rating:sensitive -rating:questionable -rating:explicit -loli .*-shota /)
  assert.deepEqual([plain.items[1].title, plain.items[1].artist, plain.items[1].artistKey, plain.items[1].explicit], ['gawr gura', 'some artist', 'some_artist', false])
  assert.ok(plain.items[1].tags.includes('o\'brien'))
  const all = await gelbooru.posts({ ...base, queries: ['b'], sensitive: true, explicit: true })
  assert.deepEqual(keys(all), ['12', '9', '8', '7'])
  assert.equal(all.items[2].explicit, true)
})

test('gelbooru shows all of its content on request, still without sexualised minors', async () => {
  const sent: any[] = []
  asked.length = 0; mock.method(globalThis, 'fetch', async (u: string | URL, o: any) => { asked.push(new URL(u)); sent.push(o?.headers); return new Response([tile(9, 'general', 'moon'), tile(8, 'explicit', 'moon'), tile(7, 'general', 'loli'), tile(6, 'general', 'child'), tile(5, 'explicit', 'shotacon'), tile(4, 'questionable', 'aged_down'), tile(3, 'general', 'spider')].join('')) })
  const feed = createFeeds()('gelbooru?q=c&hide=spider&explicit=1&all=1')!
  assert.deepEqual((await feed.load()).items.map((i: any) => i.key), ['gelbooru:9', 'gelbooru:8'])
  const { searchParams: q } = asked[0]
  assert.equal(q.get('fringeBenefits'), 'yup'); assert.equal(sent[0].Cookie, 'fringeBenefits=yup')
  for (const t of ['-loli', '-shota', '-child', '-toddlercon', '-rating:sensitive']) assert.ok(q.get('tags')!.split(' ').includes(t), t)
  await createFeeds()('gelbooru?q=c&hide=spider&explicit=1')!.load()
  assert.equal(asked[1].searchParams.get('fringeBenefits'), null); assert.equal(sent[1].Cookie, undefined)
})

test('gelbooru asks for single tags together', () => {
  assert.deepEqual(gelbooru.together(['a', 'b', 're:zero', 'c d', '-x', 'aliii~ce']), ['{a ~ b}', 're:zero', 'c d', '-x', 'aliii~ce'])
  assert.equal(gelbooru.together(Array.from({ length: 30 }, (_, i) => `t${i}`)).length, 3)
})

test('gelbooru says more about one picture', async () => {
  answer(() => `${side('artist', 'haru')}<li>Posted: 2026-12-22 11:15:13<br /></li><li>Size: 1280x1893<br /></li><li>Rating: Explicit<br /></li>
    <section class="image-container note-container" data-id="77" data-tags=" haru moon "><picture><img width="850" id="image" src="https://img4.gelbooru.com//images/a0/9a/${HASH}.png"></picture></section>`)
  const { items: [a] } = await createFeeds()('gelbooru?post=77')!.load() as any
  assert.deepEqual([a.artist, a.w, a.h, a.explicit, a.createdAt, a.full], ['haru', 1280, 1893, true, '2026-12-22T17:15:13.000Z', `https://img4.gelbooru.com/images/a0/9a/${HASH}.png`])
})

test('gelbooru pictures only come from its own servers', async () => {
  for (const u of ['https://img4.gelbooru.com.evil.example/a.jpg', 'http://img4.gelbooru.com/a.jpg', 'https://gelbooru.com/a.jpg']) await assert.rejects(gelbooruImage(u), /Only Gelbooru/)
  const art = { key: 'gelbooru:1', source: 'gelbooru', title: 't', artist: 'a', artistKey: 'a', tags: [], thumb: 'https://img4.gelbooru.com/samples/a.jpg', full: 'https://img4.gelbooru.com/images/a.jpg', url: 'https://gelbooru.com/index.php?page=post&s=view&id=1', w: 1, h: 1, createdAt: '' }
  assert.ok(sharedArt.safeParse(art).success)
  assert.ok(!sharedArt.safeParse({ ...art, full: 'https://img4.gelbooru.com.evil.example/a.jpg' }).success)
})
