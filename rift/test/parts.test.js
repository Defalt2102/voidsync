import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { addresses, fromDiscord } from '../src/carry.js'
import { COLOUR, findEnd, findIcon, findSide, shape } from '../src/discord.js'
import { landing, layout, pill } from '../src/layout.js'
import { exposed, needsX11, replace } from '../src/linux.js'
import { EFFECTS } from '../pages/effects.js'
import { ways } from '../pages/genesis.js'

test('the bar on top stays free', () => {
  const p = layout(1400, 900, { bar: 40 }); assert.deepEqual([p.voidsync.y, p.voidsync.y + p.voidsync.height, p.discord.y], [40, p.drop.y, 0])
  assert.equal(layout(1400, 900, { bar: 32, above: true }).discord.y, 32)
})
test('a picture for Discord lands above the box for messages, wherever in the zone it’s let go of', () => {
  for (const [w, h] of [[640, 480], [1400, 900], [3840, 2160]]) for (const split of [.2, .58, .92]) for (const turned of [false, true]) {
    const p = layout(w, h, { split, bar: 32, turned, open: true })
    for (const k of [0, .2, .5, .8, 1]) {
      const at = landing(p, 100, p.drop.height * k)
      assert.equal(at.x, p.drop.x + 100 - p.discord.x); assert.ok(at.y > 0 && at.y <= h - 240 && at.y <= p.drop.y + p.drop.height * .3 + 1, `${w} ${h} ${split} ${k}: ${at.y}`)
    }
  }
  // Further up, it's where the mouse was.
  const p = layout(1400, 900, { bar: 32 }); assert.deepEqual(landing(p, 100, 50), { x: p.drop.x + 100, y: p.drop.y + 50 })
})
test('the two fit together without a gap', () => {
  for (const strip of [true, false]) for (const [w, h] of [[640, 480], [1400, 900], [3840, 2160]]) for (const split of [.2, .58, .92]) {
    const p = layout(w, h, { split, strip, list: 72 })
    assert.equal(p.voidsync.x + p.voidsync.width, w); assert.equal(p.discord.x + p.discord.width, w); assert.equal(p.discord.height, h)
    assert.equal(p.drop.y, p.voidsync.y + p.voidsync.height); assert.equal(p.drop.y + p.drop.height, h); assert.ok(p.voidsync.height > 0 && p.drop.height > 0)
  }
})
test('on its side, VoidSync is a column on the right', () => {
  for (const open of [true, false]) {
    const p = layout(1500, 900, { turned: true, open, side: 340, bar: 36 })
    assert.deepEqual(p.voidsync, { x: 900, y: 36, width: 600, height: 864 }); assert.equal(p.discord.width, open ? 900 : 1500)
    assert.deepEqual([p.drop.x, p.drop.x + p.drop.width, p.edge.x], [340, 900, 880])
  }
  for (const w of [640, 800, 3840]) { const p = layout(w, 600, { turned: true, open: true, strip: true, side: 340 }); assert.equal(p.voidsync.x + p.voidsync.width, w); assert.ok(p.discord.width > 200 && p.voidsync.width >= 320 - 72, `${w}: ${JSON.stringify(p)}`) }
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
/** A picture of a page, from what colour is at x, y. */
const paint = (W, H, at) => { const px = new Uint8Array(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const [r, g, b] = at(x, y); px.set([b, g, r, 255], (y * W + x) * 4) } return px }
test('the column with friends stays free', () => {
  // The spots, at 125 %.
  const CODE = [[27, 22, 33], [22, 27, 33], [33, 27, 22]], spots = paint(900, 120, (x, y) => (x >= 459 && x < 461 && y >= 60 && y < 75 ? CODE[Math.floor((y - 60) / 5)] : [24, 18, 29]))
  assert.equal(findEnd(spots, 900, 120, 1.25), 369)
  assert.equal(findEnd(paint(300, 100, () => [24, 18, 29]), 300, 100, 1.25), 0)
  // Without them: a dark theme with hardly a shade between column and chat, texts on both sides and a picture in the chat.
  const px = paint(960, 200, (x, y) => (x < 461 ? (y % 20 < 8 && x % 7 < 3 && x < 440 ? [200, 200, 200] : [24, 18, 29]) : x > 550 && x < 700 && y > 60 ? [150, 90, 40] : [22, 17, 28]))
  assert.equal(findSide(px, 960, 200, 1.25, 224, 554), 369)
  assert.equal(findSide(paint(960, 200, () => [9, 9, 9]), 960, 200, 1.25, 224, 554), 0)
})
test('a picture of the page is read without slanting it', () => {
  for (const k of [1, 1.1, 1.25, 1.5, 1.75, 2]) for (let w = 300; w < 1500; w += 37) for (let h = 200; h < 900; h += 23) for (const f of [Math.ceil, Math.round, Math.floor]) {
    const W = f(w * k), H = f(h * k), s = shape(W * H, w, h, k)
    assert.deepEqual([s.width, s.height], [W, H], `${w} × ${h} at ${k}`)
  }
})
test('on Linux it asks for X11 once, and never runs without the sandbox', () => {
  const on = (env, ...has) => ({ linux: true, packaged: true, env, has: n => has.includes(n), argv: ['rift', ...has.map(n => `--${n}=x`)] }), both = { DISPLAY: ':0', WAYLAND_DISPLAY: 'wayland-0' }
  assert.deepEqual([on(both), on(both, 'ozone-platform'), on({ DISPLAY: ':0' }), on({ WAYLAND_DISPLAY: 'wayland-0' }), { ...on(both), linux: false }].map(needsX11), [true, false, false, false, false])
  assert.deepEqual([on(both), on(both, 'no-sandbox'), { ...on(both, 'no-sandbox'), linux: false }].map(exposed), [false, true, false])
})
test('an AppImage is replaced all at once', { skip: process.platform === 'win32' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'rift-')), now = join(dir, 'My Rift.AppImage'), next = join(dir, 'next')
  writeFileSync(now, 'old'); writeFileSync(next, 'new'); replace(next, now)
  assert.equal(readFileSync(now, 'utf8'), 'new'); assert.equal(statSync(now).mode & 0o777, 0o755)
  assert.throws(() => replace(join(dir, 'gone'), now)); assert.equal(readFileSync(now, 'utf8'), 'new'); assert.deepEqual(readdirSync(dir).sort(), ['My Rift.AppImage', 'next'])
})
test('every way to open has its name, its picture and a place in the menu', () => {
  const css = readFileSync(join(import.meta.dirname, '../pages/choose.css'), 'utf8'), main = readFileSync(join(import.meta.dirname, '../src/main.js'), 'utf8')
  for (const [kind, { name }] of Object.entries({ ...EFFECTS, genesis: { name: 'Genesis' } })) {
    assert.ok(statSync(join(import.meta.dirname, `../pages/stills/${kind}.webp`)).size > 1000, kind); assert.ok(css.includes(`stills/${kind}.webp`), kind); assert.ok(main.includes(`${kind}: '${name}'`), kind)
  }
})
test('Genesis breaks the screen with the window first, then its neighbours, then theirs', () => {
  const at = (x, y = -1) => [x - 1, y, x + 1, y + 2], far = (rooms, first) => { const { way, longest } = ways(rooms, first); assert.ok(way.every(w => w[2] <= longest)); return way.map(w => Math.round(w[2] * 100) / 100) }
  assert.deepEqual(far([at(0)]), [0])
  // One on each side, and one behind the right one.
  assert.deepEqual(far([at(0), at(-2), at(2), at(4)]), [0, 1, 1, 3])
  // Around a corner it goes through the screen between them, not straight across where there's none.
  const [, , corner] = ways([at(0), at(2), at(2, 1)]).way; assert.deepEqual(corner, [1, 1, 2])
  // The window isn't always on the first, and one that touches no other still gets its turn.
  assert.deepEqual(ways([at(-2), at(0)], 1).way, [[-1, 0, 1], [0, 0, 0]]); assert.deepEqual(far([at(0), at(5)]), [0, 4])
})

test('The sound of a stream fits into the bar on top', () => {
  for (const w of [640, 900, 1440, 3840]) for (const n of [1, 2]) {
    const { bounds: b, small } = pill(w, { n, height: 36, buttons: 132 })
    assert.ok(b.x >= 0 && b.x + b.width <= w - 132 - 110, `${w} ${n}`); if (!small) assert.ok(b.x >= w / 2 + 100, 'beside the title in the middle')
  }
  assert.equal(pill(1440, { n: 2, height: 36, buttons: 132 }).small, false); assert.equal(pill(900, { n: 2, height: 36, buttons: 132 }).small, true)
  // VoidSync as a column has a bar of its own there.
  const column = { x: 900, width: 540 }, { bounds: b } = pill(1440, { n: 2, height: 36, buttons: 132, column }); assert.ok(b.x > 900 && b.x + b.width < 1440 - 132)
  assert.equal(pill(1000, { n: 2, height: 36, buttons: 132, column: { x: 680, width: 320 } }).small, true)
})
