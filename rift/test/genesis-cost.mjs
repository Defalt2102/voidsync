/** Whether Genesis works the way Windows draws, and how long it takes to prepare: `ANGLE=d3d11-warp electron test/genesis-cost.mjs`, without needing a graphics card. */
import { appendFileSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { app, BrowserWindow } from 'electron'

const say = line => { console.log(line); if (process.env.PROBE) appendFileSync(process.env.PROBE, `${line}\n`) }
app.commandLine.appendSwitch('use-angle', process.env.ANGLE ?? 'swiftshader'); app.commandLine.appendSwitch('ignore-gpu-blocklist'); app.commandLine.appendSwitch('enable-unsafe-swiftshader'); app.commandLine.appendSwitch('disable-gpu-shader-disk-cache')
void app.whenReady().then(async () => {
  const site = createServer((q, r) => { const js = q.url === '/genesis.js'; r.setHeader('content-type', js ? 'text/javascript' : 'text/html'); r.end(js ? readFileSync(join(import.meta.dirname, '../pages/genesis.js')) : '<canvas></canvas>') })
  await new Promise(r => site.listen(0, '127.0.0.1', r))
  const w = new BrowserWindow({ width: 900, height: 700, webPreferences: { sandbox: true, backgroundThrottling: false } }), c = w.webContents, run = (f, a) => c.executeJavaScript(`(${f})(${JSON.stringify(a)})`)
  c.on('console-message', e => { if (!/Driver Message/.test(e.message)) say(`COST says ${e.message.slice(0, 600)}`) })
  await c.loadURL(`http://127.0.0.1:${site.address().port}/`)
  const made = await run(async () => {
    const { genesis } = await import('/genesis.js'), canvas = document.querySelector('canvas'), from = performance.now(), g = globalThis.g = genesis(canvas, { level: 4, keep: true }); if (!g) return { error: 'It can’t draw this at all.' }
    try { await g.ready() } catch (e) { return { error: e.message.slice(0, 3000), times: g.times } }
    const ready = Math.round(performance.now() - from), one = (x, hue) => { const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const g = c.getContext('2d'); g.fillStyle = hue; g.fillRect(0, 0, 1280, 720); g.fillStyle = '#dde'; for (let i = 0; i < 12; i++) g.fillRect(80 + x, 60 + i * 50, 300 + i * 97 % 500, 18); return c }
    g.place({ view: { x: 0, y: 0, width: 640, height: 360 }, window: { x: 0, y: 0, width: 640, height: 360 } }); g.picture('old', [{ at: [0, 0, 1, 1], source: one(0, '#1a1a1e') }], 1280, 720); g.picture('now', [{ at: [0, 0, 1, 1], source: one(200, '#3a1d63') }], 1280, 720)
    return { ready, times: g.times, error: g.gl.getError() }
  })
  say(`COST ${JSON.stringify(made)}`); let bad = !!made.error
  if (!bad) for (const t of [.05, 2.4, 7, 10.7, 12.6, 15.8, 18.2]) {
    const o = await run(t => { const a = performance.now(); g.draw(t); g.wait(); const first = Math.round(performance.now() - a), b = performance.now(); g.draw(t); g.wait(); return { t, first, again: Math.round(performance.now() - b), error: g.gl.getError(), picture: g.gl.canvas.toDataURL('image/jpeg', .7) } }, t)
    say(`COST ${JSON.stringify({ ...o, picture: undefined })}`); if (o.error) bad = true
    if (process.env.PICTURES) { say(`PICTURE genesis-${t}.jpg`); for (const l of o.picture.split(',')[1].match(/.{1,2000}/g)) say(`PIC:${l}`) }
  }
  app.exit(bad ? 1 : 0)
}).catch(e => { say(`COST failed: ${e.message}`); app.exit(1) })
