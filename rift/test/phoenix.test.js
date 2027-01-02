/** Rift in Discord Phoenix: the plugin for Sunbird, finding its room, and on Windows the program over a window that stands in for Phoenix. */
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, cpSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import vm from 'node:vm'
import { pause, start, until } from '../../desktop/test/drive.js'
import { called, choose, findPill } from '../src/pill.js'

const here = join(import.meta.dirname, '..'), plugin = readFileSync(join(here, 'sunbird', 'voidsync.js'), 'utf8')
/** What Sunbird gives a plugin, as far as this one uses it. */
function sunbird({ saved = {}, without = [], fail = false } = {}) {
  const on = {}, opened = [], toasts = [], button = place => b => { on[place] = b; return Object.assign(() => { delete on[place] }, { update: x => Object.assign(on[place], x) }) }
  const ui = { addServerListButton: button('list'), addAccountButton: button('account'), openUrl: u => { if (fail) throw new Error('No'); opened.push(u) }, toast: t => toasts.push(t) }
  for (const k of without) delete ui[k]
  let schema
  const settings = { define: s => { schema = s; return Object.fromEntries(Object.entries(s).map(([k, v]) => [k, saved[k] ?? v.default])) } }
  // No window, timers or console, like in Sunbird.
  vm.runInNewContext(plugin, { phoenix: { ui, settings, log: { warn: () => {} } } })
  return { on, opened, toasts, set: (k, v) => schema[k].onChange(v) }
}
test('the plugin makes room and opens the one link', () => {
  const s = sunbird(), lines = () => s.on.list.label.split('\n').length
  s.on.list.onPress(); assert.deepEqual(s.opened, ['voidsync-rift://toggle']); assert.ok(called(s.opened))
  assert.deepEqual(Object.keys(s.on), ['list']); assert.ok((lines() - 3) * 14 >= 3 * 40 + 30)
  s.set('blocks', 0); assert.equal(lines(), 3); s.set('blocks', 5); assert.ok((lines() - 3) * 14 >= 5 * 40 + 30)
  s.set('account', true); s.on.account.onPress(); assert.equal(s.opened.length, 2); s.set('account', false); assert.deepEqual(Object.keys(s.on), ['list'])
  const f = sunbird({ fail: true }); f.on.list.onPress(); assert.equal(f.toasts.length, 1)
  const old = sunbird({ without: ['addServerListButton', 'openUrl'], saved: { account: true } }); old.set('blocks', 1); old.on.account.onPress(); assert.equal(old.toasts.length, 1)
  assert.match(plugin, /^\/\/ @permissions links$/m)
})
test('the link says nothing else', () => {
  assert.ok(called(['app', 'voidsync-rift://toggle/']))
  for (const a of ['voidsync-rift://toggle?x', 'voidsync-rift://else', 'x voidsync-rift://toggle']) assert.equal(called([a]), false, a)
})
test('finds Phoenix, and not the old Discord', () => {
  const w = (exe, kind, area = 100) => ({ h: 1, exe, kind, area })
  assert.equal(choose([w('chrome.exe', 'x'), w('DiscordSetup.exe', 'x'), w('Discord.exe', 'Chrome_WidgetWin_1')]), null)
  assert.equal(choose([w('Discord.exe', 'Zed::Window', 5), w('DiscordPTB.exe', 'Zed::Window', 900)]).area, 900)
})

/** A server list as the plugin leaves it, with soft edges as letters have them. */
function rail(scale, { x = 23.6, y = 88, gap = 0, extra = 11, dark = true, bars = true } = {}) {
  const width = Math.round(110 * scale), height = Math.round(420 * scale), p = Buffer.alloc(width * height * 4, 255), [back, pill, ink] = dark ? [[18, 18, 20], [32, 32, 36], [148, 149, 156]] : [[227, 229, 232], [255, 255, 255], [92, 94, 102]]
  const box = (c, l, t, w, h) => { for (let b = Math.floor(t * scale); b < (t + h) * scale && b < height; b++) for (let a = Math.floor(l * scale); a < (l + w) * scale && a < width; a++) { if (a < 0 || b < 0) continue; const part = (n, from, to) => Math.max(0, Math.min(n + 1, to * scale) - Math.max(n, from * scale)), k = part(a, l, l + w) * part(b, t, t + h), i = (b * width + a) * 4; c.forEach((v, n) => { p[i + 2 - n] = Math.round(p[i + 2 - n] * (1 - k) + v * k) }) } }
  box(back, 0, 0, 72, 420); box(pill, 72, 0, 40, 420); box([88, 101, 242], 16, y - 48, 40, 40)
  box(pill, 12, y, 48, 50 + extra * 14)
  if (bars) for (let n = 0; n < 3; n++) for (let g = 0; g < (n === 1 ? 4 : 2); g++) box(ink, x + g * 6.2, y + 5.4 + n * 14, 6.2 - gap, 7.2)
  for (let n = 0, c = [[224, 160, 48], [48, 160, 96], [208, 208, 208]]; n < 3; n++) box(c[n], 16, y + 58 + extra * 14 + n * 48, 40, 40)
  return [p, width, height, scale]
}
test('finds the room the plugin made', () => {
  for (const scale of [1, 1.25, 1.5, 1.75, 2]) for (const dark of [true, false]) for (const o of [{}, { gap: .3 }, { extra: 0 }, { y: 97, x: 29.8 }]) {
    const f = findPill(...rail(scale, { ...o, dark })), y = o.y ?? 88
    assert.ok(f, JSON.stringify({ scale, dark, o }))
    assert.ok(Math.abs(f.x - 16) <= 1, JSON.stringify({ scale, dark, o, f }))
    assert.ok(Math.abs(f.y - y - 5) <= 1 && Math.abs(f.room - (o.extra ?? 11) * 14) <= 2, JSON.stringify({ scale, dark, o, f }))
    assert.equal(f.list, dark ? 'rgb(18,18,20)' : 'rgb(227,229,232)')
  }
  assert.equal(findPill(...rail(1, { bars: false })), null)
  assert.equal(findPill(...rail(1, { y: -12 })), null)
})

test('Rift in the window of Phoenix', { timeout: 240_000, skip: process.platform !== 'win32' }, async () => {
  const os = await import('../src/outside.js'), dir = mkdtempSync(join(tmpdir(), 'rift-p-')), prof = join(dir, 'prof'), fake = join(dir, 'Discord.exe'), shots = process.env.SHOTS, PORT = 20000 + Math.floor(Math.random() * 9000), HOME = `http://localhost:${PORT}`
  const ps = (...args) => execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', ...args], { stdio: 'inherit' })
  ps('-File', join(here, 'test', 'phoenix.ps1'), fake)
  mkdirSync(prof); writeFileSync(join(prof, 'voidsync.json'), JSON.stringify({ home: HOME, phoenix: true, told: true }))
  const shot = name => { if (shots) { mkdirSync(shots, { recursive: true }); ps('-File', join(here, 'test', 'screen.ps1'), join(shots, `phoenix-${name}.png`)) } }
  const server = spawn(process.execPath, ['server/index.ts'], { cwd: join(here, '..'), env: { ...process.env, PORT: String(PORT), DATA_DIR: join(dir, 'server'), DEMO: '1' }, stdio: 'ignore' })
  const exe = process.env.RIFT_EXE, args = [...(exe ? [] : [here]), `--user-data-dir=${prof}`, '--trace', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
  const tell = s => writeFileSync(`${fake}.txt`, s), discord = () => choose(os.list()), press = () => (exe ? ps('-Command', 'Start-Process voidsync-rift://toggle') : void spawn(createRequire(import.meta.url)('electron'), [...args, 'voidsync-rift://toggle'], { stdio: 'ignore' }))
  /** What Windows says, not what the program thinks: its window over Phoenix's, and whose a place inside Phoenix is. */
  const rift = () => { const d = discord(); return d && os.list().find(x => x.exe !== 'Discord.exe' && /^Chrome_/.test(x.kind) && x.pid === app.kid.pid && os.shown(x.h) && os.above(x.h, d.h))?.h }
  const looks = () => (exe ? readFileSync(join(prof, 'trace.txt'), 'utf8') : app.said()).split('\n').filter(l => /RIFT \d+ look/.test(l)).length, point = (x, y) => { const a = os.inner(discord().h); ps('-Command', `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point(${a.x + x}, ${a.y + y})`) }
  const worst = async () => { rmSync(`${fake}.worst`, { force: true }); tell('worst'); return Number(await until('how long it took', () => readFileSync(`${fake}.worst`, 'utf8'))) }
  const over = () => { const r = rift(), d = discord(); return r && JSON.stringify(os.inner(r)) === JSON.stringify(os.inner(d.h)) }
  const whose = (x, y) => { const d = discord(), a = os.inner(d.h), h = os.under(a.x + x, a.y + y); return h === d.h ? 'discord' : h === rift() ? 'rift' : `other ${h}` }
  let old = spawn(fake), app
  try {
    await until('the server', () => fetch(HOME)); await until('Phoenix', discord)
    app = start(exe ?? createRequire(import.meta.url)('electron'), args, 9391)
    let button = await app.page('button.html')
    await until('its window over Phoenix', over)
    await until('the button in the list', () => button.run(() => document.body.dataset.come > 0 && innerHeight > 40))
    await until('the button takes clicks', () => whose(36, 113) === 'rift')
    assert.deepEqual([whose(36, 60), whose(200, 200), whose(600, 300), whose(36, 400)], ['discord', 'discord', 'discord', 'discord'], 'the rest is Discord’s')
    // The hole, and nothing of the plugin's bars.
    await until('the hole', () => button.run(() => getComputedStyle(document.querySelector('button')).backgroundImage !== 'none'))
    assert.equal(await button.run(() => getComputedStyle(document.body).backgroundColor), 'rgb(18, 18, 20)')
    await pause(2500); shot('1-button')

    await button.click('button')
    let page = await app.page(HOME); await page.see('[name=username]')
    await until('VoidSync in Phoenix', () => whose(700, 200) === 'rift', 30_000)
    await pause(4500); shot('2-open')
    assert.deepEqual([whose(200, 200), whose(700, 15), whose(700, 660)], ['discord', 'discord', 'discord'], 'Discord stays around it')
    // A block on the board, so there's something in the dock.
    await page.run(() => { localStorage.setItem('voidsync-welcome', 'done') })
    await page.fill('[name=username]', 'phoenix'); await page.fill('[name=password]', 'correct horse'); await page.click('.auth-card .primary'); await page.see('.empty')
    await page.api('PATCH', '/board', { upsert: [{ id: 'r1', type: 'radio', x: 48, y: 96, w: 336, h: 432, z: 1, config: {} }, { id: 'c1', type: 'checklist', x: 480, y: 96, w: 312, h: 168, z: 2, config: {} }], remove: [] })

    // It goes where Phoenix goes.
    tell('90 60 1000 640'); await until('it follows', over); tell('small'); await until('it hides', () => !rift()); tell('normal'); await until('it comes back', () => over() && whose(700, 200) === 'rift')
    tell('big'); await until('it’s as big', over); await pause(600); shot('3-big'); tell('normal'); await until('it’s small again', over)
    await button.click('button'); await until('Discord alone', () => whose(600, 200) === 'discord'); await until('the dock', () => button.run(() => document.querySelectorAll('nav button').length >= 2))
    await pause(900); shot('4-dock')
    await button.run(() => { document.querySelector('nav button').click() }); await until('a block beside', () => whose(950, 300) === 'rift'); await pause(3500); shot('5-block')
    await button.run(() => { document.querySelector('nav button').click() }); await until('it’s gone', () => whose(950, 300) === 'discord')

    // Scrolled away, the button goes too. It comes back with its place.
    const seen = state => until(`the button ${state}`, async () => (await button.run(() => document.visibilityState)) === state, 6000)
    // VoidSync is closed and its page gone. Discord has nothing to do for Rift then: not a single picture, and nothing holds it up.
    await until('VoidSync’s page is gone', async () => !(await app.targets()).some(t => t.url.startsWith(HOME)), 30_000); await pause(1500)
    assert.notEqual(os.ownerOf(rift()), discord().h, 'the mouse and keyboard of both would be tied together')
    for (const [where, x, y] of [['chat', 700, 300], ['server list', 36, 500]]) {
      point(x, y); await pause(1200); tell('fresh'); const before = looks(); await pause(6000)
      const held = await worst(); console.log('AT REST', where, 'pictures', looks() - before, 'held up for at most', held, 'ms')
      assert.equal(looks() - before, 0, `pictures with the mouse over the ${where}`); assert.ok(held < 120, `${held} ms`)
    }
    const until90 = looks()
    tell('scroll 90'); await seen('hidden'); assert.equal(whose(36, 113), 'discord')
    tell('scroll 0'); await seen('visible'); await until('the button takes clicks again', () => whose(36, 113) === 'rift')
    await pause(2500); console.log('SCROLLED twice, pictures', looks() - until90); assert.ok(looks() > until90 && looks() - until90 <= 14, `${looks() - until90} pictures`)

    // Another program in front lies over both.
    const other = join(dir, 'Other.exe'); cpSync(fake, other); const front = spawn(other), its = await until('another program', () => os.list().find(x => x.exe === 'Other.exe'))
    os.bring(its.h); await until('it covers Rift', () => { const a = os.inner(its.h); return os.under(a.x + 36, a.y + 113) === its.h }); front.kill(); await until('Rift again', () => whose(36, 113) === 'rift')

    // The plugin's own button opens it as well.
    press(); await until('open by the link', () => whose(600, 200) === 'rift', 30_000); press(); await until('closed by the link', () => whose(600, 200) === 'discord', 30_000)

    // Phoenix ends with Rift's window, and starts again.
    tell('close'); await until('Phoenix is gone', () => !discord()); await pause(1500); assert.equal(app.kid.exitCode, null, 'Rift still runs')
    old = spawn(fake); await until('a window for the new one', over); button = await app.page('button.html')
    await until('the button in the new one', () => whose(36, 113) === 'rift'); await button.click('button'); await until('VoidSync in the new one', () => whose(600, 200) === 'rift', 30_000); await pause(4000); shot('6-again')
  } catch (e) { shot('failed'); console.error(app?.said().split('\n').filter(l => !/DevTools|GPU stall/.test(l)).slice(-60).join('\n')); throw e } finally {
    await app?.stop(); server.kill(); old.kill(); await pause(500)
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 })
  }
})
