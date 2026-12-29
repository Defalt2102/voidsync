/** The dark screen for a note goes without a flash of white, whatever is behind it. Only Windows can say, elsewhere it's only looked at how it goes. */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { join } from 'node:path'
import test from 'node:test'
import { pause, until } from '../../desktop/test/drive.js'
import { setUp, shot } from './rift.test.js'

test('a note closes without a white screen', { timeout: 120_000, skip: !process.env.REST }, async () => {
  const { app, again, button, end } = await setUp({ more: ['--rest=60000'] }), white = []
  try {
    await button.see('button'); await pause(2500)
    const usual = (await app.processes('renderer')).length, there = async () => (await app.targets()).some(t => t.url.includes('capture.html'))
    for (let i = 0; i < 3; i++) {
      again(['--note'])
      const note = await app.page('capture.html')
      await note.see('dialog.capture textarea'); await pause(4000); if (!i) shot('14-note-open')
      const all = []; let text = ''
      const eye = process.platform !== 'win32' ? spawn('sh', ['-c', 'echo go; sleep 1; echo 0 0']) : spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(import.meta.dirname, 'flash.ps1'), '4'])
      eye.stdout.on('data', d => { text += d }); const over = new Promise(r => eye.on('close', r))
      await until('the eye', () => text.includes('go'))
      await note.run(() => { document.querySelector('dialog.capture').dispatchEvent(new Event('cancel', { cancelable: true })) }).catch(() => {})
      await over
      for (const l of text.trim().split(/\r?\n/).slice(1)) all.push(l.split(' ').map(Number))
      console.log('WHITE', all.filter(a => a[1]).map(a => `${a[0]}ms:${a[1]}%`).join(' ') || 'never', `of ${all.length} looks`); white.push(Math.max(...all.map(a => a[1])))
      await until('it’s gone', async () => !await there(), 1500)
      await until('its process too', async () => (await app.processes('renderer')).length <= usual)
    }
    assert.ok(Math.max(...white) < 20, `${white} % of the screen was white`)
  } catch (e) { console.error(app.said().slice(-2000)); throw e } finally { await end() }
})
