/** VoidSync beside Discord: the plugin for Sunbird, where the window goes, and on Windows the program beside a window that stands in for Phoenix. See smoke.test.js for what it needs. */
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { pause, start, until } from './drive.js'
import { anchors, called, choose, spot } from '../src/spot.js'

const here = join(dirname(fileURLToPath(import.meta.url)), '..'), PORT = 3387, HOME = `http://localhost:${PORT}`, exe = process.env.VOIDSYNC_EXE

/** What Sunbird gives a plugin, as far as this one uses it. */
function sunbird({ saved = {}, without = [], fail = false } = {}) {
  const on = {}, opened = [], toasts = [], button = place => b => { on[place] = b; return () => { delete on[place] } }
  const ui = { addServerListButton: button('list'), addAccountButton: button('account'), openUrl: u => { if (fail) throw new Error('No'); opened.push(u) }, toast: t => toasts.push(t) }
  for (const k of without) delete ui[k]
  let schema
  const settings = { define: s => { schema = s; return Object.fromEntries(Object.entries(s).map(([k, v]) => [k, saved[k] ?? v.default])) } }
  // No window, timers or console, like in Sunbird.
  vm.runInNewContext(readFileSync(join(here, 'sunbird', 'voidsync.js'), 'utf8'), { phoenix: { ui, settings, log: { warn: () => {} } } })
  return { on, opened, toasts, set: (k, v) => schema[k].onChange(v) }
}
test('the plugin has two buttons that open the one link', () => {
  const s = sunbird()
  s.on.list.onPress(); s.on.account.onPress()
  assert.deepEqual(s.opened, ['voidsync://beside', 'voidsync://beside'])
  assert.ok(called(s.opened)); assert.match(s.on.account.icon, /^<svg/)
  s.set('list', false); assert.deepEqual(Object.keys(s.on), ['account']); s.set('list', true); assert.ok(s.on.list)
  assert.deepEqual(Object.keys(sunbird({ saved: { account: false } }).on), ['list'])
})
test('the plugin gets by with less, and asks for links only', () => {
  const s = sunbird({ without: ['addServerListButton', 'openUrl'] })
  s.set('list', false); s.on.account.onPress(); assert.equal(s.toasts.length, 1)
  const f = sunbird({ fail: true }); f.on.list.onPress(); assert.equal(f.toasts.length, 1)
  assert.match(readFileSync(join(here, 'sunbird', 'voidsync.js'), 'utf8'), /^\/\/ @permissions links$/m)
})
test('the link says nothing else', () => {
  assert.ok(called(['app', '--x', 'voidsync://beside/']))
  for (const a of ['voidsync://beside?x', 'voidsync://else', 'x voidsync://beside', 'https://voidsync://beside']) assert.equal(called([a]), false, a)
})
test('finds Discord, and Phoenix before the old one', () => {
  const w = (exe, kind, area = 100) => ({ h: 1, exe, kind, area })
  assert.equal(choose([w('chrome.exe', 'Chrome_WidgetWin_1'), w('DiscordSetup.exe', 'x'), w('Rift.exe', 'x')]), null)
  assert.equal(choose([w('Discord.exe', 'Chrome_WidgetWin_1', 900), w('Discord.exe', 'Zed::Window', 5)]).kind, 'Zed::Window')
  assert.equal(choose([w('Discord.exe', 'Zed::Window', 5), w('DiscordPTB.exe', 'Zed::Window', 900)]).area, 900)
})
test('goes beside Discord, or on its right part without room', () => {
  const area = { x: 0, y: 0, width: 1920, height: 1040 }, f = { x: 100, y: 50, width: 1000, height: 800 }
  assert.deepEqual(spot(f, area), { x: 1100, y: 50, width: 820, height: 800 })
  assert.deepEqual(spot(area, area), { x: 768, y: 36, width: 1152, height: 1004 })
  // Where someone put it holds when Discord moves, and stays on the screen.
  const put = anchors(f, { x: 1110, y: 60, width: 600, height: 700 })
  assert.deepEqual(spot({ ...f, x: 50, y: 80 }, area, put), { x: 1060, y: 90, width: 600, height: 700 })
  assert.deepEqual(spot(area, area, put), { x: 1320, y: 10, width: 600, height: 940 })
  const on = anchors(area, { x: 420, y: 40, width: 1500, height: 1000 })
  assert.deepEqual(spot(f, area, on), { x: 420, y: 90, width: 680, height: 760 })
})

test('sits beside Discord and follows it', { timeout: 150_000, skip: process.platform !== 'win32' }, async () => {
  const os = await import('../src/discord.js'), dir = mkdtempSync(join(tmpdir(), 'voidsync-d-')), prof = join(dir, 'program'), fake = join(dir, 'Discord.exe'), shots = process.env.SHOTS
  const ps = (...args) => execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', ...args], { stdio: 'inherit' })
  ps('-File', join(here, 'test', 'fake.ps1'), fake)
  mkdirSync(prof); writeFileSync(join(prof, 'voidsync.json'), JSON.stringify({ home: HOME }))
  const server = spawn(process.execPath, ['server/index.ts'], { cwd: join(here, '..'), env: { ...process.env, PORT: String(PORT), DATA_DIR: join(dir, 'server'), DEMO: '1' }, stdio: 'ignore' })
  const open = more => start(exe ?? createRequire(import.meta.url)('electron'), [...(exe ? [] : [here]), `--user-data-dir=${prof}`, ...more], 9387)
  // Installed, Windows itself has to know the link.
  const press = () => (exe ? ps('-Command', 'Start-Process voidsync://beside') : void open(['voidsync://beside']))
  const shot = name => { if (shots) { mkdirSync(shots, { recursive: true }); ps('-Command', `Add-Type -AssemblyName System.Windows.Forms, System.Drawing; $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $a = New-Object System.Drawing.Bitmap $b.Width, $b.Height; [System.Drawing.Graphics]::FromImage($a).CopyFromScreen(0, 0, 0, 0, $a.Size); $a.Save('${join(shots, `${exe ? 'installed' : 'files'}-beside-${name}.png`)}')`) } }
  const tell = s => writeFileSync(`${fake}.txt`, s), discord = () => choose(os.list())
  /** What Windows says, not what the program thinks: its windows, and whether the big one belongs to Discord and lies above it. */
  const name = exe ? 'voidsync.exe' : 'electron.exe'
  const mine = () => { const d = discord(); return d && os.owned(d.h).filter(h => os.shown(h) && os.above(h, d.h)).map(h => os.frame(h))[0] }, alone = () => os.list().filter(w => w.exe.toLowerCase() === name && os.shown(w.h))
  let old = spawn(fake), app
  try {
    await until('the server', () => fetch(HOME)); await until('Discord', discord)
    app = open(['--hidden']); await until('the program', () => app.targets()); await pause(3000)
    assert.equal(alone().length, 0)
    press()
    const page = await app.page(HOME); await page.see('[name=username]')
    const first = await until('VoidSync beside Discord', mine), d = os.frame(discord().h)
    assert.ok(first.x > d.x + 250 && Math.abs(first.width - d.width * 0.6) < 30, JSON.stringify({ first, d }))
    await pause(800); shot('1')
    tell('60 60 900 620'); await until('it follows', () => { const m = mine(); return Math.abs(m.x - first.x - 40) < 4 && Math.abs(m.y - first.y - 40) < 4 })
    tell('small'); await until('it hides', () => !mine()); assert.equal(alone().length, 0)
    tell('normal'); await until('it comes back', mine)

    press(); await until('it goes', () => !mine()); assert.equal(alone().length, 0)
    press(); await until('it’s there again', mine)
    press(); await until('it goes again', () => !mine())
    // Opened by itself, it's an ordinary window.
    open([]); const own = await until('a window of its own', () => alone()[0])
    await pause(1000); assert.ok(!mine() && os.frame(own.h).width > first.width, JSON.stringify(os.frame(own.h)))
    press(); await until('beside it from there', mine)

    // Discord ends and starts again. The program stays.
    tell('close'); await until('Discord is gone', () => !discord()); await pause(1500)
    assert.equal(app.kid.exitCode, null, 'the program still runs')
    old = spawn(fake); await until('a new Discord', discord); press()
    await until('beside the new one', mine); await (await app.page(HOME)).see('[name=username]'); await pause(800); shot('2')
  } catch (e) { shot('failed'); console.error(app?.said().slice(-3000)); throw e } finally {
    await app?.stop(); server.kill(); old.kill(); await pause(500)
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 })
  }
})
