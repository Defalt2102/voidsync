/** Uses the program on a real Windows, with a window that stands in for Phoenix. `PHOENIX_EXE` is an installed one, else the files here run. */
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { pause, start, until } from '../../desktop/test/drive.js'

const here = join(import.meta.dirname, '..'), PORT = 3388, HOME = `http://localhost:${PORT}`, shots = process.env.SHOTS
const ps = (script, arg) => execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(here, 'test', script), arg], { stdio: 'inherit' })
const shot = name => { if (shots) { mkdirSync(shots, { recursive: true }); ps('screen.ps1', join(shots, `${name}.png`)) } }

test('the chat sits on Phoenix and follows it', { timeout: 240_000, skip: process.platform !== 'win32' }, async () => {
  const os = await import('../src/windows.js'), { choose } = await import('../src/choose.js')
  const dir = mkdtempSync(join(tmpdir(), 'phoenix-')), fake = join(dir, 'Discord.exe')
  ps('fake.ps1', fake)
  let discord = spawn(fake)
  const tellFake = s => writeFileSync(`${fake}.txt`, s)
  const server = spawn(process.execPath, ['server/index.ts'], { cwd: join(here, '..'), env: { ...process.env, PORT: String(PORT), DATA_DIR: join(dir, 'server'), DEMO: '1' }, stdio: 'ignore' })
  const exe = process.env.PHOENIX_EXE, app = start(exe ?? createRequire(import.meta.url)('electron'), [...(exe ? [] : [here]), `--user-data-dir=${join(dir, 'prof')}`], 9388)
  /** What Windows says, not what the program thinks: what's in front of Phoenix and belongs to it, the chat first. */
  const phoenix = () => choose(os.list())
  const mine = () => { const p = phoenix(); return p ? os.owned(p.h).filter(h => os.shown(h) && os.above(h, p.h)).map(h => ({ h, ...os.frame(h) })).sort((a, b) => b.width - a.width) : [] }
  const inside = () => { const p = phoenix(), f = p && os.frame(p.h), [a] = mine(); return a && a.width > 200 && Math.abs(a.x + a.width - f.x - f.width) <= 4 && a.y > f.y && a.y + a.height <= f.y + f.height + 2 && a }
  try {
    await until('the server', () => fetch(HOME))
    const setup = await app.page('setup.html')
    await setup.see('form'); await setup.fill('#home', 'localhost:3388'); await setup.run(() => document.querySelector('form').requestSubmit())

    // At first there's only the button, in the title bar.
    const button = await app.page('button.html')
    const small = await until('the button on Phoenix', () => { const all = mine(); return all.length === 1 && all[0] }), bar = os.frame(phoenix().h)
    assert.ok(small.width < 60 && small.x > bar.x && small.y >= bar.y && small.y + small.height < bar.y + 60, JSON.stringify({ small, bar }))
    await button.see('img'); await pause(1000); shot('0-button')
    await button.click('button')

    let page = await app.page(HOME)
    await page.see('[name=username]')
    await until('the panel on Phoenix', inside)
    shot('1-sign-in')
    await page.run(() => localStorage.setItem('voidsync-welcome', 'done'))
    await page.fill('[name=username]', 'smoke'); await page.fill('[name=password]', 'correct horse'); await page.click('.auth-card .primary')
    const none = await app.page('none.html')
    await none.see('button'); shot('2-no-block')
    page.close()

    // A Chat block turns up on the board, from a browser elsewhere.
    const signed = await fetch(`${HOME}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'smoke', password: 'correct horse' }) })
    assert.ok(signed.ok, `login: ${signed.status}`)
    const put = await fetch(`${HOME}/api/board`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Cookie: signed.headers.getSetCookie().map(c => c.split(';')[0]).join('; ') }, body: JSON.stringify({ upsert: [{ id: 'phoenixchat', type: 'chat', x: 0, y: 0, w: 480, h: 528, z: 1, config: {} }], remove: [] }) })
    assert.ok(put.ok, `board: ${put.status} ${await put.clone().text()}`)
    page = await app.page('?widget=phoenixchat')
    await page.see('.block-chat .tabs')
    await pause(1500); shot('3-chat')

    // Unread shows on the button.
    await page.run(() => navigator.setAppBadge(3))
    
    await until('the count', () => button.run(() => document.querySelector('b').textContent === '3' && !document.querySelector('b').hidden))

    // It follows, hides and comes back.
    tellFake('60 40 940 660')
    await until('it to follow', () => { const p = os.frame(phoenix().h); return p.x > 50 && inside() })
    tellFake('small'); await until('it to hide', () => mine().length === 0)
    tellFake('normal'); await until('it to come back', inside)

    // The button opens and closes it.
    await button.click('button'); await until('only the button', () => { const all = mine(); return all.length === 1 && all[0].width < 60 })
    shot('4-closed')
    await button.click('button'); await until('the chat again', inside)

    // Phoenix ends, and starts again.
    tellFake('close'); await until('Phoenix to end', () => !phoenix()); await pause(1500)
    assert.equal(app.kid.exitCode, null, 'it still runs')
    discord = spawn(fake)
    await until('the panel on the new one', inside)
    await (await app.page('?widget=phoenixchat')).see('.block-chat .tabs')
    await pause(1500); shot('5-again')
  } catch (e) { shot('failed'); console.error(app.said().slice(-3000)); throw e } finally { await app.stop(); server.kill(); discord.kill() }
})
