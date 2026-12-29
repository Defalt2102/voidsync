import { spawn } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, BaseWindow, BrowserWindow, ipcMain, screen, WebContentsView } from 'electron'
const here = import.meta.dirname, desk = join(here, '..', '..', 'desktop'), wait = ms => new Promise(r => setTimeout(r, ms)), log = s => appendFileSync(process.env.TRY, s + '\n')
if (process.env.OCC) app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')
const eye = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(here, 'try.ps1')]); let got = []; let buf = ''
eye.stdout.on('data', d => { buf += d; const l = buf.split(/\r?\n/); buf = l.pop(); got.push(...l.map(x => `${Date.now()} ${x}`)) }); eye.stderr.on('data', d => log(`EYE ${d}`))
const V = {
  now: { opacity: .996, thick: false }, plain: { thick: false }, old: {}, thickop: { opacity: .996 },
  dimmed: { thick: false, dim: true }, atonce: { thick: false, once: true }, onceop: { thick: false, opacity: .996, once: true }, away: { thick: false, away: true }, clear: { thick: false, clear: true },
}
app.whenReady().then(async () => {
  const back = new BaseWindow({ show: true, backgroundColor: '#00aa00', frame: false }); back.maximize()
  const v = new WebContentsView(); back.contentView.addChildView(v); const { width, height } = screen.getPrimaryDisplay().bounds; v.setBounds({ x: 0, y: 0, width, height })
  await v.webContents.loadURL('data:text/html,<body style="background:%2300aa00;color:%23063"><h1>behind</h1>'); await wait(6000)
  for (const [name, o] of Object.entries(V)) for (let i = 0; i < 4; i++) {
    const { bounds } = screen.getPrimaryDisplay()
    const w = new BrowserWindow({ ...bounds, show: false, frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: false, resizable: false, skipTaskbar: true, ...(o.thick === false && { thickFrame: false }), webPreferences: { preload: join(desk, 'src', 'own.cjs') } })
    w.setAlwaysOnTop(true, 'screen-saver'); if (o.opacity) w.setOpacity(o.opacity); w.setBounds(bounds)
    w.once('ready-to-show', () => { w.show(); w.focus() })
    const over = new Promise(r => ipcMain.once('own:done', r)); ipcMain.removeAllListeners('own:done'); const done = new Promise(r => ipcMain.once('own:done', r))
    await w.loadFile(join(desk, 'pages', 'capture.html'), { query: { hue: '300', calm: o.dim || o.once || o.away ? 'yes' : 'no' } }); await wait(2500)
    got = []; const t = Date.now()
    if (o.clear) await w.webContents.insertCSS('.capture.leaving > *, .capture.leaving .capture-dark { transition: none !important }')
    if (o.dim) { for (let a = .9; a > 0; a -= .1) { w.setOpacity(a); await wait(18) } }
    if (o.once) w.setOpacity(0)
    if (o.away) w.setBounds({ x: -9000, y: -9000, width: 100, height: 100 })
    if (!o.dim && !o.once && !o.away) { w.webContents.executeJavaScript(`document.querySelector('dialog.capture').dispatchEvent(new Event('cancel', { cancelable: true }))`).catch(() => {}); await Promise.race([done, wait(2000)]); log(`  done after ${Date.now() - t}`) }
    if (o.opacity) w.setOpacity(0)
    w.hide(); await wait(600); w.destroy(); await wait(700)
const seen = []; for (const g of got) { const [at, c] = g.split(' '); if (seen.at(-1)?.c !== c) seen.push({ at: at - t, c }) }
    log(`${name} ${i}: ${seen.slice(0, 14).map(x => `${x.at}:${x.c}`).join(' ')}`)
  }
  eye.kill(); app.quit()
})
