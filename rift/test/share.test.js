/** Shares a screen, a webcam and a second sound device with the page that stands in for Discord, and a screen with VoidSync. Both ask in their own look, inside the window. */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { pause, until } from '../../desktop/test/drive.js'
import { HOME, seen, setUp, shot } from './rift.test.js'

const windows = process.platform === 'win32'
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
    // Read as it comes, as build machines have nothing to play it on.
    if (s.getAudioTracks().length) { const t = s.getAudioTracks()[0].clone(), r = new MediaStreamTrackProcessor({ track: t }).readable.getReader(), end = Date.now() + 2500; while (Date.now() < end && top <= .02) { const d = await Promise.race([r.read(), new Promise(r => setTimeout(r, 500, {}))]); if (!d.value) continue; const w = new Float32Array(d.value.numberOfFrames); d.value.copyTo(w, { planeIndex: 0, format: 'f32-planar' }); d.value.close(); for (const y of w) top = Math.max(top, Math.abs(y)) } t.stop() }
    return { wide: v.videoWidth, sounds: s.getAudioTracks().length, loud: top > .02 }
  })
  const stop = p => p.run(() => { for (const t of window.shared.getTracks()) t.stop() })
  /** The page closes with it, so it can't answer anymore. */
  const go = p => p.run(() => { setTimeout(() => document.getElementById('go').click(), 50) })
  const page = async () => { const p = await app.page('share.html'); await until('its list', () => p.run(() => !document.body.hidden)); return p }
  try {
    await button.see('button'); await until('room for the button', () => button.run(() => document.body.dataset.come > 0 && innerHeight < 80)); await pause(1200)
    // Windows plays nothing at all without a sound device, so there's nothing to hear on build machines. The last test here has one.
    const silent = windows && !await discord.run(async () => (await navigator.mediaDevices.enumerateDevices()).some(d => d.kind === 'audiooutput')); if (silent) console.log('No sound device here: only looks whether the sound is sent.')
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
    let got = await came(discord); assert.ok(got.wide > 300 && got.sounds === 1 && (got.loud || silent), JSON.stringify(got)); assert.deepEqual([kept().discord.with, kept().discord.device], [true, device])
    // The small bar: mutes it, and makes it quieter.
    const live = async () => (await app.targets()).some(t => t.url.includes('live.html')), small = await app.page('live.html')
    await until('the sound in the bar', () => small.run(() => !document.querySelector('[data-of=device]').hidden)); assert.equal(await small.run(() => document.querySelector('[data-of=sound]').hidden), true, 'only what was chosen')
    const quiet = () => voidsync.run(() => document.documentElement.hasAttribute('data-quiet')); await until('decoration to hold still meanwhile', quiet)
    await pause(400); shot('56-live-bar'); await small.click('[data-of=device] button'); await pause(400); shot('56-live-muted')
    assert.equal((await came(discord)).loud, false, 'muted'); assert.equal(await small.run(() => document.querySelector('[data-of=device] button').ariaPressed), 'true')
    await small.click('[data-of=device] button'); await pause(300); got = await came(discord); assert.ok(got.loud || silent, 'heard again')
    await small.run(() => { const r = document.querySelector('[data-of=device] input'); r.value = 40; r.dispatchEvent(new Event('input')); r.dispatchEvent(new Event('change')) }); await until('it to be remembered', () => kept().discord.loud?.device === 40)
    // It stays with VoidSync open, also as a column on the right, where it's on that one's own bar.
    const rest = () => until('at rest', () => button.run(() => document.querySelector('button').ariaPressed === 'true')), wide = await small.run(() => innerWidth)
    await button.run(() => { program.toggle(false) }); await until('VoidSync', () => seen(voidsync)); await rest(); await pause(1200); shot('56-live-voidsync'); assert.equal(await small.run(() => innerWidth), wide)
    await button.run(() => { program.toggle(true) }); await pause(2500); shot('56-live-column'); await button.run(() => { program.toggle(true) }); await until('Discord', async () => !await seen(voidsync)); await button.run(() => { program.toggle(false) }); await until('VoidSync', () => seen(voidsync)); await rest(); await button.run(() => { program.toggle(false) }); await until('Discord', async () => !await seen(voidsync))
    const plays = async () => (await app.targets()).filter(t => t.url.includes('play.html')).length
    assert.equal(await plays(), 1); await stop(discord)
    await until('the hidden page to go', async () => await plays() === 0); assert.equal(await live(), false, 'the bar goes too')
    await until('decoration to go on', async () => !await quiet())

    // With the PC's sound as well, which only Windows has. Build machines may have none to give, but the device has to be heard all the same.
    if (windows) {
      await ask(discord); p = await page(); await p.click('[data-kind=screen]'); await p.click('#list button'); await p.click('#pc'); await go(p); await until('an answer', () => discord.run(() => window.shared))
      got = await came(discord); assert.ok(got.sounds === 1 && (got.loud || silent), JSON.stringify(got)); await stop(discord); console.log(app.said().split('\n').filter(l => / plays /.test(l)).at(-1))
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

test('With VoidSync over all screens, it asks on the main one', { timeout: 150_000 }, async () => {
  const screens = [{ x: 640, y: 0, width: 800, height: 600 }, { x: 0, y: 100, width: 640, height: 480 }]
  const { app, button, end } = await setUp({ more: [`--screens=${JSON.stringify(screens)}`], config: { effect: 'genesis', notes: { keys: [], hue: '', calm: true } } })
  try {
    const voidsync = await app.page(HOME); await button.see('button'); await until('room for the button', () => button.run(() => document.body.dataset.come > 0 && innerHeight < 80)); await pause(1200)
    await button.click('button'); await until('all screens', () => voidsync.run(() => innerWidth > 1300), 75_000); await pause(800)
    await voidsync.run(() => { navigator.mediaDevices.getDisplayMedia({ video: true }).then(s => { window.shared = s }, e => { window.shared = e.name }) })
    const p = await app.page('share.html'); await until('its list', () => p.run(() => !document.body.hidden)); await pause(2500); shot('54-share-everywhere');
    const [w, h] = await p.run(() => [innerWidth, innerHeight]); assert.ok(w <= 776 && w > 600 && h <= 576 && h > 400, `${w} × ${h}`)
    assert.equal(await p.run(() => document.documentElement.dataset.card), '')
    await p.run(() => { setTimeout(() => document.getElementById('cancel').click(), 50) }); await until('an answer', () => voidsync.run(() => window.shared))
  } catch (e) { shot('58-share-failed'); throw e } finally { await end() }
})

/** With a virtual cable as the only sound device, which is what people use for a second one: what's played there comes in again. `REAL=1`, see the job `sound` in the workflow. */
test('The PC’s sound and a real second device are heard', { timeout: 260_000, skip: !process.env.REAL }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tone-')), file = join(dir, 'tone.wav'), rate = 48_000, b = Buffer.alloc(44 + rate * 4)
  b.write('RIFF', 0); b.writeUInt32LE(36 + rate * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(rate * 4, 40)
  for (let i = 0; i < rate; i++) { const v = Math.round(9000 * Math.sin(2 * Math.PI * 880 * i / rate)); b.writeInt16LE(v, 44 + i * 4); b.writeInt16LE(v, 46 + i * 4) }
  writeFileSync(file, b)
  // A game, so to speak: 880 Hz from another program. The page plays 440 Hz, like a friend's voice in the call.
  const game = !windows ? spawn('sh', ['-c', `while paplay '${file}'; do :; done`], { stdio: 'ignore' }) : spawn('powershell', ['-NoProfile', '-Command', `(New-Object Media.SoundPlayer '${file}').PlayLooping(); Start-Sleep 250`], { stdio: 'ignore' }), { app, discord, voidsync, button, end } = await setUp({ real: true })
  const heard = () => discord.run(async () => {
    const s = window.shared; if (typeof s === 'string') return s
    if (!s.getAudioTracks().length) return { game: 0, call: 0, music: 0, tracks: 0 }
    const t = s.getAudioTracks()[0].clone(), r = new MediaStreamTrackProcessor({ track: t }).readable.getReader(), all = [], end = Date.now() + 4000; let hz = 48000
    while (Date.now() < end) { const d = await Promise.race([r.read(), new Promise(r => setTimeout(r, 500, {}))]); if (!d.value) continue; const w = new Float32Array(d.value.numberOfFrames); hz = d.value.sampleRate; d.value.copyTo(w, { planeIndex: 0, format: 'f32-planar' }); d.value.close(); all.push(...w) }
    t.stop()
    const loud = []; for (let i = 0; i < all.length; i += hz / 4) loud.push(Math.round(Math.max(0, ...all.slice(i, i + hz / 4).map(Math.abs)) * 100)); 
    const w = all.slice(-hz * 2), how = f => { let a = 0, b = 0; w.forEach((v, i) => { a += v * Math.cos(2 * Math.PI * f * i / hz); b += v * Math.sin(2 * Math.PI * f * i / hz) }); return Math.round(Math.hypot(a, b) / (w.length || 1) * 2 * 1e4) / 1e4 }
    return { game: how(880), call: how(440), music: how(660), tracks: 1, loud: loud.join(' ') }
  })
  const share = async (pc, other, then) => {
    await discord.run(() => { window.shared = null; navigator.mediaDevices.getDisplayMedia({ video: true, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }).then(s => { window.shared = s }, e => { window.shared = e.name }) })
    const p = await app.page('share.html'); await until('its list', () => p.run(() => !document.body.hidden)); await p.click('[data-kind=screen]'); await p.click('#list button')
    for (const [id, on] of [['pc', pc], ['with', other]]) if (id !== 'pc' || windows) if ((await p.run(id => document.getElementById(id).ariaChecked, id) === 'true') !== on) await p.click(`#${id}`)
    const device = other && await p.run(() => { const d = document.getElementById('device'); d.selectedIndex = [...d.options].findIndex(o => /cable/i.test(o.textContent)); d.dispatchEvent(new Event('change')); return d.selectedOptions[0]?.dataset.name })
    if (pc && other) { await pause(300); shot('55-share-real') }
    await p.run(() => { setTimeout(() => document.getElementById('go').click(), 50) }); await until('an answer', () => discord.run(() => window.shared), 25_000)
    if (then) { await then(); await pause(3500) }
    // What comes into the hidden page, and whether it plays it.
    const inside = async () => (await app.targets()).some(t => t.url.includes('play.html')) ? (await app.page('play.html')).run(async () => { if (!globalThis.parts) return 'nothing opened'; const a = sound.createAnalyser(), w = new Float32Array(8192), out = []; a.fftSize = 8192; for (const n of parts) { n.connect(a); await new Promise(r => setTimeout(r, 400)); a.getFloatTimeDomainData(w); out.push(Math.max(...w.map(Math.abs)).toFixed(2)); n.disconnect(a) } return { state: sound.state, time: sound.currentTime, rate: sound.sampleRate, tracks: parts.map(n => n.mediaStream.getAudioTracks().map(t => `${t.label} ${t.muted} ${t.readyState} ${JSON.stringify(t.getSettings())}`)), out } }) : null
    const before = await inside(), got = await heard(); console.log('INSIDE', JSON.stringify([before, await inside()])); console.log('HEARD', JSON.stringify({ pc, device, ...got }), app.said().split('\n').filter(l => / plays /.test(l)).at(-1) ?? ''); await discord.run(() => { for (const t of window.shared.getTracks()) t.stop() }); await until('the hidden page to go', async () => !(await app.targets()).some(t => t.url.includes('play.html'))); return got
  }
  try {
    await button.see('button'); await until('room for the button', () => button.run(() => document.body.dataset.come > 0 && innerHeight < 80)); await pause(1200)
    console.log('DEVICES', await discord.run(async () => (await navigator.mediaDevices.enumerateDevices()).map(d => `${d.kind} ${d.label}`).join(' | ')))
    await discord.run(() => { const x = new AudioContext(), o = x.createOscillator(), g = x.createGain(); g.gain.value = .25; o.frequency.value = 440; o.connect(g).connect(x.destination); o.start() })
    const got = { none: await share(false, false), device: await share(false, true), again: await share(false, true), ...(windows && { pc: await share(true, false), both: await share(true, true) }), last: await share(false, true) }
    // In the small bar, while it runs.
    const turn = (of, what) => async () => { const bar = await app.page('live.html'); await until('its place in the bar', () => bar.run(of => !document.querySelector(`[data-of=${of}]`).hidden, of)); await bar.run((of, v) => { const e = document.querySelector(`[data-of=${of}]`), r = e.querySelector('input'); if (v === 'mute') return e.querySelector('button').click(); r.value = v; r.dispatchEvent(new Event('input')); r.dispatchEvent(new Event('change')) }, of, what) }
    got.quiet = await share(false, true, turn('device', 50)); got.muted = await share(false, true, turn('device', 'mute')); if (windows) got.hushed = await share(true, false, turn('sound', 'mute'))
    if (windows) {
      // VoidSync's radio, so to speak: 660 Hz.
      const music = on => voidsync.run(on => { if (!on) return void window.tone.close(); const x = window.tone = new AudioContext(), o = x.createOscillator(), g = x.createGain(); g.gain.value = .25; o.frequency.value = 660; o.connect(g).connect(x.destination); o.start() }, on)
      await button.click('button'); await until('VoidSync', () => seen(voidsync)); await music(true); await pause(1500); await button.click('button'); await until('Discord', async () => !await seen(voidsync)).catch(() => {}); got.music = await share(true, false); await music(false)
      await pause(3000); got.later = await share(true, false, () => music(true))
    }
    assert.equal(got.none.tracks, 0, 'both off sends nothing'); assert.ok(got.device.game > .02, 'the second device is heard'); assert.ok(got.quiet.call > .01 && got.quiet.call < got.last.call / 2, 'quieter'); assert.ok(got.muted.game < .001, 'muted'); if (!windows) return
    assert.ok(got.pc.game > .02, 'the PC’s sound is heard'); assert.ok(got.pc.call < got.pc.game / 20, 'and the call isn’t in it'); assert.ok(got.both.game > .02, 'both together'); assert.ok(got.pc.music < .002, 'VoidSync is quiet'); assert.ok(got.hushed.game < .001, 'the PC’s sound muted')
    assert.ok(got.music.music > .02 && got.music.game > .02, 'what VoidSync plays is in the PC’s sound'); assert.ok(got.music.call < got.music.game / 20, 'still without the call'); assert.ok(got.later.music > .02 && got.later.call < got.later.game / 20, 'also when it starts after the stream')
  } catch (e) { shot('57-share-failed'); throw e } finally { game.kill(); await end() }
})
