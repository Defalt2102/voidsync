/** Shares a screen, a webcam and a second sound device with the page that stands in for Discord, and a screen with VoidSync. Both ask in their own look, inside the window. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { pause, until } from '../../desktop/test/drive.js'
import { HOME, seen, setUp, shot } from './rift.test.js'

test('Choosing what to stream', { timeout: 240_000 }, async () => {
  const { app, discord, voidsync, button, prof, end } = await setUp()
  const open = async () => (await app.targets()).some(t => t.url.includes('share.html')), kept = () => JSON.parse(readFileSync(join(prof, 'voidsync.json'), 'utf8')).streams
  /** Asks like Discord does, and says what came of it. */
  const ask = p => p.run(() => { window.shared = null; navigator.mediaDevices.getDisplayMedia({ video: { width: 1280, height: 720, frameRate: 30 }, audio: true }).then(s => { window.shared = s }, e => { window.shared = e.name }) })
  const came = p => p.run(async () => {
    const s = window.shared
    if (!s || typeof s === 'string') return s
    const v = document.createElement('video'); v.muted = true; v.srcObject = s; await v.play()
    let top = 0
    if (s.getAudioTracks().length) { const x = new AudioContext(), a = x.createAnalyser(), w = new Float32Array(2048); await x.resume(); x.createMediaStreamSource(s).connect(a); for (let i = 0; i < 40; i++) { await new Promise(r => setTimeout(r, 50)); a.getFloatTimeDomainData(w); for (const y of w) top = Math.max(top, Math.abs(y)) } }
    return { wide: v.videoWidth, sounds: s.getAudioTracks().length, loud: top > .02 }
  })
  const stop = p => p.run(() => { for (const t of window.shared.getTracks()) t.stop() })
  /** The page closes with it, so it can't answer anymore. */
  const go = p => p.run(() => { setTimeout(() => document.getElementById('go').click(), 50) })
  const page = async () => { const p = await app.page('share.html'); await until('its list', () => p.run(() => !document.body.hidden)); return p }
  try {
    await button.see('button'); await until('room for the button', () => button.run(() => innerHeight < 80)); await pause(1200)
    // Discord asks, and nothing is shared if they change their mind.
    await ask(discord); let p = await page()
    assert.equal(await p.run(() => document.documentElement.dataset.look), 'discord')
    assert.deepEqual(await p.run(() => [...document.querySelectorAll('[role=tab]')].filter(t => !t.hidden).map(t => t.textContent)), ['Applications', 'Entire screen', 'Webcam'])
    await p.click('[data-kind=screen]'); await pause(700); shot('50-share-discord')
    await p.run(() => { setTimeout(() => dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })), 50) }); await until('gone', async () => !await open())
    await until('an answer', () => discord.run(() => window.shared)); assert.match(await came(discord), /NotAllowedError|AbortError|NotReadableError/)

    // A screen, with a second sound device.
    await ask(discord); p = await page(); await p.click('[data-kind=screen]'); await p.click('#list button')
    if (await p.run(() => document.getElementById('with').ariaChecked) !== 'true') await p.click('#with')
    assert.equal(await p.run(() => document.getElementById('go').disabled), true, 'no device yet')
    const device = await p.run(() => { const d = document.getElementById('device'); d.selectedIndex = 1; d.dispatchEvent(new Event('change')); return d.selectedOptions[0].dataset.name })
    if (await p.run(() => !document.getElementById('pc').hidden && document.getElementById('pc').ariaChecked === 'true')) await p.click('#pc')
    await pause(300); shot('51-share-device'); await go(p); await until('an answer', () => discord.run(() => window.shared))
    let got = await came(discord); assert.ok(got.wide > 300 && got.sounds === 1 && got.loud, JSON.stringify(got)); assert.deepEqual([kept().discord.with, kept().discord.device], [true, device])
    const plays = async () => (await app.targets()).filter(t => t.url.includes('play.html')).length
    assert.equal(await plays(), 1); await stop(discord)
    await until('the hidden page to go', async () => await plays() === 0)

    // With the PC's sound as well, which only Windows has. Build machines may have none to give, but the device has to be heard all the same.
    if (process.platform === 'win32') {
      await ask(discord); p = await page(); await p.click('[data-kind=screen]'); await p.click('#list button'); await p.click('#pc'); await go(p); await until('an answer', () => discord.run(() => window.shared))
      got = await came(discord); assert.ok(got.loud, JSON.stringify(got)); await stop(discord); console.log(app.said().split('\n').filter(l => / plays /.test(l)).at(-1))
      await until('the hidden page to go', async () => await plays() === 0); await ask(discord); p = await page(); await p.click('#pc'); await p.click('[data-kind=screen]'); await p.click('#list button'); await go(p); await until('an answer', () => discord.run(() => window.shared)); await stop(discord); await until('the hidden page to go', async () => await plays() === 0)
    }

    // The webcam as the picture. What was chosen last is still there.
    await ask(discord); p = await page(); assert.equal(await p.run(() => document.getElementById('device').selectedOptions[0].dataset.name), device); await p.click('#with')
    await p.click('[data-kind=cam]'); await p.click('#list button'); await until('its picture', () => p.run(() => document.querySelector('.shot video')?.currentTime > .3)); await pause(300); shot('52-share-webcam')
    await go(p); await until('an answer', () => discord.run(() => window.shared)); got = await came(discord); assert.ok(got.wide > 300, JSON.stringify(got)); await stop(discord)
    assert.equal(await discord.run(() => window.scripts.length), 0, 'Discord’s page learns nothing')

    // VoidSync asks: its own look, and neither webcam nor devices, as its page has them itself.
    await button.click('button'); await until('VoidSync', () => seen(voidsync)); await until('at rest', () => button.run(() => document.querySelector('button').ariaPressed === 'true')); await pause(500)
    await ask(voidsync); p = await page(); assert.equal(await p.run(() => document.documentElement.dataset.look), 'voidsync')
    assert.deepEqual(await p.run(() => [...document.querySelectorAll('[role=tab], .switch')].filter(t => !t.hidden && t.id !== 'pc').map(t => t.textContent)), ['Applications', 'Entire screen'])
    await p.click('[data-kind=screen]'); await pause(700); shot('53-share-voidsync')
    if (await p.run(() => !document.getElementById('pc').hidden)) await p.click('#pc')
    await p.click('#list button'); await go(p); await until('an answer', () => voidsync.run(() => window.shared)); got = await came(voidsync); assert.ok(got.wide > 300, JSON.stringify(got)); await stop(voidsync)
  } catch (e) { shot('59-share-failed'); throw e } finally { await end() }
})

test('With VoidSync over all screens, it asks on the main one', { timeout: 90_000 }, async () => {
  const screens = [{ x: 640, y: 0, width: 800, height: 600 }, { x: 0, y: 100, width: 640, height: 480 }]
  const { app, button, end } = await setUp({ more: [`--screens=${JSON.stringify(screens)}`], config: { effect: 'genesis', notes: { keys: [], hue: '', calm: true } } })
  try {
    const voidsync = await app.page(HOME); await button.see('button'); await until('room for the button', () => button.run(() => innerHeight < 80)); await pause(1200)
    await button.click('button'); await until('all screens', () => voidsync.run(() => innerWidth > 1300)); await pause(800)
    await voidsync.run(() => { navigator.mediaDevices.getDisplayMedia({ video: true }).then(s => { window.shared = s }, e => { window.shared = e.name }) })
    const p = await app.page('share.html'); await until('its list', () => p.run(() => !document.body.hidden)); await pause(2500); shot('54-share-everywhere'); console.log('SEE', await p.run(() => JSON.stringify([document.visibilityState, document.querySelector('main').getBoundingClientRect().width, getComputedStyle(document.body).opacity, document.querySelectorAll('#list li').length, document.getAnimations().map(a => a.playState + a.currentTime)])))
    const [w, h] = await p.run(() => [innerWidth, innerHeight]); assert.ok(w <= 776 && w > 600 && h <= 576 && h > 400, `${w} × ${h}`)
    assert.equal(await p.run(() => document.documentElement.dataset.card), '')
    await p.run(() => { setTimeout(() => document.getElementById('cancel').click(), 50) }); await until('an answer', () => voidsync.run(() => window.shared))
  } catch (e) { shot('58-share-failed'); throw e } finally { await end() }
})
