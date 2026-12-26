/** "Send to VoidSync" for picture files: what goes into Windows' registry, and that a click there sends. See smoke.test.js for what it needs. */
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { pause, start, until } from './drive.js'
import { asked, entries } from '../src/explorer.js'

const here = join(dirname(fileURLToPath(import.meta.url)), '..'), PORT = 3386, HOME = `http://localhost:${PORT}`, exe = process.env.VOIDSYNC_EXE

test('the menu, as Windows wants it', () => {
  const all = entries({ exe: 'C:\\Users\\a b\\VoidSync.exe', chats: [{ id: 7, name: 'Tom & "Jerry"\r\n[HKEY_CURRENT_USER\\Evil]' }, { id: 8, name: '@shell32.dll,-1' }] }), lines = all.split('\r\n')
  assert.ok(lines.includes('@="\\"C:\\\\Users\\\\a b\\\\VoidSync.exe\\" --send=7 \\"%1\\""'))
  assert.ok(lines.includes('"MUIVerb"="Tom && \\"Jerry\\"  [HKEY_CURRENT_USER\\\\Evil]"'), 'a name stays a name')
  assert.ok(lines.includes('"MUIVerb"="\u200b@shell32.dll,-1"'))
  assert.ok(lines.filter(l => l.startsWith('[')).every(l => /^\[-?HKEY_CURRENT_USER\\Software\\Classes\\(VoidSync\.SendTo|SystemFileAssociations\\\.\w+\\shell\\VoidSync)/.test(l)))
  assert.equal(all.match(/--send=/g).length, 3)
  const none = entries({ exe: 'x', chats: null }).split('\r\n').filter(l => l.startsWith('['))
  assert.ok(none.length === 9 && none.every(l => l.startsWith('[-')))
})
test('only pictures that are there', () => {
  const dir = mkdtempSync(join(tmpdir(), 'voidsync-a-')), pic = join(dir, 'My cat.PNG'), other = join(dir, 'notes.txt')
  writeFileSync(pic, ''); writeFileSync(other, '')
  assert.deepEqual(asked(['app', '--send=5', '--allow-file-access', pic]), { to: 5, file: pic })
  assert.deepEqual(asked(['app', '--send=choose', other]), { to: 'choose', file: undefined })
  assert.equal(asked(['app', pic]), null)
  assert.equal(asked(['app', '--send=5x', pic]), null)
  rmSync(dir, { recursive: true })
})

test('a click sends', { timeout: 120_000 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'voidsync-e-')), prof = join(dir, 'program')
  mkdirSync(prof); writeFileSync(join(prof, 'voidsync.json'), JSON.stringify({ home: HOME }))
  const server = spawn(process.execPath, ['server/index.ts'], { cwd: join(here, '..'), env: { ...process.env, PORT: String(PORT), DATA_DIR: join(dir, 'server'), DEMO: '1' }, stdio: 'ignore' })
  const args = [...(exe ? [] : [here]), `--user-data-dir=${prof}`, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])]
  const open = more => start(exe ?? createRequire(import.meta.url)('electron'), [...args, ...more], 9386, { VOIDSYNC_QUICK: '1' }), saved = () => JSON.parse(readFileSync(join(prof, 'voidsync.json'), 'utf8'))
  let app
  try {
    await until('the server', () => fetch(HOME))
    // The friend is only on the server.
    const signUp = async username => { const r = await fetch(`${HOME}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password: 'correct horse' }) }), cookie = r.headers.get('set-cookie').split(';')[0]; return { id: (await r.json()).id, call: async (m, p, b) => { const r = await fetch(`${HOME}/api${p}`, { method: m, headers: { 'Content-Type': 'application/json', cookie }, body: b && JSON.stringify(b) }), t = await r.text(); return t && JSON.parse(t) } } }
    const ben = await signUp('ben')
    app = open([])
    let page = await app.page(HOME)
    await page.see('[name=username]')
    await page.run(() => { localStorage.setItem('voidsync-welcome', 'done') })
    await page.fill('[name=username]', 'sender'); await page.fill('[name=password]', 'correct horse'); await page.click('.auth-card .primary'); await page.see('.empty')
    const me = await page.api('GET', '/me')
    await page.api('POST', '/friends', { username: 'ben' }); await ben.call('POST', `/friends/${me.id}/accept`)
    const { id: chat } = await page.api('POST', '/conversations', { type: 'dm', userId: ben.id })
    await until('the program knows the chats', () => saved().couriers?.[HOME]?.chats?.[0]?.id === chat)
    assert.deepEqual(await page.api('GET', '/couriers'), [], 'and needs no key for it')

    const jpeg = join(dir, 'My cat, asleep.jpg'), png = join(dir, 'sky.png')
    writeFileSync(jpeg, Buffer.from(await page.run(() => { const c = document.createElement('canvas'); c.width = 1300; c.height = 900; const g = c.getContext('2d'), d = g.createImageData(1300, 900); for (let i = 0; i < d.data.length; i++) d.data[i] = i % 4 === 3 ? 255 : Math.random() * 255; g.putImageData(d, 0, 0); return c.toDataURL('image/jpeg', .9).split(',')[1] }), 'base64'))
    writeFileSync(png, readFileSync(join(here, 'art', 'tray.png')))
    const last = async () => (await ben.call('GET', `/conversations/${chat}/messages`)).at(-1)
    open([`--send=${chat}`, jpeg])
    await until('the picture is in the chat', async () => { const m = await last(); return m?.attachment?.kind === 'image' && m.attachment.w === 1300 })

    // Several files, each by a start of its own.
    open([`--send=${chat}`, jpeg]); open([`--send=${chat}`, png])
    await until('both in one message', async () => (await last()).attachment.items?.length === 2)

    // Choosing the place.
    open(['--send=choose', jpeg])
    await page.see('.send-to .parcel img')
    assert.match(await page.run(() => document.querySelector('.send-to .parcel').textContent), /My cat, asleep/)

    // While nothing of it runs, and without a window coming up.
    const before = (await last()).id
    await app.stop()
    if (exe && process.platform === 'win32') {
      const reg = path => execFileSync('reg', ['query', `HKCU\\Software\\Classes\\${path}`, '/s']).toString()
      assert.match(reg('SystemFileAssociations\\.jpg\\shell\\VoidSync'), /VoidSync\.SendTo/)
      const menu = reg('VoidSync.SendTo'); console.log(menu)
      assert.match(menu, /MUIVerb\s+REG_SZ\s+ben/)
      // What the Explorer shows for the file, and what a click runs.
      const shown = execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(here, 'scripts', 'menu.ps1'), png]).toString(); console.log(shown)
      assert.match(shown, /Send to VoidSync\r?\n  > ben\r?\n  > -\r?\n  > Somewhere else/)
      const line = menu.match(/REG_SZ\s+(".*--send=\d+ "%1")/)[1].replace('%1', png)
      spawn('cmd.exe', ['/d', '/s', '/c', `"${line.replace('--send', '--remote-debugging-port=9386 --send')}"`], { windowsVerbatimArguments: true, stdio: 'ignore', env: { ...process.env, VOIDSYNC_QUICK: '1' } })
    } else app = open([`--send=${chat}`, png])
    await until('sent from a cold start', async () => (await last()).id > before, 25_000)
    assert.ok(!(await (await fetch('http://127.0.0.1:9386/json/list')).json()).some(t => t.url.startsWith(HOME)), 'no window')
    if (exe && process.platform === 'win32') execFileSync('taskkill', ['/IM', 'VoidSync.exe', '/F'], { stdio: 'ignore' })
  } catch (e) { console.log(app?.said().slice(-3000)); throw e } finally {
    await app?.stop().catch(() => {}); server.kill(); await pause(500)
    try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }) } catch { /* Windows still holds a file */ }
  }
})
