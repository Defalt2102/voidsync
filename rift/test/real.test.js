/** The installed program with Discord's real page, as far as one gets without an account. */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { pause, start, until } from '../../desktop/test/drive.js'

test('Discord’s real page', { skip: !process.env.RIFT_EXE, timeout: 120_000 }, async () => {
  const prof = join(mkdtempSync(join(tmpdir(), 'rift-')), 'prof'); mkdirSync(prof); writeFileSync(join(prof, 'voidsync.json'), JSON.stringify({ home: 'http://localhost:9' }))
  const shot = name => process.env.SHOTS && (mkdirSync(process.env.SHOTS, { recursive: true }), process.platform !== 'win32' ? execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'x11grab', '-video_size', '1400x900', '-i', process.env.DISPLAY, '-frames:v', '1', join(process.env.SHOTS, `${name}.png`)]) : execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(import.meta.dirname, 'screen.ps1'), join(process.env.SHOTS, `${name}.png`)]))
  const app = start(process.env.RIFT_EXE, [`--user-data-dir=${prof}`, '--use-fake-device-for-media-stream'], 39_321)
  try {
    const discord = await app.page('discord.com'), button = await app.page('button.html')
    await until('the sign-in', () => discord.run(() => !!document.querySelector('input[name=password]')), 60_000)
    await pause(2500); shot('20-discord-sign-in')
    const it = await discord.run(async () => ({
      agent: navigator.userAgent, passkeys: typeof PublicKeyCredential, node: typeof process + typeof require, ours: Object.keys(window).filter(k => /voidsync|program|companion/i.test(k)), wide: innerWidth, notifications: Notification.permission,
      microphone: await navigator.mediaDevices.getUserMedia({ audio: true, video: true }).then(m => m.getTracks().map(t => t.readyState), e => e.name),
    }))
    console.log('REAL', JSON.stringify(it))
    assert.doesNotMatch(it.agent, /Electron|Rift|voidsync/i); assert.equal(it.passkeys, 'undefined'); assert.equal(it.node, 'undefinedundefined'); assert.deepEqual(it.ours, [])
    assert.equal(it.notifications, 'granted'); assert.deepEqual(it.microphone, ['live', 'live'])
    assert.ok(await button.run(() => innerHeight > 300), 'the button stands beside it while there’s no server list')
  } catch (e) { shot('20-failed'); console.error(app.said().slice(-3000)); throw e } finally { await app.stop() }
})
