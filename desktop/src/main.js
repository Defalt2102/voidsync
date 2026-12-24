/** VoidSync as a Windows program: the page comes from your own server, everything else a browser and the companion do is here. */
import { app, BrowserWindow, Menu, Notification, Tray, desktopCapturer, dialog, globalShortcut, ipcMain, nativeImage, session, shell } from 'electron'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { change, config } from './config.js'
import { companion } from './companion.js'
import { findServer } from './find.js'
import { fetchWith } from './net.js'
import { dress, openSites } from './sites.js'
import * as win from './windows.js'

const here = join(dirname(fileURLToPath(import.meta.url)), '..')
app.setName('VoidSync')
app.setAppUserModelId('voidsync.desktop')
// For trying things out beside the real one.
const apart = app.commandLine.getSwitchValue('user-data-dir')
if (apart) app.setPath('userData', apart)
// Sites that see an unknown browser turn it away or show a page that says so. This is the Chrome that Electron is made of.
app.userAgentFallback = app.userAgentFallback.replace(/ (Electron|VoidSync|voidsync-desktop)\/\S+/g, '')
// A server in the home network without https. Browsers hold back videos and copying there, though the person typed in that address.
if (/^http:\/\/(?!localhost|127\.)/.test(config().home)) app.commandLine.appendSwitch('unsafely-treat-insecure-origin-as-secure', config().home)

if (!app.requestSingleInstanceLock()) app.quit()
else void app.whenReady().then(start)
app.on('second-instance', () => (config().home ? win.front() : win.openSetup()))
app.on('before-quit', win.quitting)
app.on('window-all-closed', () => { if (!config().tray || !config().home) app.quit() })

let helper = null, tray = null, muted = false, unread = 0
const icons = {}

function start() {
  const s = session.defaultSession
  Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: 'VoidSync', submenu: [
    { role: 'reload' }, { role: 'forceReload', accelerator: 'CmdOrCtrl+F5' }, { label: 'Load again', accelerator: 'F5', click: (_i, w) => w?.webContents.reload() },
    { role: 'zoomIn', accelerator: 'CmdOrCtrl+Plus' }, { role: 'zoomIn', accelerator: 'CmdOrCtrl+=' }, { role: 'zoomOut' }, { role: 'resetZoom' },
    { role: 'togglefullscreen', accelerator: 'F11' }, { role: 'toggleDevTools' }, { role: 'close' },
    { label: 'Settings', accelerator: 'CmdOrCtrl+,', click: () => win.openSettings() },
    { label: 'Back', accelerator: 'Alt+Left', click: (_i, w) => { const h = w?.webContents.navigationHistory; if (h?.canGoBack()) h.goBack() } },
  ] }]))
  openSites(s, () => config().home, win.isOurs)
  permissions(s)
  helper = companion({
    dir: join(here, 'built'), session: s, fetch: fetchWith(s, dress), find: id => BrowserWindow.getAllWindows().find(w => w.webContents.id === id)?.webContents,
    pages: {
      list: () => win.homes().filter(w => win.isHome(w.webContents.getURL())).map(w => ({ id: w.webContents.id, url: w.webContents.getURL(), main: w === win.mainWindow() })),
      send: (id, m) => win.homes().find(w => w.webContents.id === id)?.webContents.send('companion', m),
      front: win.front,
    },
  })
  win.rules(helper.menu)
  helper.start()
  messages()
  for (const n of ['tray', 'tray-new', 'icon']) icons[n] = nativeImage.createFromPath(win.art(`${n}.png`))
  tray = new Tray(icons.tray)
  tray.on('click', win.front)
  drawTray()
  shortcuts()
  if (config().home) watchMain(win.openMain({ hidden: process.argv.includes('--hidden') }))
  else win.openSetup()
}

/* ---------- What pages may do ---------- */

function permissions(s) {
  const HOME = new Set(['notifications', 'media', 'display-capture', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen', 'pointerLock', 'background-sync', 'window-management', 'speaker-selection', 'persistent-storage'])
  // Players and other sites, in blocks and in windows of their own.
  const ANY = new Set(['fullscreen', 'clipboard-sanitized-write', 'mediaKeySystem', 'storage-access', 'top-level-storage-access', 'pointerLock'])
  const may = (what, url) => ANY.has(what) || (HOME.has(what) && win.isHome(url))
  s.setPermissionRequestHandler((_c, what, answer, d) => {
    if (what === 'openExternal') return answer(/^(ms-settings|mailto):/.test(d.externalURL ?? ''))
    answer(may(what, d.requestingUrl ?? ''))
  })
  s.setPermissionCheckHandler((_c, what, origin) => may(what, origin))
  // "Share the sound of a tab" in a radio.
  s.setDisplayMediaRequestHandler((req, answer) => {
    void (async () => {
      if (!req.frame || !win.isHome(req.frame.url)) return answer(null)
      const which = await win.chooseSound(win.mainWindow())
      if (!which) return answer(null)
      if (which !== 'all') return answer({ video: which.webContents.mainFrame, audio: which.webContents.mainFrame, enableLocalEcho: true })
      const [screen] = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })
      answer({ video: screen, audio: 'loopback' })
    })().catch(() => { try { answer(null) } catch { /* it was answered */ } })
  })
}

/* ---------- What pages say to the program ---------- */

const settings = () => ({ ...config(), version: app.getVersion(), companion: helper.version, start: app.getLoginItemSettings({ args: ['--hidden'] }).openAtLogin, packaged: app.isPackaged, taken })
function messages() {
  ipcMain.handle('companion', (e, m) => {
    const f = e.senderFrame
    if (!f || !win.isOurs(e.sender.id)) return { error: 'This page isn’t connected.' }
    return helper.ask(m, { frameId: f === e.sender.mainFrame ? 0 : f.frameTreeNodeId, origin: f.origin, tab: { id: e.sender.id, url: e.sender.getURL() } })
  })
  const fromHome = f => (e, ...a) => { if (e.senderFrame && e.senderFrame === e.sender.mainFrame && win.isOurs(e.sender.id) && win.isHome(e.senderFrame.url)) f(...a) }
  ipcMain.on('front', fromHome(() => win.front()))
  ipcMain.on('badge', fromHome((n, picture) => {
    unread = Number(n) || 0
    win.mainWindow()?.setOverlayIcon(unread && String(picture).startsWith('data:image/png') ? nativeImage.createFromDataURL(picture) : null, unread ? `${unread} unread` : '')
    drawTray()
  }))
  ipcMain.on('toast', fromHome(t => { if (config().toasts) toast(t) }))

  const own = f => (e, ...a) => { if (!e.senderFrame || !win.isOwn(e.senderFrame.url)) throw new Error('No.'); return f(...a) }
  ipcMain.handle('own:get', own(settings))
  ipcMain.handle('own:set', own(what => {
    if ('start' in what) app.setLoginItemSettings({ openAtLogin: !!what.start, args: ['--hidden'] })
    for (const k of ['tray', 'toasts']) if (k in what) change({ [k]: !!what[k] })
    if (what.keys) { const keys = {}; for (const k of ['show', 'mini', 'mute']) keys[k] = String(what.keys[k] ?? config().keys[k]).slice(0, 60); change({ keys }); shortcuts() }
    drawTray()
    return settings()
  }))
  ipcMain.handle('own:home', own(async text => {
    const found = await findServer(text, (u, o) => session.defaultSession.fetch(u, o))
    if (found.error) return found
    const before = config().home
    if (before !== found.home) change({ home: found.home, reminders: {} })
    // This one is only read when the program starts.
    if (before !== found.home && /^http:\/\/(?!localhost|127\.)/.test(found.home) && app.isPackaged) { app.relaunch(); win.quitting(); setTimeout(() => app.quit(), 100); return found }
    setTimeout(() => { win.reload(); watchMain(win.mainWindow()); helper.start(); win.closeSetup(); drawTray() }, 50)
    return found
  }))
  ipcMain.handle('own:setup', own(() => win.openSetup()))
  ipcMain.handle('own:forget', own(async () => {
    const host = new URL(config().home).hostname, s = session.defaultSession
    for (const c of await s.cookies.get({})) if (c.domain.replace(/^\./, '') !== host) await s.cookies.remove(`https://${c.domain.replace(/^\./, '')}${c.path}`, c.name).catch(() => {})
    await s.cookies.flushStore()
  }))
}

/* ---------- Notifications ---------- */

const shown = new Map()
function toast({ title, body, to, icon }) {
  if (win.homes().some(w => w.isFocused())) return
  shown.get(to)?.close()
  const n = new Notification({ title: String(title).slice(0, 200), body: String(body ?? '').slice(0, 300), icon: String(icon).startsWith('data:image/') ? nativeImage.createFromDataURL(icon) : icons.icon, silent: true })
  shown.set(to, n)
  n.on('click', () => { shown.delete(to); win.goTo(String(to)) })
  n.on('close', () => { if (shown.get(to) === n) shown.delete(to) })
  n.show()
}
function watchMain(w) {
  w?.on('focus', () => { for (const n of shown.values()) n.close(); shown.clear() })
  w?.on('tucked', () => {
    if (config().told) return
    change({ told: true })
    new Notification({ title: 'VoidSync is still running', body: 'It’s next to the clock, so messages reach you. Right-click it there to quit, or change this in its settings.', icon: icons.icon, silent: true }).show()
  })
  if (muted) w?.webContents.setAudioMuted(true)
}

/* ---------- Next to the clock ---------- */

function mute(on = !muted) {
  muted = on
  for (const w of BrowserWindow.getAllWindows()) w.webContents.setAudioMuted(muted)
  drawTray()
}
app.on('browser-window-created', (_e, w) => { if (muted) w.webContents.setAudioMuted(true) })
function drawTray() {
  if (!tray) return
  tray.setImage(unread ? icons['tray-new'] : icons.tray)
  tray.setToolTip(`VoidSync${unread ? `, ${unread} unread` : ''}${muted ? ' (muted)' : ''}`)
  const k = config().keys, ready = !!config().home, key = name => (taken[name] ? {} : { accelerator: k[name] || undefined, registerAccelerator: false })
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open VoidSync', click: () => (ready ? win.front() : win.openSetup()), ...key('show') },
    { label: 'Mini window on top', enabled: ready, click: win.toggleMini, ...key('mini') },
    { label: 'Mute VoidSync', type: 'checkbox', checked: muted, click: () => mute(), ...key('mute') },
    { type: 'separator' },
    { label: 'Settings', click: win.openSettings },
    { label: 'Quit', click: () => app.quit() },
  ]))
}
/** Which shortcuts another program holds, or that don't exist. */
let taken = {}
function shortcuts() {
  globalShortcut.unregisterAll()
  taken = {}
  const does = { show: () => (config().home ? win.toggleMain() : win.openSetup()), mini: win.toggleMini, mute: () => mute() }
  for (const [name, run] of Object.entries(does)) {
    const key = config().keys[name]
    if (key) try { if (!globalShortcut.register(key, run)) taken[name] = true } catch { taken[name] = true }
  }
  drawTray()
}

process.on('unhandledRejection', e => console.error(e))
process.on('uncaughtException', e => { console.error(e); if (!app.isReady()) { dialog.showErrorBox('VoidSync', String(e?.stack ?? e)); app.exit(1) } })
