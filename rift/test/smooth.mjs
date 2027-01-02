/** How smoothly Discord runs, in numbers: before VoidSync, with it, closed, and after its page is gone. With REST=1, as node test/smooth.mjs. */
import { pause, until } from '../../desktop/test/drive.js'
import { HOME, seen, setUp } from './rift.test.js'
const { app, discord, button, end } = await setUp({ more: ['--rest=6000', '--doze=12000', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--inspect=9666', ...(process.env.MORE ?? '').split(' ').filter(Boolean)] })
const there = async () => (await app.targets()).some(t => t.url.startsWith(HOME))
try {
  await until('room', () => button.run(() => document.body.dataset.come > 0 && innerHeight < 80)); await pause(1000)
  await discord.run(() => {
    const host = document.createElement('div'); host.style.cssText = 'position:absolute;left:340px;top:60px;right:0;bottom:0;overflow:hidden;contain:strict'
    host.innerHTML = '<style>@keyframes sp{to{rotate:360deg}}@keyframes sh{50%{opacity:.4}}.an{width:20px;height:20px;background:#5865f2;animation:sp 2s linear infinite;display:inline-block}.an.b{animation-name:sh}</style>' + '<div class="an"></div><div class="an b"></div>'.repeat(8) + Array.from({ length: 900 }, (_, i) => `<div class="m"><span><b>Name ${i}</b> <i>12:0${i % 10}</i></span><p>Some message <em>with</em> <a>a link</a> and <code>code ${i}</code></p><ul><li>👍 2</li><li>❤ ${i}</li></ul></div>`).join('')
    document.body.append(host)
    const g = globalThis.gaps = [], l = globalThis.long = []; let last = performance.now()
    const f = t => { const now = performance.now(); g.push([Date.now(), now - last]); last = now; requestAnimationFrame(f) }; requestAnimationFrame(f)
    new PerformanceObserver(x => { for (const e of x.getEntries()) l.push([Math.round(performance.timeOrigin + e.startTime), Math.round(e.duration)]) }).observe({ type: 'longtask' })
  })
  // How long Rift's own program is busy at a time, which is where clicks and keys for Discord come through.
  const info = await (await fetch('http://127.0.0.1:9666/json')).json(), ws = new WebSocket(info[0].webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r })
  let id = 0; const main = code => new Promise(r => { const n = ++id; const on = m => { const d = JSON.parse(m.data); if (d.id === n) { ws.removeEventListener('message', on); r(d.result?.result?.value ?? d) } }; ws.addEventListener('message', on); ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression: code, awaitPromise: true, returnByValue: true, includeCommandLineAPI: true } })) })
  await main(`globalThis.lag = []; { let last = performance.now(); setInterval(() => { const n = performance.now(); if (n - last > 30) lag.push([Date.now(), Math.round(n - last - 5)]); last = n }, 5) } 1`)
  const marks = [], mark = n => marks.push([n, Date.now()])
  await pause(1500); mark('before'); await pause(3000)
  await button.click('button'); let page = await app.page(HOME); await until('VoidSync', () => seen(page)); await page.see('[name=username]')
  await page.run(() => localStorage.setItem('voidsync-welcome', 'done'))
  await page.fill('[name=username]', 'smooth'); await page.fill('[name=password]', 'correct horse'); await page.click('.auth-card .primary'); await page.see('.empty')
  await page.api('PATCH', '/board', { upsert: ['danbooru', 'danbooru', 'danbooru', 'checklist'].map((type, i) => ({ id: `b${i}`, type, x: 24 + (i % 2) * 560, y: 84 + (i > 1) * 420, w: 540, h: 380, z: i + 1, config: type === 'danbooru' ? { mode: 'tags', tags: ['virtual_youtuber'], hide: [], size: 's' } : {} })), remove: [] })
  await page.run(() => { location.reload() }); await page.see('.block-danbooru [draggable=true]'); await pause(3000)
  for (let n = 0; n < Number(process.env.ROUNDS ?? 2); n++) {
    mark('open'); await pause(3000)
    mark('closing'); await button.click('button'); await pause(3000); mark('closed')
    await until('gone', async () => !await there(), 30_000); mark('gone'); await pause(6000)
    mark('opening'); await button.click('button'); page = await app.page(HOME); await until('VoidSync', () => seen(page)); await pause(4000)
  }
  mark('end')
  // Minimised for long enough that both pages are asked to let go of memory, and back.
  const E = `process.getBuiltinModule('module').createRequire(process.cwd() + '/')('electron')`
  await main(`${E}.BaseWindow.getAllWindows().find(w => w.isVisible()).minimize(), 1`); await pause(14_000); mark('restored')
  await main(`${E}.BaseWindow.getAllWindows().find(w => w.isMinimized()).restore(), 1`); await pause(5000); mark('after'); await pause(3000)
  const { g, l } = await discord.run(() => ({ g: gaps, l: long }))
  const lags = JSON.parse(await main('JSON.stringify(lag)'))
  marks.forEach(([n, t], i) => { const to = marks[i + 1]?.[1] ?? 1e15, from = n === 'gone' ? t - 800 : t, x = g.filter(a => a[0] >= from && a[0] < to).map(a => a[1]).sort((a, b) => a - b); if (x.length) console.log(n.padEnd(8), 'frames', x.length, 'fps', (x.length / x.reduce((a, b) => a + b) * 1000).toFixed(1), 'median', x[x.length >> 1].toFixed(0), 'p95', x[Math.floor(x.length * .95)].toFixed(0), 'worst', x.at(-1).toFixed(0), 'long', l.filter(a => a[0] >= from && a[0] < to).map(a => `${a[0] - t}:${a[1]}`).slice(0, 8).join(' '), 'main', lags.filter(a => a[0] >= from && a[0] < to).map(a => `${a[0] - t}:${a[1]}`).slice(0, 12).join(' ')) })
  console.log(app.said().split('\n').filter(x => /RIFT/.test(x)).slice(-20).join('\n'))
} catch (e) { console.error(e, app.said().slice(-2000)) } finally { await end() }
// On Windows, what's printed needs a moment to get out.
setTimeout(() => process.exit(), 1500)
