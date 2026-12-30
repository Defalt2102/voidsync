/**
 * Starts a VoidSync server and the program, and uses it. `VOIDSYNC_EXE` tests an installed one, else the files here are run.
 * Needs `npm ci` and `npm run build` in the folder above. `SHOTS` is a folder for pictures.
 */
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { pause, start, until } from './drive.js'

const here = join(dirname(fileURLToPath(import.meta.url)), '..'), PORT = 3377, HOME = `http://localhost:${PORT}`
const exe = process.env.VOIDSYNC_EXE, shots = process.env.SHOTS
const shot = async (page, name) => { if (shots) { mkdirSync(shots, { recursive: true }); writeFileSync(join(shots, `${exe ? 'installed' : 'files'}-${name}.png`), await page.picture()) } }

test('asks for the server, then is VoidSync with a companion inside', { timeout: 180_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'voidsync-')), prof = join(dir, 'program')
  const server = spawn(process.execPath, ['server/index.ts'], { cwd: join(here, '..'), env: { ...process.env, PORT: String(PORT), DATA_DIR: join(dir, 'server'), DEMO: '1' }, stdio: 'ignore' })
  const args = [...(exe ? [] : [here]), `--user-data-dir=${prof}`, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])]
  const open = more => start(exe ?? createRequire(import.meta.url)('electron'), [...args, ...more], 9377)
  let app = open([])
  try {
    await until('the server', () => fetch(HOME))
    const setup = await app.page('setup.html')
    await setup.see('form')
    await shot(setup, 'setup')
    await setup.run(() => { document.querySelector('#home').value = 'localhost:3377'; document.querySelector('form').requestSubmit() })

    const page = await app.page(HOME)
    await page.see('[name=username]')
    await page.run(() => { localStorage.setItem('voidsync-welcome', 'done') })
    await page.fill('[name=username]', 'smoke')
    await page.fill('[name=password]', 'correct horse')
    await page.click('.auth-card .primary')
    await page.see('.empty')
    await pause(1000)
    await shot(page, 'voidsync')

    // The page finds a companion, which reads what it should and nothing else.
    const ask = what => page.run(w => new Promise(done => {
      addEventListener('message', e => { if (e.data?.id === 'test' && e.data.voidsync === 'answer') done(e.data) })
      postMessage({ voidsync: 'request2', id: 'test', ...w }, location.origin)
    }), what)
    assert.match((await ask({ url: 'https://example.org/' })).error, /isn’t one VoidSync reads/)
    assert.equal((await ask({ x: 'dark' })).signedIn, false)
    if (process.env.CI) assert.equal((await ask({ url: 'https://www.youtube.com/feeds/videos.xml?channel_id=UC_x5XG1OV2P6uZZ5FSM9Ttw' })).error, undefined)

    const has = await page.run(() => ({ node: typeof require, app: navigator.standalone, push: 'PushManager' in window, may: Notification.permission, mp4: MediaSource.isTypeSupported('video/mp4; codecs="avc1.64001f, mp4a.40.2"') }))
    assert.deepEqual(has, { node: 'undefined', app: true, push: false, may: 'granted', mp4: true })

    const { name, version } = await page.run(() => window.voidsyncProgram)
    assert.equal(name, 'desktop'); assert.match(version, /^\d+\.\d+\.\d+$/)

    // Other sites get a window of their own, without a way into the program.
    await page.run(() => { window.open('http://127.0.0.1:3377/logo.svg', '_blank', 'popup,noreferrer,width=500,height=400') })
    const other = await app.page('127.0.0.1:3377/logo.svg')
    assert.equal(await other.run(() => 'standalone' in navigator || !!window.opener), false)

    // It remembers, also when it starts next to the clock.
    await app.stop()
    assert.equal(JSON.parse(readFileSync(join(prof, 'voidsync.json'), 'utf8')).home, HOME)
    app = open(['--hidden'])
    await pause(6000)
    assert.deepEqual((await app.targets()).filter(t => t.url.startsWith(HOME)), [])
    // Opened a second time, it shows the window.
    const second = open([])
    const again = await app.page(HOME)
    await again.see('.empty')
    assert.equal(second.kid.exitCode ?? 0, 0)
    // Closed, the page goes after a while.
    await again.run(() => { setTimeout(() => window.close(), 100) })
    await until('the page is let go', async () => !(await app.targets()).some(t => t.url.startsWith(HOME)), 60_000)
    // What draws starts over then, and still draws.
    const memory = when => { if (process.platform === 'win32') console.log(when, execFileSync('tasklist', ['/fo', 'csv', '/nh']).toString().split('\n').filter(l => /electron|voidsync/i.test(l)).map(l => l.split('","').at(-1).replace(/[^\d]/g, '') / 1000 | 0).join(' + '), 'MB') }
    memory('Just closed:'); await pause(6000); memory('In the tray:')
    open([])
    const last = await app.page(HOME)
    await last.see('.empty'); await pause(1500)
    assert.ok((await last.picture()).length > 20_000)
    memory('Open again:')
    // Not only the first time, also when it's opened and closed over and over.
    for (let i = 0; i < 4; i++) {
      const p = i ? await app.page(HOME) : last, [was] = await app.processes('GPU')
      await p.run(() => { setTimeout(() => window.close(), 100) })
      await until(`it starts over small, time ${i + 1}`, async () => { const now = await app.processes('GPU'); return now.length && !now.includes(was) && !(await app.targets()).length }, 60_000)
      if (i === 3) { await pause(1500); memory('In the tray after several times:') }
      open([]); const next = await app.page(HOME); await next.see('.empty'); await pause(800)
      assert.ok((await next.picture()).length > 20_000)
    }
    assert.equal(app.kid.exitCode, null)
  } catch (e) { e.message += `\n${app.said().slice(-3000)}`; throw e } finally {
    await app.stop(); server.kill(); await pause(500)
    try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }) } catch { /* Windows still holds a file */ }
  }
})
