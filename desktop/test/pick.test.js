/** Choosing what to stream, in the running program. See smoke.test.js for what it needs. */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { pause, start, until } from './drive.js'

const here = join(dirname(fileURLToPath(import.meta.url)), '..'), PORT = 3387, HOME = `http://localhost:${PORT}`
const exe = process.env.VOIDSYNC_EXE, shots = process.env.SHOTS

test('streams: a window or screen is chosen from pictures', { timeout: 90_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'voidsync-p-')), prof = join(dir, 'program')
  mkdirSync(prof); writeFileSync(join(prof, 'voidsync.json'), JSON.stringify({ home: HOME }))
  const server = spawn(process.execPath, ['server/index.ts'], { cwd: join(here, '..'), env: { ...process.env, PORT: String(PORT), DATA_DIR: join(dir, 'server'), DEMO: '1' }, stdio: 'ignore' })
  let app
  try {
    await until('the server', () => fetch(HOME))
    app = start(exe ?? createRequire(import.meta.url)('electron'), [...(exe ? [] : [here]), `--user-data-dir=${prof}`, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])], 9387, { VOIDSYNC_QUICK: '1' })
    const page = await app.page(HOME)
    await page.see('[name=username]')
    await page.run(() => { localStorage.setItem('voidsync-welcome', 'done') })
    await page.fill('[name=username]', 'picker'); await page.fill('[name=password]', 'correct horse'); await page.click('.auth-card .primary'); await page.see('.empty')
    await page.api('PATCH', '/board', { upsert: [{ id: 's1', type: 'stream', x: 48, y: 96, w: 600, h: 500, z: 1, config: {} }], remove: [] })
    await page.run(() => location.reload()); await pause(1500); await page.see('.live-empty .primary')
    const pickers = async () => (await app.targets()).filter(t => t.url.includes('pick.html')).length

    // Changing one's mind is fine.
    await page.click('.live-empty .primary')
    let pick = await app.page('pick.html')
    await pick.see('#list .shot'); await pick.run(() => { setTimeout(() => window.close(), 100) })
    await until('it’s gone', async () => !(await pickers())); await pause(400)
    assert.deepEqual(await page.run(() => [!!document.querySelector('.strip'), document.querySelector('.toasts')?.textContent.trim() ?? '']), [false, ''])

    await page.click('.live-empty .primary')
    pick = await app.page('pick.html')
    await pick.see('#list .shot'); await pick.click('#screen'); await pick.see('#list .shot'); await pick.click('#list button')
    await pick.run(() => { document.querySelector('#sound input').checked = false })
    await pause(300)
    if (shots) { mkdirSync(shots, { recursive: true }); writeFileSync(join(shots, 'pick.png'), await pick.picture()) }
    await pick.run(() => { setTimeout(() => document.querySelector('#go').click(), 100) })
    await until('it’s live, with a picture', () => page.run(() => !!document.querySelector('.strip') && document.querySelector('.live-tile video')?.videoWidth > 0))
    assert.equal(await pickers(), 0)
  } catch (e) { e.message += `\n${app?.said().slice(-3000)}`; throw e } finally {
    await app?.stop(); server.kill(); await pause(500)
    try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }) } catch { /* Windows still holds a file */ }
  }
})
