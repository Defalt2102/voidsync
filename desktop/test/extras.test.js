/** Notes from anywhere, blocks in windows of their own, and the clipboard shelf, in the running program. See smoke.test.js for what it needs. */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { pause, start, until } from './drive.js'

const here = join(dirname(fileURLToPath(import.meta.url)), '..'), PORT = 3385, HOME = `http://localhost:${PORT}`
const exe = process.env.VOIDSYNC_EXE, shots = process.env.SHOTS
const shot = async (page, name) => { if (shots) { mkdirSync(shots, { recursive: true }); writeFileSync(join(shots, `${exe ? 'installed' : 'files'}-${name}.png`), await page.picture()) } }

test('notes from anywhere, single blocks and the shelf', { timeout: 120_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'voidsync-x-')), prof = join(dir, 'program')
  mkdirSync(prof); writeFileSync(join(prof, 'voidsync.json'), JSON.stringify({ home: HOME }))
  const server = spawn(process.execPath, ['server/index.ts'], { cwd: join(here, '..'), env: { ...process.env, PORT: String(PORT), DATA_DIR: join(dir, 'server'), DEMO: '1' }, stdio: 'ignore' })
  const args = [...(exe ? [] : [here]), `--user-data-dir=${prof}`, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])]
  const open = more => start(exe ?? createRequire(import.meta.url)('electron'), [...args, ...more], 9385, { VOIDSYNC_QUICK: '1' }), saved = () => JSON.parse(readFileSync(join(prof, 'voidsync.json'), 'utf8'))
  let app
  try {
    await until('the server', () => fetch(HOME))
    app = open([])
    let page = await app.page(HOME)
    await page.see('[name=username]')
    await page.run(() => { localStorage.setItem('voidsync-welcome', 'done') })
    await page.fill('[name=username]', 'extras'); await page.fill('[name=password]', 'correct horse'); await page.click('.auth-card .primary'); await page.see('.empty')
    await page.api('PATCH', '/board', { upsert: [{ id: 'd1', type: 'delivery', x: 48, y: 96, w: 336, h: 432, z: 1, config: { key: 'Ctrl+Alt+J' } }, { id: 'c1', type: 'checklist', x: 480, y: 96, w: 312, h: 168, z: 2, config: { zones: ['Asia/Tokyo'] } }], remove: [] })
    await page.run(() => location.reload()); await pause(1500); await page.see('.block-delivery .deliveries')
    await until('the program knows the keys', () => saved().notes?.keys?.[0] === 'Ctrl+Alt+J')

    // Asked for from outside, the dark screen comes up over everything.
    open(['--note'])
    const note = await app.page('capture.html')
    await note.see('dialog.capture textarea')
    await note.fill('.capture textarea', 'Written over another program')
    await pause(300); await shot(note, 'note')
    await note.run(() => { document.querySelector('.capture textarea').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
    await pause(550); await shot(note, 'note-goes').catch(() => {})
    await until('it lands in the block', () => page.run(() => document.querySelector('.deliveries')?.textContent.includes('Written over another program')))
    await until('the dark screen goes', async () => !(await app.targets()).some(t => t.url.includes('capture.html')))

    // A block in a window of its own, which comes back with the program.
    await page.run(() => { window.open('/?widget=c1', '_blank', 'popup,noopener,width=312,height=168') })
    const widget = await app.page('widget=c1')
    await widget.see('.widget.block-checklist .block-body > *'); await pause(400); await shot(widget, 'widget')
    assert.deepEqual(await widget.run(() => [innerWidth, innerHeight]), [312, 168])
    await until('its place on the board is empty', () => page.run(() => !!document.querySelector('.block-checklist .is-out')))
    await app.stop()
    assert.deepEqual(saved().widgets, ['c1'])
    app = open([])
    page = await app.page(`${HOME}/`)
    const again = await app.page('widget=c1')
    await again.see('.widget.block-checklist .block-body > *')
    await again.click('[aria-label="Back onto the board"]')
    await until('it’s back', async () => !(await app.targets()).some(t => t.url.includes('widget=')) && !saved().widgets.length)

    // Nothing is watched until it's asked for.
    open(['--shelf'])
    const shelf = await app.page('shelf.html')
    await shelf.see('#on'); assert.equal(await shelf.run(() => document.querySelector('#ask').hidden), false); await shot(shelf, 'shelf-asks')
    await shelf.click('#on'); await pause(500)
    const copy = async what => { await shelf.run(async t => { const a = document.createElement('textarea'); a.value = t; document.body.append(a); a.select(); document.execCommand('copy'); a.remove() }, what); await until(`${what} is on the shelf`, () => shelf.run(t => document.querySelector('#list li')?.textContent.includes(t), what), 6000) }
    await copy('First thing'); await copy('https://example.org/second')
    // A picture, as a screenshot would be.
    await shelf.run(async () => { const c = document.createElement('canvas'); c.width = 900; c.height = 500; const g = c.getContext('2d'); g.fillStyle = '#7446e8'; g.fillRect(0, 0, 900, 500); g.fillStyle = '#ffb56b'; g.beginPath(); g.arc(450, 250, 120, 0, 7); g.fill(); window.focus(); await navigator.clipboard.write([new ClipboardItem({ 'image/png': await new Promise(r => c.toBlob(r)) })]) })
    await until('the picture is on the shelf', () => shelf.run(() => document.querySelector('#list li:first-child img')?.naturalWidth > 0), 8000)
    await shot(shelf, 'shelf')
    assert.equal(await shelf.run(() => document.querySelectorAll('#list li').length), 3)
    await shelf.click('#off'); await until('it forgets', () => shelf.run(() => !document.querySelectorAll('#list li').length && !document.querySelector('#ask').hidden))
  } catch (e) { e.message += `\n${app?.said().slice(-3000)}`; throw e } finally {
    await app?.stop(); server.kill(); await pause(500)
    try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }) } catch { /* Windows still holds a file */ }
  }
})
