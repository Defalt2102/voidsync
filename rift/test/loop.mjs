/** When is the call in the PC's sound? 880 Hz comes from another program, 440 Hz from here. Windows only: `electron rift/test/loop.mjs`, writes to the file in `OUT`. */
import { app, BrowserWindow, desktopCapturer, session } from 'electron'
import { spawn } from 'node:child_process'
import { appendFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')
const say = (...a) => { const l = a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' '); console.log(l); if (process.env.OUT) appendFileSync(process.env.OUT, `LOOP ${l}\n`) }
const rate = 48_000, b = Buffer.alloc(44 + rate * 4), file = join(tmpdir(), 'tone880.wav')
b.write('RIFF', 0); b.writeUInt32LE(36 + rate * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(rate * 4, 40)
for (let i = 0; i < rate; i++) { const v = Math.round(9000 * Math.sin(2 * Math.PI * 880 * i / rate)); b.writeInt16LE(v, 44 + i * 4); b.writeInt16LE(v, 46 + i * 4) }
writeFileSync(file, b)
const game = spawn('powershell', ['-NoProfile', '-Command', `(New-Object Media.SoundPlayer '${file}').PlayLooping(); Start-Sleep 100`], { stdio: 'ignore' })
if (process.env.OFF) app.commandLine.appendSwitch('disable-features', 'RestrictOwnAudioAddChromiumBack')
const pauseThen = async (ms, f) => { await new Promise(r => setTimeout(r, ms)); return f() }
void app.whenReady().then(async () => {
  const site = createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end('<p>x') }); await new Promise(r => site.listen(0, '127.0.0.1', r)); const at = `http://localhost:${site.address().port}`
  const page = async (name, o = {}, id = 'loopbackWithoutChrome') => {
    const s = session.fromPartition(name); s.setPermissionRequestHandler((_c, _w, done) => done(true)); s.setPermissionCheckHandler(() => true)
    s.setDisplayMediaRequestHandler((_r, answer) => void desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } }).then(([video]) => answer({ video, audio: id })))
    const w = new BrowserWindow({ width: 400, height: 300, webPreferences: { partition: name, backgroundThrottling: false }, ...o }); await w.loadURL(at); return w
  }
  const take = async (w, { play = false, more = {}, video = 'true' } = {}) => w.webContents.executeJavaScript(`(async () => { try {
    const s = await navigator.mediaDevices.getDisplayMedia({ video: ${video}, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, ...${JSON.stringify(more)} } }), t = s.getAudioTracks()[0]
    if (${play}) { const x = window.x = new AudioContext(); x.createMediaStreamSource(new MediaStream([t])).connect(x.destination) }
    const r = new MediaStreamTrackProcessor({ track: t.clone() }).readable.getReader(), all = [], end = Date.now() + 2000; let hz = 48000
    while (Date.now() < end) { const d = await Promise.race([r.read(), new Promise(r => setTimeout(r, 400, {}))]); if (!d.value) continue; hz = d.value.sampleRate; const f = new Float32Array(d.value.numberOfFrames); d.value.copyTo(f, { planeIndex: 0, format: 'f32-planar' }); d.value.close(); all.push(...f) }
    const w = all.slice(-hz), how = f => { let a = 0, b = 0; w.forEach((v, i) => { a += v * Math.cos(2 * Math.PI * f * i / hz); b += v * Math.sin(2 * Math.PI * f * i / hz) }); return Math.round(Math.hypot(a, b) / (w.length || 1) * 2e3) / 1e3 }
    const set = t.getSettings(); s.getTracks().forEach(t => t.stop()); window.x?.close(); window.x = null
    return { game: how(880), call: how(440), label: t.label, id: set.deviceId, own: set.restrictOwnAudio } } catch (e) { return e.name + ' ' + e.message } })()`, true)
  const call = await page('call'); await call.webContents.executeJavaScript(`(() => { const x = new AudioContext(), o = x.createOscillator(), g = x.createGain(); g.gain.value = .25; o.frequency.value = 440; o.connect(g).connect(x.destination); o.start() })()`, true)
  await new Promise(r => setTimeout(r, 6000))
  if (process.env.OFF) {
    say('without adding pages back: the page of the call', await take(call)); const h = await page('hidden', { show: false }); h.webContents.setAudioMuted(true); say('hidden', await take(h)); say('hidden, plays', await take(h, { play: true }))
    const l = await page('plain', { show: false }, 'loopback'); say('loopback', await take(l)); say('loopback, own sound restricted', await take(l, { more: { restrictOwnAudio: true } }))
    // One page’s sound, which goes on playing here.
    session.fromPartition('hidden').setDisplayMediaRequestHandler((_r, answer) => void desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } }).then(([video]) => answer({ video, audio: call.webContents.mainFrame, enableLocalEcho: true })))
    const both = await Promise.all([take(h), pauseThen(700, () => take(l))]); say('one page, still played here', both[0]); say('meanwhile on the speakers', both[1]); say('captured', call.webContents.isBeingCaptured())
    game.kill(); return app.exit()
  }
  say('the page of the call itself', await take(call)); say('again', await take(call))
  const shown = await page('shown'); say('another page', await take(shown)); say('another page that plays it', await take(shown, { play: true })); shown.destroy()
  const hidden = await page('hidden', { show: false }); say('hidden', await take(hidden)); say('hidden, own sound restricted', await take(hidden, { more: { restrictOwnAudio: true } })); say('hidden, small picture', await take(hidden, { video: '{ width: 160, height: 90, frameRate: 1 }' })); hidden.webContents.setAudioMuted(true); say('hidden, muted', await take(hidden)); say('hidden, muted, plays', await take(hidden, { play: true })); hidden.destroy()
  const plain = await page('plain', { show: false }, 'loopback'); say('loopback', await take(plain)); say('loopback, own sound restricted', await take(plain, { more: { restrictOwnAudio: true } })); plain.destroy()
  const file = await page('file', { show: false }); await file.loadFile(join(import.meta.dirname, '..', 'pages', 'play.html')); say('from a file', await take(file)); file.destroy()
  say('the page of the call at the end', await take(call)); game.kill(); app.exit()
}).catch(e => { say('failed', e.stack); app.exit(1) })
