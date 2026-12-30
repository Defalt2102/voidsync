/** Closing VoidSync with a watchroom or a radio on: they go on in small windows, nothing else stays, and they come back. */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { createServer } from 'node:https'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { pause, until } from '../../desktop/test/drive.js'
import { HOME, memory, seen, setUp, shot } from './rift.test.js'

/** A site with ten minutes of a tone, longer than this takes on a slow computer, as watchrooms and radios only take links that start with https. */
async function tones() {
  const dir = mkdtempSync(join(tmpdir(), 'tone-')), key = join(dir, 'key.pem'), cert = join(dir, 'cert.pem')
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '2', '-subj', '/CN=tone.test'], { stdio: 'ignore', env: { ...process.env, MSYS_NO_PATHCONV: '1' } })
  const n = 8000 * 600, wav = Buffer.alloc(44 + n)
  wav.write('RIFF'); wav.writeUInt32LE(36 + n, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(8000, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write('data', 36); wav.writeUInt32LE(n, 40)
  for (let i = 0; i < n; i++) wav[44 + i] = 128 + 60 * Math.sin(i / 4)
  const server = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (_q, r) => { r.writeHead(200, { 'content-type': 'audio/wav', 'content-length': wav.length, 'access-control-allow-origin': '*' }); r.end(wav) })
  await new Promise(r => server.listen(0, r))
  return server
}

test('music and watchrooms go on in windows of their own', { timeout: 240_000, skip: !process.env.REST }, async () => {
  const tone = await tones(), site = 'https://tone.test', { app, button, prof, end } = await setUp({ more: ['--rest=1500', '--ignore-certificate-errors', `--host-resolver-rules=MAP tone.test:443 127.0.0.1:${tone.address().port}`, '--no-proxy-server'] })
  const homes = async () => (await app.targets()).filter(t => t.type === 'page' && t.url.startsWith(HOME)).map(t => new URL(t.url).search).sort()
  const plays = p => p.run(() => [...document.querySelectorAll('audio, video')].some(e => !e.paused && e.currentTime > 0))
  try {
    await button.see('button'); await pause(1500); await button.click('button')
    let page = await app.page(HOME); await until('VoidSync', () => seen(page)); await page.see('[name=username]')
    await page.run(() => localStorage.setItem('voidsync-welcome', 'done'))
    await page.fill('[name=username]', 'listener'); await page.fill('[name=password]', 'correct horse'); await page.click('.auth-card .primary'); await page.see('.empty')
    const version = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'package.json'), 'utf8')).version
    assert.deepEqual(await page.run(() => window.voidsyncProgram), { name: 'rift', version })
    const room = await page.api('POST', '/rooms', { name: 'Cinema' }), radio = await page.api('POST', '/rooms', { name: 'Late mix', radio: true })
    await page.api('POST', `/rooms/${room.id}/videos`, { url: `${site}/tone.mp3`, later: false }); await page.api('POST', `/rooms/${radio.id}/videos`, { url: `${site}/tone2.mp3`, later: false, title: 'A long tone' })
    await page.api('PATCH', '/board', { upsert: [{ id: 'cinema', type: 'room', x: 24, y: 84, w: 420, h: 420, z: 1, config: { room: room.id } }, { id: 'tuner', type: 'radio', x: 470, y: 84, w: 360, h: 420, z: 2, config: { room: radio.id } }, { id: 'memo', type: 'note', x: 850, y: 84, w: 200, h: 200, z: 3, config: {} }], remove: [] })
    await page.run(() => { location.reload() }); await page.see('.block-room .room'); await page.see('.block-radio .radio'); await pause(1500)
    await page.run(id => { sessionStorage.setItem('voidsync-radio-tuned', id); location.reload() }, String(radio.id)); await page.see('.tuner'); await page.see('.block-room .room')
    await until('it plays', () => plays(page)); await pause(800); shot('30-before')

    await button.click('button'); const closed = Date.now()
    await until('two small windows and nothing else', async () => (await homes()).join() === '?widget=cinema,?widget=tuner', 30_000); console.log('FLOATS', Date.now() - closed, 'ms')
    const cinema = await app.page('widget=cinema'), tuner = await app.page('widget=tuner')
    await until('both play', async () => await plays(cinema) && await plays(tuner)); await pause(1500); assert.ok(await tuner.run(() => !!document.querySelector('.tuner') && document.getElementById('rift-edge').width > 300)); shot('31-floating'); await memory('floating', prof)

    await button.click('button')
    await until('only the whole page is left', async () => (h => h.length === 1 && h[0] === '')(await homes()), 20_000).catch(async e => { throw new Error(`${e.message}: ${await homes()}`) })
    page = await app.page(HOME); await until('back on the board', () => page.run(() => !!document.querySelector('.block-room .room') && !!document.querySelector('.tuner')), 15_000)
    await until('it plays there', () => plays(page)); shot('32-back')

    // Paused, there's nothing to go on.
    for (let i = 0; i < 4; i++) { await page.run(() => { document.querySelector('.tuner [aria-label="Pause for everyone"], .block-room [aria-label="Pause for everyone"]')?.click() }); await pause(700) }
    await button.click('button'); await until('nothing of VoidSync is left', async () => !(await app.targets()).some(t => t.url.startsWith(HOME)), 20_000)
  } catch (e) { shot('failed-float'); console.error(app.said().slice(-2500)); throw e } finally { await end(); tone.closeAllConnections(); tone.close() }
})
