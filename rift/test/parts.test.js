import assert from 'node:assert/strict'
import test from 'node:test'
import { addresses, fromDiscord } from '../src/carry.js'
import { COLOUR, findIcon, findSide } from '../src/discord.js'
import { layout } from '../src/layout.js'

test('the bar on top stays free', () => {
  const p = layout(1400, 900, { bar: 40 }); assert.deepEqual([p.voidsync.y, p.voidsync.y + p.voidsync.height, p.discord.y], [40, p.drop.y, 0])
  assert.equal(layout(1400, 900, { bar: 32, above: true }).discord.y, 32)
})
test('the two fit together without a gap', () => {
  for (const strip of [true, false]) for (const [w, h] of [[640, 480], [1400, 900], [3840, 2160]]) for (const split of [.2, .58, .92]) {
    const p = layout(w, h, { split, strip, list: 72 })
    assert.equal(p.voidsync.x + p.voidsync.width, w); assert.equal(p.discord.x + p.discord.width, w); assert.equal(p.discord.height, h)
    assert.equal(p.drop.y, p.voidsync.y + p.voidsync.height); assert.equal(p.drop.y + p.drop.height, h); assert.ok(p.voidsync.height > 0 && p.drop.height > 0)
  }
})
test('the button’s place is found by its colour alone', () => {
  const W = 180, H = 270, px = new Uint8Array(W * H * 4).fill(20)
  assert.equal(findIcon(px, W, H, 1.5), null)
  for (let y = 60; y < 120; y++) for (let x = 24; x < 84; x++) px.set([COLOUR[2], COLOUR[1], COLOUR[0], 255], (y * W + x) * 4)
  const at = findIcon(px, W, H, 1.5)
  assert.deepEqual([at.x, at.y, at.size].map(Math.round), [16, 40, 40])
})
test('only Discord’s own pictures are fetched for VoidSync', async () => {
  const asked = []
  await fromDiscord(['https://evil.example/a.png', 'http://localhost/x', 'file:///c:/a.png', 'https://cdn.discordapp.com.evil.example/a.png'], async u => { asked.push(u); return new Response('') })
  assert.deepEqual(asked, [])
  assert.deepEqual(addresses(JSON.stringify({ full: 'file:///c:/a.png', src: 'http://192.168.0.1/a.png', thumb: '/api/files/a' }), 'http://localhost:1'), ['http://localhost:1/api/files/a'])
})
test('the column with friends stays free', () => {
  const p = layout(1400, 900, { list: 72, side: 340 }); assert.equal(p.voidsync.x, 340); assert.equal(p.voidsync.width, 1060)
  assert.equal(layout(1400, 900, { strip: true, side: 340 }).voidsync.x, 412)
  assert.equal(layout(640, 480, { list: 72, side: 340 }).voidsync.x, 72, 'not in a narrow window')
  const W = 960, H = 60, px = new Uint8Array(W * H * 4)
  // Channels with some text, the line of the chat at 340, and a picture in it.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) px.fill(x < 108 ? 18 : x < 510 ? (y % 20 < 8 && x % 7 < 3 && x < 400 ? 200 : 20) : x > 600 && x < 700 && y > 20 ? 150 : 26, (y * W + x) * 4, (y * W + x) * 4 + 4)
  assert.equal(findSide(px, W, H, 1.5, 192), 340)
  assert.equal(findSide(new Uint8Array(W * H * 4).fill(9), W, H, 1.5, 192), 0)
})
