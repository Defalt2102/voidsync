import assert from 'node:assert/strict'
import test from 'node:test'
import { scaled } from '../scripts/scales.ts'
import { LOOK, readLook, toLook } from '../shared/look.ts'

test('sizes in the CSS follow the text size and roundness', () => {
  assert.equal(scaled('.a { font-size: 14px; border-radius: 12px }'), '.a { font-size: calc((14px) * var(--type)); border-radius: calc(12px * var(--round)) }')
  assert.equal(scaled('.a{font:400 clamp(28px, 13cqw, 84px)/1.15 var(--display)}'), '.a{font:400 calc((clamp(28px, 13cqw, 84px)) * var(--type))/1.15 var(--display)}')
  assert.equal(scaled('.a { font-size: 16px !important }'), '.a { font-size: calc((16px) * var(--type)) !important }')
  assert.equal(scaled('.a { border-radius: 0 16px 4px 0 }'), '.a { border-radius: 0 calc(16px * var(--round)) 4px 0 }')
  for (const same of ['.a { border-radius: 99px }', '.a { border-radius: 50% }', '.a { font-size: .88em }', '.a { padding: 12px }', '.a { font: inherit }']) assert.equal(scaled(same), same)
})
test('a look that makes no sense is the usual one', () => {
  assert.deepEqual(readLook(null), LOOK); assert.deepEqual(readLook('nonsense'), LOOK)
  assert.deepEqual(toLook({ back: 'stars', clear: 400, round: 1.5, text: 'big', calm: true, skin: 'glass', tint: [400, 0.5] }), { back: 'stars', clear: 0, round: 1.5, text: 1, calm: true, skin: 'glass', tint: [297, 0.5], pic: null }); assert.equal(toLook({ tint: 'red' }).tint, null)
})
