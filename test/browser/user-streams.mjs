/** Streaming to two people: one encoder for both, two sound devices that go on and off by themselves, a webcam, and who’s watching */
import { board, ok, pal, run } from './lib.mjs'

await run(async ({ mk, shot }) => {
  // Keeps every connection of a page, to see what it really sends.
  const watched = { type: 'stream', w: 720, h: 520 }, peek = c => c.addInitScript(() => { const P = RTCPeerConnection; window.lines = []; window.RTCPeerConnection = class extends P { constructor(...a) { super(...a); window.lines.push(this) } } })
  const people = []
  for (const n of ['mira', 'zoe', 'kai']) { const p = await mk(n); await peek(p.context()); people.push(p) }
  const [a, b, c] = people
  await pal(a, b); await pal(a, c)
  for (const p of people) { await board(p, [watched]); await p.waitForSelector('.live-empty') }
  const kbd = p => p.keyboard.press('Escape')
  // Everything is chosen beforehand.
  await a.click('.live-empty .as-link'); await a.click('.live-form >> text=Microphone'); await a.click('.live-form >> text=Second sound device')
  const pick = a.locator('.live-form select[aria-label="Second sound device"]')
  await a.waitForFunction(() => document.querySelector('select[aria-label="Second sound device"]')?.options.length > 2)
  ok('without a second device it can’t start', await a.locator('.live-form .primary').isDisabled())
  await pick.selectOption({ index: 2 }); const device = await pick.locator('option:checked').textContent(); await a.waitForTimeout(200); await shot(a, 'options')
  await a.click('.live-form .primary'); await a.waitForSelector('.live-switch.sends >> nth=1')
  ok('microphone and second device are both on', await a.locator('.live-switch.sends').count() === 2)
  // Two viewers.
  for (const p of [b, c]) { await p.click('.live-tile .watch'); await p.waitForFunction(() => document.querySelector('.live-tile.big video')?.videoWidth > 600) }
  const wide = p => p.evaluate(() => document.querySelector('.live-tile.big video').videoWidth), out = () => a.evaluate(async () => { const r = []; for (const l of window.lines) if (l.connectionState === 'connected') for (const s of (await l.getStats()).values()) if (s.type === 'outbound-rtp' && s.mid === '0') r.push(s.frameWidth); return r })
  await a.waitForTimeout(2500); const sizes = await out()
  ok('one encoder has the picture, those of the viewers next to nothing', sizes.filter(w => w > 64).length === 1 && sizes.filter(w => w === 64).length === 2, sizes)
  ok('both get it in full', await wide(b) >= 1280 && await wide(b) === await wide(c), [await wide(b), await wide(c)])
  const frames = p => p.evaluate(async () => { let n = 0; for (const l of window.lines) for (const s of (await l.getStats()).values()) if (s.type === 'inbound-rtp' && s.kind === 'video') n += s.framesDecoded ?? 0; return n }), f = await frames(b); await a.waitForTimeout(1000); ok('it moves', await frames(b) - f > 5, await frames(b) - f)
  // Who's watching.
  await b.waitForSelector('.live-eyes.known'); await b.click('.live-eyes button'); await b.waitForSelector('.live-list')
  ok('viewers see each other', (await b.locator('.live-list li').allInnerTexts()).map(t => t.split('\n').at(-1)).join() === 'You,kai', await b.locator('.live-list li').allInnerTexts()); await shot(b, 'watching'); await kbd(b)
  ok('the list closes', await b.locator('.live-list').count() === 0)
  // What's heard, each by itself.
  const loud = () => b.evaluate(async () => { const t = window.lines.flatMap(l => l.connectionState === 'connected' ? l.getReceivers() : []).find(r => r.track.kind === 'audio').track, x = window.ears ??= new AudioContext(); await x.resume(); const n = x.createMediaStreamSource(new MediaStream([t])), e = x.createAnalyser(), w = new Float32Array(2048); n.connect(e); let top = 0; for (let i = 0; i < 24; i++) { await new Promise(r => setTimeout(r, 60)); e.getFloatTimeDomainData(w); for (const v of w) top = Math.max(top, Math.abs(v)) } n.disconnect(); return top })
  const both = await loud(); await a.click('.live-switch >> nth=0 >> button >> nth=0'); await a.waitForSelector('.live-switch.off'); await a.waitForTimeout(300); const second = await loud()
  ok('the second device is heard without the microphone', both > .02 && second > .02, [both, second])
  await a.click('.live-switch >> nth=1 >> button >> nth=0'); await a.click('.live-bar [aria-label="Stop sending its sound"]'); await a.waitForTimeout(500); const none = await loud(); ok('all off is silent', none < .005, none)
  await a.click('.live-switch >> nth=1 >> button >> nth=1'); await a.waitForSelector('.menu, [role=menu]'); ok('the menu knows which one it is', (await a.locator('[role=menuitem]').allInnerTexts()).some(t => t.trim() === `${device} (now)`), await a.locator('[role=menuitem]').allInnerTexts()); await shot(a, 'devices')
  await a.click(`[role=menuitem] >> text=${device}`); await a.waitForTimeout(500); ok('picking one turns it on', await loud() > .02)
  // The webcam.
  await a.click('.live-switch >> nth=2 >> button >> nth=0'); await b.waitForFunction(() => document.querySelector('.live-face video')?.videoWidth > 100); await b.waitForTimeout(500); ok('the webcam is in the corner', true); await shot(b, 'webcam'); await shot(a, 'streamer')
  await a.click('.live-switch >> nth=2 >> button >> nth=0'); await b.waitForSelector('.live-face', { state: 'detached' })
  // One viewer leaves: the other one gets it encoded for them alone, and sees nothing of the change.
  await c.hover('.live-block'); await c.click('.live-bar .leave'); await a.waitForTimeout(2500); const left = await out(); ok('a single viewer doesn’t need the shared one', left.length === 1 && left[0] > 640, left)
  ok('and only they are listed', await b.locator('.live-eyes button').getAttribute('title') === 'Watching: You')
  const g = await frames(b); await a.waitForTimeout(1000); ok('it still moves', await frames(b) - g > 5)
  await a.click('.live-share.on button >> nth=0'); await b.waitForSelector('text=Stream ended')
}, undefined, ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream=display-media-type=monitor', '--autoplay-policy=no-user-gesture-required'])
