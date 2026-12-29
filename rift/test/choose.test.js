/** Holds the button until the choice of how VoidSync opens appears, and uses all of them. */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { pause, until } from '../../desktop/test/drive.js'
import { hands, seen, setUp, shot } from './rift.test.js'

const NAMES = { rift: 'Rift', hole: 'Black hole', nova: 'Supernova', stars: 'Constellation', dawn: 'Sunrise', meteor: 'Meteor shower' }, ORDER = ['hole', 'nova', 'stars', 'dawn', 'meteor', 'rift']
/** Where each is worth a picture. Windows without a graphics card needs long for each. */
const AT = process.platform === 'win32' ? { hole: [.5], nova: [.56], stars: [.54], dawn: [.48], meteor: [.6] } : { hole: [.5, .78], nova: [.3, .56], stars: [.16, .4, .54, .66], dawn: [.26, .36, .48, .66], meteor: [.16, .4, .6, .7] }
const windows = process.platform === 'win32', xdo = (...a) => execFileSync('xdotool', a.map(String))
test('Holding the button', { timeout: windows ? 600_000 : 330_000 }, async () => {
  const { app, discord, voidsync, button, rift, prof, end } = await setUp()
  const open = async () => (await app.targets()).some(t => t.url.includes('choose.html')), kind = () => JSON.parse(readFileSync(join(prof, 'voidsync.json'), 'utf8')).effect
  /** Presses the left button for that long. */
  const hold = async (ms, name, at = 2000) => {
    if (hands) {
      const [x, y] = await discord.run(() => [screenX + 36, screenY + (outerHeight - innerHeight) + 60])
      if (windows) return execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(import.meta.dirname, 'hold.ps1'), x, y, ms, ...(name && process.env.SHOTS ? [join(process.env.SHOTS, `${name}.png`), at] : [])].map(String), { env: { ...process.env, HOLD: '' } })
      xdo('mousemove', x, y); await pause(200); xdo('mousedown', 1)
      if (name) { await pause(at); shot(name); await pause(ms - at) } else await pause(ms)
      xdo('mouseup', 1); await pause(100); xdo('mousemove', x + 600, y + 500); return
    }
    const send = type => button.run(type => { document.querySelector('button').dispatchEvent(new PointerEvent(type, { button: 0, bubbles: true })) }, type)
    await send('pointerdown'); if (name) { await pause(at); shot(name); await pause(ms - at) } else await pause(ms)
    await send('pointerup'); await button.click('button')
  }
  try {
    await button.see('button'); await until('room for the button', () => button.run(() => innerHeight < 80)); await pause(1500)
    assert.equal(kind(), undefined)

    // Let go too early: neither the choice nor VoidSync.
    await hold(1600, '40-holding', 1300); await pause(900)
    assert.equal(await open(), false); assert.equal(await seen(voidsync), false)
    assert.equal(await button.run(() => document.body.classList.contains('holding')), false)
    // A usual press still opens it, with the rift.
    await button.click('button'); await until('VoidSync', () => seen(voidsync)); await until('at rest', () => button.run(() => document.querySelector('button').ariaPressed === 'true')); await pause(500)
    await button.click('button'); await until('Discord', async () => !await seen(voidsync)); await pause(500)

    for (const [i, name] of ORDER.entries()) {
      await hold(3500, i ? '' : '41-nearly', 2700)
      const choice = await app.page('choose.html'); await until('its pictures', () => choice.run(() => document.activeElement?.dataset.kind))
      assert.equal(await seen(voidsync), false, 'letting go doesn’t open it')
      assert.deepEqual(await choice.run(() => [...document.querySelectorAll('button')].map(b => b.innerText.split('\n')[0])), Object.values(NAMES))
      assert.equal(await choice.run(() => document.querySelector('[aria-checked=true]').dataset.kind), ['rift', ...ORDER][i])
      if (!i) { await until('drawn', () => choice.run(() => { const c = document.querySelector('[data-kind=meteor] canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; return d.some((_, i) => i % 4 === 0 && d[i] + d[i + 1] + d[i + 2] > 720) })); await pause(700); shot('42-choice') }
      // The keyboard walks through them and Escape leaves everything as it was.
      if (i === 1) { await choice.run(() => { setTimeout(() => dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })), 50) }); await until('gone', async () => !await open()); assert.equal(kind(), 'hole'); await hold(3300); await (await app.page('choose.html')).see('[data-kind=nova]') }
      const now = i === 1 ? await app.page('choose.html') : choice; await until('ready', () => now.run(() => document.activeElement?.dataset.kind))
      await now.click(`[data-kind=${name}]`)
      await until('gone', async () => !await open()); assert.equal(kind(), name)
      await rift.run(t => { globalThis.at = -1; if (t) globalThis.hold = t; globalThis.kinds = [] }, process.env.SHOTS && AT[name] ? .5 : 0)
      await button.click('button')
      if (process.env.SHOTS && AT[name]) for (const t of AT[name]) { await rift.run(t => { globalThis.hold = t }, t); await until(`${t}`, () => rift.run(t => Math.abs(globalThis.at - t) < 1e-6, t)); await pause(windows ? 1500 : 250); shot(`43-${name}-${Math.round(t * 100)}`) }
      // The same place, drawn again and again as when it plays: whatever is wrong only while it stands still is gone then.
      if (process.env.SHOTS && AT[name]) { await rift.run(() => { const h = globalThis.hold; globalThis.again = setInterval(() => { globalThis.hold = h + Math.random() * 1e-7 }, 30) }); for (const n of [1, 2]) { await pause(windows ? 900 : 200); shot(`44-${name}-moving-${n}`) } await rift.run(() => clearInterval(globalThis.again)) }
      await rift.run(() => { delete globalThis.hold })
      await until('VoidSync', () => seen(voidsync)); await until('played', () => rift.run(() => globalThis.kinds?.length === 1)); assert.deepEqual(await rift.run(() => globalThis.kinds), [name]); await pause(500)
      await button.click('button'); await until('Discord', async () => !await seen(voidsync)); await pause(500); assert.deepEqual(await rift.run(() => globalThis.kinds), [name, name])
    }
    const frames = await rift.run(() => window.times); console.log('KINDS', JSON.stringify(frames.map(f => ({ n: f.length, ms: Math.round(f.reduce((a, b) => a + b, 0)) }))))
  } catch (e) { shot('failed-choice'); console.error(app.said().slice(-3000)); throw e } finally { await end() }
})
