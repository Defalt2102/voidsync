/** Uses the program with a page that stands in for Discord. `RIFT_EXE` is an installed one, else the files here run. `SHOTS` is a folder for pictures of the screen. */
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { pause, start, until } from '../../desktop/test/drive.js'

const here = join(import.meta.dirname, '..'), PORT = 20000 + Math.floor(Math.random() * 9000), HOME = `http://localhost:${PORT}`, shots = process.env.SHOTS, windows = process.platform === 'win32'
/** Whether there's a mouse and a keyboard to use: always on Windows, on Linux with `HANDS=1`, a window manager and xdotool. */
const hands = windows || !!process.env.HANDS, ps = (file, n, env) => execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(here, 'test', file), ...n.map(v => String(Math.round(v)))], { env: { ...process.env, ...env }, stdio: 'inherit' })
const xdo = (...a) => execFileSync('xdotool', a.map(v => String(typeof v === 'number' ? Math.round(v) : v)))
/** Goes to the first place, and with four numbers holds the button from there to the second. */
async function mouse(hold, x, y, x2, y2) {
  if (windows) return ps('drag.ps1', [x, y, ...(x2 === undefined ? [] : [x2, y2])], { HOLD: hold && shots ? join(shots, `${hold}.png`) : '' })
  xdo('mousemove', x - 1, y); xdo('mousemove', x, y); await pause(200)
  if (x2 === undefined) return
  xdo('mousedown', 1); await pause(150)
  for (let i = 1; i <= 25; i++) { xdo('mousemove', x + (x2 - x) * i / 25, y + (y2 - y) * i / 25); await pause(40) }
  if (hold) shot(hold)
  await pause(400); xdo('mouseup', 1)
}
async function rightClick(x, y) { if (windows) return ps('right.ps1', [x, y]); xdo('mousemove', x, y); await pause(200); xdo('click', 3); await pause(200); xdo('mousemove', x + 600, y + 400) }
/** Ctrl+Alt and a letter, wherever the keyboard is. */
const keys = k => (windows ? execFileSync('powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('^%${k}')`]) : xdo('key', `ctrl+alt+${k}`))
/** The whole screen, as people see it. */
export function shot(name) {
  if (!shots) return
  mkdirSync(shots, { recursive: true })
  const to = join(shots, `${name}.png`)
  if (windows) execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(here, 'test', 'screen.ps1'), to])
  else execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'x11grab', '-video_size', '1400x900', '-i', process.env.DISPLAY, '-frames:v', '1', to])
}
/** How much of one processor core all processes of the program take while nobody does anything, in percent. */
async function busy(pid) {
  if (windows) return execFileSync('powershell', ['-NoProfile', '-Command', "function T { $n = @{}; Get-Process 'VoidSync Rift' | ForEach-Object { $n[$_.Id] = $_.TotalProcessorTime.TotalMilliseconds }; $n }; $a = T; Start-Sleep 10; $b = T; ($b.Keys | ForEach-Object { [math]::Round(($b[$_] - $a[$_]) / 100, 1) }) -join ' '"], { encoding: 'utf8' }).trim()
  const now = () => Object.fromEntries(readdirSync('/proc').filter(n => /^\d+$/.test(n)).flatMap(n => { try { const c = readFileSync(`/proc/${n}/cmdline`, 'utf8').replaceAll('\0', ' '), t = readFileSync(`/proc/${n}/stat`, 'utf8').split(') ')[1].split(' '); return c.includes(pid) && !c.includes('xvfb') ? [[`${(/--type=(\S+)/.exec(c)?.[1] ?? 'main').slice(0, 8)} ${n}`, Number(t[11]) + Number(t[12])]] : [] } catch { return [] } }))
  const a = now(); await pause(10_000); const b = now()
  return Object.keys(b).map(k => `${k.split(' ')[0]} ${((b[k] - (a[k] ?? 0)) / 10).toFixed(1)}`).join(', ')
}
/** What all processes of the program hold for themselves, in MB. */
export async function memory(when, pid) {
  if (!process.env.MEMORY) return
  await pause(6000)
  console.log('CPU', when, await busy(pid))
  if (windows) return console.log('MEMORY', when, execFileSync('powershell', ['-NoProfile', '-Command', "$p = Get-CimInstance Win32_PerfFormattedData_PerfProc_Process | Where-Object { $_.Name -like 'VoidSync Rift*' }; '' + [math]::Round(($p | Measure-Object WorkingSetPrivate -Sum).Sum / 1MB) + ' in ' + $p.Count + ': ' + (($p | ForEach-Object { [math]::Round($_.WorkingSetPrivate / 1MB) }) -join ' ')"], { encoding: 'utf8' }).trim())
  const all = readdirSync('/proc').filter(n => /^\d+$/.test(n)).flatMap(n => { try { const c = readFileSync(`/proc/${n}/cmdline`, 'utf8').replaceAll('\0', ' '); return c.includes(pid) ? [[(/--type=(\S+)/.exec(c)?.[1] ?? 'main').slice(0, 9), Math.round(Number(/^Pss:\s+(\d+)/m.exec(readFileSync(`/proc/${n}/smaps_rollup`, 'utf8'))[1]) / 1024)]] : [] } catch { return [] } })
  console.log('MEMORY', when, all.reduce((n, a) => n + a[1], 0), 'in', all.length, all.map(a => a.join(' ')).join(', '))
}
/** VoidSync's server and "Discord", and the program with someone signed in. */
export async function setUp({ more = [], /** The sound devices and webcams that are really there. */ real = false, config = {}, demo = true, port = 30000 + Math.floor(Math.random() * 9000) } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'rift-')), prof = join(dir, 'prof')
  const site = createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(readFileSync(join(here, 'test', 'discord.html'))) })
  await new Promise(r => site.listen(0, r))
  const server = spawn(process.execPath, ['server/index.ts'], { /* `SERVER`: another folder with VoidSync. */ cwd: process.env.SERVER ?? join(here, '..'), env: { ...process.env, PORT: String(PORT), DATA_DIR: join(dir, 'server'), DEMO: demo ? '1' : '' }, stdio: 'ignore' })
  await until('the server', () => fetch(HOME))
  mkdirSync(prof); writeFileSync(join(prof, 'voidsync.json'), JSON.stringify({ home: HOME, ...config }))
  const exe = process.env.RIFT_EXE, args = [...(exe ? [] : [here]), `--user-data-dir=${prof}`, `--discord=http://localhost:${site.address().port}`, ...more, ...(real ? [] : ['--use-fake-device-for-media-stream']), /* No graphics card on build machines. */ '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', ...(process.env.SCALE ? [`--force-device-scale-factor=${process.env.SCALE}`] : []), ...(windows || exe ? [] : ['--no-sandbox'])]
  let app = start(exe ?? createRequire(import.meta.url)('electron'), args, port)
  const discord = await app.page(`localhost:${site.address().port}`), voidsync = more.length ? null : await app.page(HOME), button = await app.page('button.html'), rift = await app.page('rift.html'), drop = await app.page('drop.html')
  return { app, prof, again: more => spawn(exe ?? createRequire(import.meta.url)('electron'), [...args, ...more], { stdio: 'ignore' }), discord, voidsync, button, rift, drop, /** Quits it and starts it again, with what it has saved. */ restart: async () => { await app.stop(); app = start(exe ?? createRequire(import.meta.url)('electron'), args, port); return { app, button: await app.page('button.html') } }, end: async () => { await app.stop(); server.kill(); site.close() } }
}
const pressed = b => b.run(() => document.querySelector('button').getAttribute('aria-pressed') === 'true')
export const seen = p => p.run(() => document.visibilityState === 'visible')

export { hands, HOME, mouse }
test('Discord and VoidSync in one window', { timeout: 300_000, skip: !!process.env.REST }, async () => {
  const { app, discord, voidsync, button, rift, drop, prof, again, end } = await setUp()
  /** Presses the button. For pictures, the rift stands still on the way. */
  const riftAt = async (name, stops, press = () => button.click('button')) => {
    if (process.env.STOPS) await rift.run(t => { globalThis.at = -1; globalThis.hold = t }, stops[0])
    await press()
    if (process.env.STOPS) for (const t of stops) { await rift.run(t => { globalThis.hold = t }, t); await until(`${t}`, () => rift.run(t => Math.abs(globalThis.at - t) < 1e-6, t)); await pause(windows ? 1500 : 200); shot(`${name}-${String(Math.round(t * 100)).padStart(2, '0')}`) }
    await rift.run(() => { delete globalThis.hold })
  }
  try {
    await button.see('button')
    // The button found its room in the server list.
    await until('room for the button', () => button.run(() => document.body.dataset.come > 0 && !document.body.style.getPropertyValue('--list') && document.body.style.getPropertyValue('--size') === '40px' && innerHeight < 80))
    await pause(700); shot('1-discord'); await memory('started', prof)
    assert.equal(await seen(voidsync), false)
    assert.deepEqual(await discord.run(() => window.scripts), [], 'nothing of the program in Discord')
    await pause(500)
    const before = await discord.run(() => [innerWidth, innerHeight, location.href].join())

    // No bar of Windows: the window's buttons stand in Discord's, as high as that is, and its own icons made room.
    const bar = await app.page('bar.html')
    await until('Discord’s bar', () => bar.run(() => innerWidth === 132 && innerHeight === 36 && !document.body.classList.contains('own')))
    assert.ok(await discord.run(() => innerWidth - document.querySelector('.trailing_3zSH5d i:last-child').getBoundingClientRect().right >= 130))
    assert.equal(await discord.run(() => getComputedStyle(document.querySelector('.trailing_3zSH5d'), '::after').content), 'none', 'the mark is gone')
    if (hands) {
      const at = () => discord.run(() => [screenX, screenY, innerWidth].join()), was = await at()
      // Not every window manager on Linux lets go of a window that fills the screen.
      if (!windows) { await bar.click('[data-do=max]'); await pause(1200) }
      await mouse('', 700, 16, 760, 190)
      await until('Discord’s bar moves the window', async () => await at() !== was); console.log('MOVED', was, await at())
      await bar.click('[data-do=max]'); await until('it fills the screen again', async () => await at() === was); await pause(1500)
    }

    // A call begins.
    await discord.run(() => window.call())
    const packets = () => discord.run(() => window.packets()), some = await until('the call', async () => await packets() > 20 && packets())

    // The rift.
    await button.click('button')
    await until('VoidSync', async () => await pressed(button) && seen(voidsync))
    await voidsync.see('[name=username]')
    await voidsync.run(() => localStorage.setItem('voidsync-welcome', 'done'))
    await voidsync.fill('[name=username]', 'smoke'); await voidsync.fill('[name=password]', 'correct horse'); await voidsync.click('.auth-card .primary')
    await voidsync.see('.empty')
    await voidsync.api('PATCH', '/board', { upsert: [{ id: 'art', type: 'danbooru', x: 24, y: 84, w: 760, h: 380, z: 1, config: { mode: 'tags', tags: ['virtual_youtuber'], hide: [], size: 's' } }, { id: 'chat', type: 'chat', x: 800, y: 84, w: 360, h: 380, z: 2, config: {} }, { id: 'notes', type: 'delivery', x: 1180, y: 84, w: 300, h: 380, z: 3, config: { key: 'Ctrl+Alt+J' } }], remove: [] })
    await voidsync.run(() => { location.reload() }); await voidsync.see('.block-danbooru [draggable=true]')
    await pause(2500); shot('3-both')
    assert.equal(await voidsync.run(() => innerWidth), Number(before.split(',')[0]) - 340, 'the column with friends and channels stays free')
    assert.equal(await discord.run(() => [innerWidth, innerHeight, location.href].join()), before, 'Discord is as it was')
    await memory('VoidSync open', prof)
    await voidsync.run(() => navigator.setAppBadge(4))
    await until('the count', () => button.run(() => document.querySelector('b').textContent === '4' && !document.querySelector('b').hidden))
    const later = await packets(); assert.ok(later > some, `the call goes on: ${some} ${later}`)

    // Away again, and there and back a few times.
    await riftAt('4-closing', [.2, .4, .55, .7, .85])
    await until('only Discord', async () => !await pressed(button) && !await seen(voidsync)); await pause(300); shot('5-discord-again')
    assert.equal(await discord.run(() => [innerWidth, innerHeight, location.href].join()), before)
    await memory('VoidSync closed', prof)
    if (process.env.STOPS) { await riftAt('2-rift', [.06, .16, .26, .36, .44, .52, .62, .75, .9]); await until('VoidSync', () => seen(voidsync)); await pause(500); await button.click('button'); await until('Discord', async () => !await seen(voidsync)); await pause(500) }
    for (const on of [true, false, true]) { await button.click('button'); await until(`${on}`, async () => await pressed(button) === on && await seen(voidsync) === on); await pause(150) }
    const frames = await rift.run(() => window.times ?? null); if (frames) console.log('FRAMES', JSON.stringify(frames.map(f => ({ n: f.length, ms: Math.round(f.reduce((a, b) => a + b, 0)), slowest: Math.round(Math.max(...f)) }))))

    // An artwork is let go of over Discord, the way the page of the drop zone hears of it.
    await until('both', () => seen(voidsync)); await pause(800)
    const let_go = (type, what, x, y) => drop.run((type, what, x, y) => { const d = new DataTransfer(); d.setData(type, JSON.stringify(what)); dispatchEvent(new DragEvent('drop', { dataTransfer: d, clientX: x, clientY: y })) }, type, what, x, y)
    await let_go('application/x-voidsync-art', { title: 'x', full: `${HOME}/api/nothing`, thumb: 'file:///c:/secret.png' }, 500, 100)
    await pause(500)
    assert.deepEqual(await discord.run(() => window.got), [], 'what isn’t a picture stays out')
    await pause(2600)
    const own = await voidsync.run(async () => {
      const c = Object.assign(document.createElement('canvas'), { width: 300, height: 200 }), g = c.getContext('2d'); g.fillStyle = '#f0a'; g.fillRect(0, 0, 300, 200); g.fillStyle = '#fff'; g.fillRect(100, 60, 100, 80)
      const b = await new Promise(d => c.toBlob(d, 'image/png')), r = await fetch('/api/me/backgrounds', { method: 'POST', headers: { 'Content-Type': 'image/png' }, body: b })
      return r.ok ? `/api/files/${(await r.json()).id}` : `${r.status} ${await r.text()}`
    })
    assert.match(own, /^\/api\/files\//)
    await let_go('application/x-voidsync-picture', { title: 'Stars: over/the sea', src: own }, 500, 100)
    const [got] = await until('the picture in Discord', async () => { const g = await discord.run(() => window.got); return g.length && g })
    assert.match(got.name, /^Stars over the sea\.\w+$/); assert.match(got.type, /^image\//); assert.ok(got.trusted && got.size > 100, JSON.stringify(got))
    await pause(400); shot('6-artwork-in-discord')

    // Links leave for the browser, and neither page can be led elsewhere.
    const where = await discord.run(() => location.href)
    // A real browser would open right on top of what the mouse needs.
    if (!hands) { assert.equal(await discord.run(() => window.open('https://example.org/') === null), true); await discord.run(() => { location.href = 'https://example.org/' }); await pause(500); assert.equal(await discord.run(() => location.href), where) }

    // With a real mouse, both ways.
    if (hands) {
      await discord.run(() => { window.got = []; addEventListener('mousemove', e => { window.off = [e.screenX - e.clientX, e.screenY - e.clientY] }) })
      const size = await discord.run(() => [innerWidth, innerHeight])
      await mouse('', size[0] / 2, size[1] - 20); await mouse('', size[0] / 2 + 9, size[1] - 25)
      const [ox, oy] = await until('the mouse', () => discord.run(() => window.off)), art = await voidsync.run(src => {
        // One of the page's artworks, with a picture that's there.
        const a = Object.assign(document.createElement('div'), { draggable: true, id: 'mine', textContent: 'drag me' })
        a.style.cssText = 'position:fixed;left:300px;top:120px;width:120px;height:80px;background:#f0a;z-index:99999'
        a.addEventListener('dragstart', e => { e.dataTransfer.setData('application/x-voidsync-picture', JSON.stringify({ title: 'By hand', src })) })
        document.getElementById('root').append(a); return true
      }, own)
      assert.ok(art)
      const list = 340
      await mouse('7-dragging-to-discord', ox + list + 360, oy + 160, ox + size[0] * .6, oy + size[1] - 60)
      const [hand] = await until('the picture by hand', async () => { const g = await discord.run(() => window.got); return g.length && g }, 20_000)
      assert.match(hand.name, /^By hand/); assert.ok(hand.y < size[1] - 200, `not on the box for messages: ${hand.y} of ${size[1]}`); await pause(400); shot('8-dropped-in-discord')
      await voidsync.run(() => { document.getElementById('mine').remove() })
      // Room on the board for it.
      await voidsync.api('PATCH', '/board', { upsert: [{ id: 'chat', type: 'chat', x: 2400, y: 84, w: 360, h: 380, z: 2, config: {} }, { id: 'notes', type: 'delivery', x: 2000, y: 84, w: 300, h: 380, z: 3, config: { key: 'Ctrl+Alt+J' } }], remove: [] })
      await voidsync.run(() => { location.reload() }); await voidsync.see('.block-danbooru [draggable=true]'); await pause(2000)
      const pic = await discord.run(() => { const r = document.querySelector('#pic img').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] }), had = await voidsync.api('GET', '/board')
      await mouse('9-dragging-to-voidsync', ox + pic[0], oy + pic[1], ox + size[0] - 220, oy + 260)
      const added = await until('the picture on the board', async () => { const now = await voidsync.api('GET', '/board'); return now.find(b => !had.some(h => h.id === b.id)) }, 20_000)
      console.log('ADDED', JSON.stringify(added).slice(0, 500))
      const src = await until('the picture itself', () => voidsync.run(() => [...document.querySelectorAll('.block-frame img')].find(i => i.naturalWidth)?.src))
      assert.match(src, /\/api\/files\//, 'VoidSync has a copy, not an address that runs out'); await pause(800); shot('10-dropped-in-voidsync')
    }

    // The keys do the same as the button, wherever one is.
    if (hands) for (const on of [false, true]) {
      keys('p')
      await until(`keys ${on}`, async () => await pressed(button) === on && await seen(voidsync) === on); await pause(300)
    }

    // A note from anywhere, also while the program is out of the way.
    await until('the program knows the keys', () => JSON.parse(readFileSync(join(prof, 'voidsync.json'), 'utf8')).notes?.keys?.[0] === 'Ctrl+Alt+J')
    if (hands) {
      await bar.click('[data-do=min]'); await pause(2000)
      keys('j')
    } else again(['--note'])
    const note = await app.page('capture.html')
    await note.see('dialog.capture textarea'); await note.fill('.capture textarea', 'Written over another program'); await pause(700); shot('13-note')
    await note.run(() => { document.querySelector('.capture textarea').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
    await until('it lands in the block', () => voidsync.run(() => document.querySelector('.deliveries')?.textContent.includes('Written over another program')))
    await until('the dark screen goes', async () => !(await app.targets()).some(t => t.url.includes('capture.html')))
    if (hands) { again([]); await until('the window is back', () => seen(voidsync)); await pause(1500) }

    // Calm: no effect.
    await until('both', () => seen(voidsync)); const n = await rift.run(() => (window.times ?? []).length)
    await voidsync.run(() => { document.documentElement.dataset.calm = '' }); await pause(200)
    for (const on of [false, true]) { await button.click('button'); await until(`${on}`, async () => await pressed(button) === on && await seen(voidsync) === on) }
    assert.equal(await rift.run(() => (window.times ?? []).length), n)

    // On its side: a column on the right, and Discord gets narrower instead of being covered.
    await voidsync.run(() => { delete document.documentElement.dataset.calm }); await pause(200)
    const right = () => button.run(() => { document.querySelector('button').dispatchEvent(new PointerEvent('pointerdown', { button: 2, bubbles: true })) })
    const wide = () => Promise.all([discord, voidsync].map(p => p.run(() => innerWidth))), [all] = await wide()
    assert.ok(await seen(voidsync)); again(['--turn']); await until('a column', async () => { const [d, v] = await wide(); return Math.abs(v / all - .4) < .01 && Math.abs(d + v - all) <= 1 }); await pause(900); shot('10-turned')
    await right(); await until('Discord has all of it again', async () => (await wide())[0] === all && !await seen(voidsync))
    await riftAt('10-turned', [.2, .5], right); await until('both', async () => await seen(voidsync) && (await wide())[0] < all); again(['--turn']); await until('above again', async () => (await wide())[0] === all)

    // The right mouse button opens it on the side at once, the left one above. The other one turns it, the same one closes it.
    const side = async () => (await wide())[0] < all
    if (await seen(voidsync)) { await button.click('button'); await until('closed', async () => !await pressed(button) && !await seen(voidsync)) }
    // With a real mouse, wherever the window is.
    if (hands) { const [ox, oy] = await discord.run(() => window.off ?? [0, 0]); await rightClick(ox + 36, oy + 60) } else await right()
    await until('on the side', async () => await seen(voidsync) && await side()); await pause(700); await button.click('button'); await until('turned to above', async () => await seen(voidsync) && !await side())
    await right(); await until('turned to the side', side); await right(); await until('closed again', async () => !await seen(voidsync) && !await side())
    await button.click('button'); await until('above', async () => await seen(voidsync) && !await side())

    // Discord changed, and the CSS doesn't fit anymore: the button stands beside a Discord that works as always.
    assert.ok((await packets()) > later)
    await button.click('button')
    await discord.run(() => { document.cookie = 'changed=1'; location.reload() })
    await until('the button beside it', async () => await button.run(() => innerHeight > 300) && (await discord.run(() => innerWidth)) < Number(before.split(',')[0]), 25_000)
    await until('a bar of its own', async () => await bar.run(() => document.body.classList.contains('own')) && await discord.run(() => innerHeight) === Number(before.split(',')[1]) - 32)
    await pause(500); shot('11-changed'); await button.click('button'); await until('VoidSync', () => seen(voidsync)); await pause(400); shot('12-changed-both')
  } catch (e) { shot('failed'); console.error(app.said().slice(-4000)); throw e } finally { console.log(app.said().split('\n').filter(l => /^RIFT|^Rift:|^Drop:/.test(l)).slice(0, 40).join('\n')); await end() }
})
