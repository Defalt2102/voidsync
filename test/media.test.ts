import assert from 'node:assert/strict'
import { test } from 'node:test'
import { called, cleanJpeg, ending, sniff } from '../shared/media.ts'
import { slugOf, toArt } from '../sources/danbooru.ts'
import { parseList, parsePost } from '../sources/gelbooru.ts'

const bytes = (s: string) => Uint8Array.from(s, c => c.charCodeAt(0)), joined = (p: Uint8Array[]) => Buffer.concat(p)
test('files are told apart by how they start', () => {
  for (const [start, type] of [['\0\0\0\x20ftypisom', 'video/mp4'], ['\0\0\0\x20ftypM4VH', 'video/mp4'], ['\0\0\0\x14ftypqt  ', 'video/mp4'], ['\0\0\0\x08wide', 'video/mp4'], ['\0\0\0\x20ftyp3gp5', 'video/3gpp'], ['\0\0\0\x20ftypM4A ', null], ['\0\0\0\x20ftypheic', 'image/heic'],
    ['\x1a\x45\xdf\xa3\x01\x42\x82\x88matroska', 'video/x-matroska'], ['\x1a\x45\xdf\xa3\x42\x82\x84webm', 'video/webm'], ['RIFF....AVI LIST', 'video/x-msvideo'], ['RIFF....WEBPVP8', 'image/webp'], ['RIFF....WAVE', null], ['\xff\xd8\xff\xdb', 'image/jpeg'], ['<html>', null], ['', null]] as const) assert.equal(sniff(bytes(start)), type, start)
  assert.deepEqual(['video/x-matroska', 'image/jpeg', 'video/mp4'].map(ending), ['mkv', 'jpg', 'mp4'])
})
test('names of files keep to what they say', () => {
  assert.deepEqual(['Mond über Köln (2).png', 'image.png', '../../etc/passwd', 'Vol.12.jpg', 'Vol.12', 'a\r\nb.png', ''].map(called), ['Mond über Köln (2)', '', 'etc passwd', 'Vol.12', 'Vol.12', 'a b', ''])
})
test('pictures from Danbooru are called what they are called there', () => {
  const of = (tag_string_character: string, tag_string_copyright: string, tag_string_artist: string) => slugOf({ tag_string_character, tag_string_copyright, tag_string_artist })
  assert.equal(of('hakurei_reimu kirisame_marisa', 'touhou', 'some_one'), 'hakurei_reimu_and_kirisame_marisa_touhou_drawn_by_some_one')
  assert.equal(of('ganyu_(genshin_impact)', 'genshin_impact vocaloid', 'a_(b)'), 'ganyu_genshin_impact_and_1_more_drawn_by_a_b')
  assert.equal(of('', 'original', ''), 'original'); assert.equal(slugOf({}), '')
})
test('photos lose the place they were taken, and keep how they are turned', () => {
  const seg = (m: number, d: string) => `\xff${String.fromCharCode(m, (d.length + 2) >> 8, (d.length + 2) & 255)}${d}`
  const exif = seg(0xe1, 'Exif\0\0II*\0\x08\0\0\0\x01\0\x12\x01\x03\0\x01\0\0\0\x06\0\0\0\0\0\0\0SECRET PLACE'), picture = `${seg(0xda, 'scan')}ab\xff\0cd\xff\xd0ef`
  const out = joined(cleanJpeg(bytes(`\xff\xd8${seg(0xe0, 'JFIF')}${exif}${seg(0xe2, 'ICC_PROFILE\0x')}${seg(0xe2, 'MPF\0')}${seg(0xfe, 'note')}${seg(0xdb, 'table')}${picture}\xff\xd9AFTER`))!).toString('latin1')
  assert.ok(!/SECRET|MPF|note|AFTER/.test(out)); for (const x of ['JFIF', 'ICC_PROFILE', 'table', picture]) assert.ok(out.includes(x)); assert.ok(out.endsWith('\xff\xd9'))
  assert.equal(out[2 + 2 + 2 + 6 + 8 + 2 + 9], '\x06')
  // One that stops in the middle is kept as far as it goes.
  assert.ok(joined(cleanJpeg(bytes(`\xff\xd8${picture}`))!).toString('latin1').endsWith('ef'))
  assert.equal(cleanJpeg(bytes('\xff\xd8nonsense')), null)
})
test('videos from Danbooru and Gelbooru bring their address', () => {
  const post = { id: 1, file_ext: 'mp4', file_url: 'https://cdn.donmai.us/original/a.mp4', large_file_url: 'https://cdn.donmai.us/original/a.mp4', media_asset: { variants: [{ type: '720x720', url: 'https://cdn.donmai.us/720x720/a.webp' }] } }
  assert.deepEqual([toArt(post)!.video, toArt(post)!.full], [post.file_url, 'https://cdn.donmai.us/720x720/a.webp'])
  assert.equal(toArt({ ...post, file_ext: 'zip', file_url: 'https://cdn.donmai.us/original/a.zip', large_file_url: 'https://cdn.donmai.us/sample/a.webm' })!.video, 'https://cdn.donmai.us/sample/a.webm')
  assert.ok(!('video' in toArt({ ...post, file_ext: 'png', file_url: 'https://cdn.donmai.us/original/a.png' })!))
  const h = 'a'.repeat(32), tile = (look: string) => `<a id="p5" href="x"> <img src="https://img4.gelbooru.com/thumbnails/aa/aa/thumbnail_${h}.jpg" title=" 1girl video score:5 rating:general" alt="Rule 34 | x" class="${look}"/></a>`
  const film = parseList(tile('webm'))[0]
  assert.deepEqual([film.video, film.thumb], [`https://img4.gelbooru.com/images/aa/aa/${h}.mp4`, `https://img4.gelbooru.com/images/aa/aa/${h}.jpg`]); assert.equal(parseList(tile(''))[0].video, undefined)
  assert.equal(parsePost(`<li>Posted: 2026-01-02 03:04:05</li><video><source src="https://img4.gelbooru.com//images/aa/aa/${h}.mp4" type="video/mp4" />`, 5)!.video, film.video)
})
