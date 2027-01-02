import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { addresses, fromDiscord } from '../src/carry.js'
import { COLOUR, findEnd, findIcon, findPlace, findSide, shape } from '../src/discord.js'
import { docked, fits, high, known, MOST } from '../src/dock.js'
import { landing, layout, paneWide, pill } from '../src/layout.js'
import { course, measure, table } from '../src/meter.js'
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
test('one block beside Discord, and everything else shares the rest', () => {
  for (const [w, h] of [[640, 480], [1400, 900], [3840, 2160]]) for (const turned of [false, true]) for (const open of [false, true]) {
    const pane = paneWide(w, .27, open ? (turned ? 400 : 340) : null), p = layout(w, h, { pane, turned, open, side: 340, bar: 36 })
    if (!pane) { assert.ok(open && w < 1900); continue }
    assert.deepEqual(p.pane, { x: w - pane, y: 36, width: pane, height: h - 36 }); assert.ok(pane >= 300 && p.discord.x + p.discord.width <= w - pane && p.discord.width > 0, `${w}: ${JSON.stringify(p)}`)
    assert.equal(p.voidsync.x + p.voidsync.width, w - pane); assert.equal(p.drop.x + p.drop.width, open && turned ? p.voidsync.x : w - pane)
  }
  assert.deepEqual([paneWide(1400, .27, 340), paneWide(1920, .27, 340) > 0], [0, true], 'VoidSync never gets as narrow as on a phone for it')
})
test('the dock has what people chose, or what most would want', () => {
  const at = (id, type, board, title) => ({ id, type, board, title }), all = known([at('g', 'group'), at('c', 'chat'), at('r', 'radio', 'two'), at('n', 'note', 'two', 'Shopping'), at('x', 'brandnew')], [{ id: 'main', name: 'Home' }, { id: 'two', name: 'Music' }])
  assert.deepEqual(all.map(b => [b.id, b.title, b.board]), [['x', 'Block', 'Home'], ['c', 'Chat', 'Home'], ['r', 'Radio', 'Music'], ['n', 'Shopping', 'Music']])
  assert.deepEqual(docked(all).map(b => b.id), ['r', 'c']); assert.deepEqual(docked(all, ['n', 'gone', 'c']).map(b => b.id), ['n', 'c']); assert.deepEqual(docked(all, []), [])
  assert.ok(fits(480) >= 1 && fits(480) < MOST && fits(900) >= MOST); assert.equal(high(0, 0), 0); assert.ok(high(0, 3) > 0)
})
test('the place for the button is found before anything shows there', () => {
  const C = [[22, 33, 27], [33, 22, 27], [27, 33, 22]]
  for (const [k, light] of [[1, false], [1.25, true]]) {
    const W = 120 * k, H = 180 * k, hit = (x, y, l, t) => (x >= l * k && x < (l + 2) * k && y >= t * k && y < (t + 12) * k ? C[Math.floor((y / k - t) / 4)] : null)
    const at = findPlace(paint(W, H, (x, y) => (hit(x, y, 16, 40) ?? hit(x, y, 54, 68) ?? [18, 18, 20]).map(n => (light ? 255 - n : n))), W, H, k)
    assert.deepEqual([at.x, at.y, at.size].map(Math.round), [16, 40, 40]); assert.equal(at.list, light ? 'rgb(237,237,235)' : 'rgb(18,18,20)')
  }
  assert.equal(findPlace(new Uint8Array(120 * 180 * 4).fill(20), 120, 180, 1), null)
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
test('the resource report adds up what belongs together', () => {
  const m = (pid, type, secs, mb, more) => ({ pid, type, name: '', cpu: { cumulativeCPUUsage: secs }, memory: { workingSetSize: mb * 1024 }, ...more }), named = new Map([[1, 'Program'], [3, 'Discord']])
  assert.deepEqual(table([m(1, 'Browser', 5, 90), m(2, 'GPU', 10, 100), m(3, 'Tab', 20, 800)], [m(1, 'Browser', 5.1, 90), m(2, 'GPU', 12, 110), m(3, 'Tab', 21, 820), m(4, 'Tab', 1, 30), m(5, 'Utility', 0, 20, { serviceName: 'network.mojom.NetworkService' })], 10, named),
    ['Drawing: 20.0 % of a core, 110 MB', 'Discord: 10.0 % of a core, 820 MB', 'Other pages: 10.0 % of a core, 30 MB', 'Program: 1.0 % of a core, 90 MB', 'Network: 0.0 % of a core, 20 MB', 'Together (5): 41.0 % of a core, 1070 MB'])
})

test('the report says what changed while it measured', async () => {
  assert.equal(course(['closed', 'closed', 'open', 'open']), 'closed\nfrom second 2 on: open')
  let n = 0
  const gpu = () => [{ pid: 2, type: 'GPU', cpu: { cumulativeCPUUsage: n++ }, memory: { privateBytes: 1024 } }, ...(n > 1 ? [{ pid: 3, type: 'Tab', cpu: { cumulativeCPUUsage: 1 }, memory: { privateBytes: 1024 } }] : [])]
  const app = { getVersion: () => '1', getAppMetrics: gpu, getGPUFeatureStatus: () => ({}) }
  const said = await measure({ app, screen: { getAllDisplays: () => [] }, named: () => new Map(n > 1 ? [[3, 'VoidSync']] : []), state: () => (n > 1 ? 'open' : 'closed'), seconds: 2 })
  // What opened meanwhile has its name, and each second its own number.
  assert.match(said, /closed\nfrom second 1 on: open/); assert.match(said, /VoidSync: [\d.]+ % of a core/); assert.match(said, /second by second: \d+ \d+$/)
})
