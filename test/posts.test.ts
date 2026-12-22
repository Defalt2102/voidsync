import assert from 'node:assert/strict'
import { test } from 'node:test'
import { postIn, splitPosts } from '../web/src/lib/posts.ts'

test('x posts: found in every way their links are written', () => {
  for (const s of ['https://x.com/ann/status/1234567', 'https://twitter.com/ann/status/1234567?ref_src=twsrc', 'https://mobile.twitter.com/ann/status/1234567/photo/1', 'https://www.x.com/ann/status/1234567#m'])
    assert.deepEqual(postIn(s), { id: '1234567', handle: 'ann', url: 'https://x.com/ann/status/1234567' })
  assert.equal(postIn('https://x.com/i/web/status/1234567')?.handle, '')
  for (const s of ['https://x.com/ann', 'https://notx.com/ann/status/1234567', 'https://example.com/?u=x.com/ann/status/1234567']) assert.equal(postIn(s), null)
})
test('x posts: the rest of a message stays as it was', () => {
  assert.deepEqual(splitPosts('look  here'), { posts: [], rest: 'look  here' })
  const a = splitPosts('look\nhttps://x.com/ann/status/1234567 https://x.com/ann/status/1234567 and https://example.com')
  assert.equal(a.posts.length, 1)
  assert.equal(a.rest, 'look\nand https://example.com')
  assert.equal(splitPosts('https://x.com/ann/status/1234567').rest, '')
})
