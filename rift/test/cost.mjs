/** How long each way to open takes to prepare and to draw, and whether it works at all. `ANGLE=d3d11-warp electron test/cost.mjs` does it the way Windows does, without needing a graphics card. */
import { appendFileSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { app, BrowserWindow } from 'electron'

const say = line => { console.log(line); if (process.env.PROBE) appendFileSync(process.env.PROBE, `${line}\n`) }
app.commandLine.appendSwitch('use-angle', process.env.ANGLE ?? 'swiftshader'); app.commandLine.appendSwitch('ignore-gpu-blocklist'); app.commandLine.appendSwitch('enable-unsafe-swiftshader')
// Nothing it prepared before counts.
app.commandLine.appendSwitch('disable-gpu-shader-disk-cache')
void app.whenReady().then(async () => {
  const site = createServer((q, r) => { const js = q.url === '/effects.js'; r.setHeader('content-type', js ? 'text/javascript' : 'text/html'); r.end(js ? readFileSync(join(import.meta.dirname, '../pages/effects.js')) : '<canvas></canvas>') })
  await new Promise(r => site.listen(0, '127.0.0.1', r))
  const w = new BrowserWindow({ width: 900, height: 700, webPreferences: { sandbox: true, backgroundThrottling: false } }), c = w.webContents
  await c.loadURL(`http://127.0.0.1:${site.address().port}/`)
  const run = f => c.executeJavaScript(`(${f})()`)
  say(`COST with ${await run(async () => { const m = globalThis.m = await import('/effects.js'), canvas = document.querySelector('canvas'); globalThis.p = m.painter(canvas); globalThis.gl = canvas.getContext('webgl'); const i = gl.getExtension('WEBGL_debug_renderer_info'); return i ? gl.getParameter(i.UNMASKED_RENDERER_WEBGL) : '?' })}`)
  let bad = 0
  for (const kind of await run(() => Object.keys(m.EFFECTS))) {
    const o = await c.executeJavaScript(`(${async kind => {
      const px = new Uint8Array(4), W = 1060, H = 486, end = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px), time = async f => { const a = performance.now(); await f(); return Math.round(performance.now() - a) }
      const picture = new Uint8Array(W * H * 4); for (let i = 0; i < picture.length; i += 4) { const on = (i / 4 / W | 0) % 60 < 14 && i / 4 % W < 500; picture[i] = picture[i + 1] = picture[i + 2] = on ? 220 : 28; picture[i + 3] = 255 }
      const prepares = await time(async () => { await p.ready(kind); p.use(kind) })
      p.set({ box: { x: 0, y: 0, width: W, height: H }, from: { x: 0, y: 40 }, picture, width: W, height: H }, 1, W, H)
      const first = await time(() => { p.draw(.5); end() }), draws = await time(() => { for (let i = 0; i < 6; i++) { p.draw(.3 + i * .1); end() } })
      p.draw(.5); return { prepares, first, draws: Math.round(draws / 6), error: gl.getError(), picture: gl.canvas.toDataURL('image/jpeg', .7) }
    }})(${JSON.stringify(kind)})`).catch(e => ({ error: e.message }))
    say(`COST ${kind}: ${JSON.stringify({ ...o, picture: undefined })}`); if (o.error) bad++
    if (process.env.PICTURES && o.picture) { say(`PICTURE cost-${kind}.jpg`); for (const l of o.picture.split(',')[1].match(/.{1,2000}/g)) say(`PIC:${l}`) }
  }
  app.exit(bad ? 1 : 0)
}).catch(e => { say(`COST failed: ${e.message}`); app.exit(1) })
