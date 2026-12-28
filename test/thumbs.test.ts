import assert from 'node:assert/strict'
import test from 'node:test'
import { fit, stepOf, originals } from '../web/src/lib/fit.ts'
import { fewer } from '../web/src/lib/fewer.ts'

const hash = '4872993a9486d3701c9ca621e9cef2af', at = (n: number, end = 'jpg') => `https://cdn.donmai.us/${n}x${n}/48/72/${hash}.${end}`
test('blocks take the smallest copy that still looks sharp', () => {
  const big = at(720, 'webp')
  assert.equal(fit(big, 100), at(180)); assert.equal(fit(big, 260), at(360)); assert.equal(fit(big, 400), at(360)); assert.equal(fit(big, 420), big)
  for (const other of [`https://img3.gelbooru.com/samples/48/72/sample_${hash}.jpg`, `https://i.pximg.net/c/540x540_70/img-master/x_master1200.jpg`, at(360)]) assert.equal(fit(other, 50), other)
  const file = `/api/files/${hash}`
  assert.equal(fit(file, 260), `${file}/small/240`); assert.equal(fit(file, 320), `${file}/small/640`); assert.equal(fit(file, 960), `${file}/small/1280`); assert.equal(fit(file, 2000), file)
  assert.deepEqual([0.2, 0.5, 0.9, 1, 1.1, 1.7, 9].map(stepOf), [0.5, 0.5, 1, 1, 1.25, 2, 4])
})
test('a long feed is cut at the end of a page and goes on from there', () => {
  const key = (n: number) => String(n), list = (n: number) => Array.from({ length: n }, (_, i) => i), long = { items: list(300), next: 7, ends: [{ key: '49', next: 2 }, { key: '99', next: 3 }, { key: '199', next: 5 }, { key: '299', next: 7 }] }
  const few = fewer(long, key, 10)
  assert.equal(few.items.length, 100); assert.equal(few.next, 3); assert.deepEqual(few.ends.map(e => e.next), [2, 3])
  assert.equal(fewer(long, key, 150).next, 5)
  // Nothing to win, or the end of a page is gone: it stays as it is.
  assert.equal(fewer(long, key, 250), long); assert.equal(fewer({ ...long, items: list(110) }, key, 0).items.length, 110)
  assert.equal(fewer({ ...long, ends: [] }, key, 0).items.length, 300)
})

test('the original’s address follows from the copy’s', () => {
  const hash = '0123456789abcdef'.repeat(2)
  assert.deepEqual(originals(`https://cdn.donmai.us/sample/01/23/sample-${hash}.jpg`), ['jpg', 'png', 'webp'].map(e => `https://cdn.donmai.us/original/01/23/${hash}.${e}`))
  assert.equal(originals(`https://img4.gelbooru.com/samples/01/23/sample_${hash}.jpg`)[1], `https://img4.gelbooru.com/images/01/23/${hash}.png`)
  assert.equal(originals('https://i.pximg.net/img-master/img/2026/01/02/03/04/05/12345_p0_master1200.jpg')[0], 'https://i.pximg.net/img-original/img/2026/01/02/03/04/05/12345_p0.jpg')
  for (const u of [`https://cdn.donmai.us/original/01/23/${hash}.png`, `https://img4.gelbooru.com/images/01/23/${hash}.png`, '/api/files/abc', 'https://example.org/sample/01/23/x.jpg']) assert.deepEqual(originals(u), [])
})
