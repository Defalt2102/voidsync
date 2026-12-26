import assert from 'node:assert/strict'
import test from 'node:test'
import { fit, stepOf } from '../web/src/lib/fit.ts'
import { fewer } from '../web/src/lib/fewer.ts'

const hash = '4872993a9486d3701c9ca621e9cef2af', at = (n: number, end = 'jpg') => `https://cdn.donmai.us/${n}x${n}/48/72/${hash}.${end}`
test('blocks take the smallest copy that still looks sharp', () => {
  const big = at(720, 'webp')
  assert.equal(fit(big, 100), at(180)); assert.equal(fit(big, 260), at(360)); assert.equal(fit(big, 400), at(360)); assert.equal(fit(big, 420), big)
  for (const other of [`https://img3.gelbooru.com/samples/48/72/sample_${hash}.jpg`, `https://i.pximg.net/c/540x540_70/img-master/x_master1200.jpg`, at(360)]) assert.equal(fit(other, 50), other)
  const file = `/api/files/${hash}`
  assert.equal(fit(file, 320), `${file}/small/640`); assert.equal(fit(file, 960), `${file}/small/1280`); assert.equal(fit(file, 2000), file)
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
