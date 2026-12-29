/**
 * A prototype: VoidSync's chat on the window of Discord Phoenix. It's a window of its own that Windows keeps on top of
 * Phoenix and that follows it. Nothing is loaded into Discord, and nothing of Discord is read.
 */
import { app, BrowserWindow, globalShortcut, ipcMain, Menu, nativeImage, screen, session, shell, Tray } from 'electron'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { findServer } from '../built/find.js'
import { BUTTON, choose, LEAST, places, SPOT, spotAt } from './choose.js'
import * as os from './windows.js'

const here = join(import.meta.dirname, '..'), at = (...p) => join(here, ...p), KEY = 'Ctrl+Alt+P'
const apart = app.commandLine.getSwitchValue('user-data-dir')
if (apart) app.setPath('userData', apart)
app.setAppUserModelId('voidsync.phoenix')
app.userAgentFallback = app.userAgentFallback.replace(/ (Electron|VoidSync for Phoenix|VoidSync|voidsync-phoenix)\/\S+/g, '')

const file = () => join(app.getPath('userData'), 'phoenix.json')
let config = { home: '', width: 380, open: false, picked: '', spot: SPOT }
const save = what => { config = { ...config, ...what }; writeFileSync(file(), JSON.stringify(config)) }

let panel = null, button = null, setup = null, tray = null, phoenix = null, unread = 0, dragging = false, quitting = false
const handle = w => Number(w.getNativeWindowHandle().readBigInt64LE())

if (!app.requestSingleInstanceLock()) app.quit()
else void app.whenReady().then(start)
app.on('second-instance', () => (config.home ? show(true) : openSetup()))
app.on('before-quit', () => { quitting = true })
app.on('window-all-closed', () => { /* It waits next to the clock for Phoenix. */ })

function start() {
  try { config = { ...config, ...JSON.parse(readFileSync(file(), 'utf8')) } } catch { /* the first start */ }
  Menu.setApplicationMenu(null)
  const may = what => ['media', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen'].includes(what), ours = url => !!config.home && URL.parse(url ?? '')?.origin === config.home
  session.defaultSession.setPermissionRequestHandler((_c, what, answer, d) => answer(what === 'fullscreen' || (may(what) && ours(d.requestingUrl))))
  session.defaultSession.setPermissionCheckHandler((_c, what, origin) => what === 'fullscreen' || (may(what) && ours(origin)))
  messages()
  tray = new Tray(nativeImage.createFromPath(at('built', 'art', 'tray.png')))
  tray.setToolTip('VoidSync for Phoenix')
  tray.on('click', menu); tray.on('right-click', menu)
  globalShortcut.register(KEY, () => { if (phoenix) show(!config.open) })
  if (!config.home) openSetup()
  setInterval(look, 1000); setInterval(follow, 33); setInterval(() => void load(), 3000)
  look()
}

/** Made anew each time, as other windows come and go. */
function menu() {
  const others = [...new Map(os.list().filter(w => w.exe).map(w => [w.exe.toLowerCase(), w])).values()]
  tray.popUpContextMenu(Menu.buildFromTemplate([
    { label: phoenix ? `Attached to ${phoenix.exe}` : 'Waiting for Phoenix', enabled: false },
    { label: 'Show VoidSync', type: 'checkbox', checked: config.open, accelerator: KEY, registerAccelerator: false, click: () => show(!config.open) },
    { label: 'Attach to', submenu: [{ label: 'Discord, found by itself', type: 'radio', checked: !config.picked, click: () => pick('') }, ...others.map(w => ({ label: `${w.title.slice(0, 40)} (${w.exe})`, type: 'radio', checked: config.picked === w.exe, click: () => pick(w.exe) }))] },
    { type: 'separator' },
    { label: 'Put the button back', enabled: JSON.stringify(config.spot) !== JSON.stringify(SPOT), click: () => { save({ spot: SPOT }); follow() } },
    { label: 'Change the address', click: openSetup },
    { label: 'Quit', click: () => app.quit() },
  ]))
}
const pick = picked => { save({ picked }); let go = phoenix; phoenix = null; look(); if (go && !phoenix) hide() }

/* ---------- Phoenix ---------- */

function look() {
  if (!config.home || (phoenix && os.exists(phoenix.h) && os.shown(phoenix.h))) return
  const found = choose(os.list(), config.picked)
  // Next to the clock its window isn't listed, but it's still the same one.
  if (found && found.h !== phoenix?.h) { phoenix = found; attach() } else if (phoenix && !os.exists(phoenix.h)) { phoenix = null; hide() }
}
function attach() {
  if (!panel) makePanel()
  if (!button) makeButton()
  for (const w of [panel, button]) os.setOwner(handle(w), phoenix.h)
  follow()
}
const hide = () => { for (const w of [panel, button]) if (w?.isVisible()) w.hide() }
let before = ''
function follow() {
  if (!phoenix || !panel || !button || dragging) return
  if (!os.exists(phoenix.h) || !os.shown(phoenix.h)) return hide()
  const f = os.frame(phoenix.h)
  if (!f) return
  const p = places(screen.screenToDipRect(null, f), config.width, config.spot), now = JSON.stringify(p)
  if (now !== before) { before = now; panel.setBounds(p.panel); button.setBounds(p.button) }
  if (panel.isVisible() !== config.open) { if (config.open) panel.showInactive(); else panel.hide() }
  if (!button.isVisible()) button.showInactive()
  // Each goes right in front of Phoenix, so the button ends up in front of the view.
  for (const w of [button, panel]) if (w.isVisible() && !os.above(handle(w), phoenix.h)) os.putAbove(handle(w), phoenix.h)
}
function show(open) {
  save({ open }); follow(); tell()
  if (open && phoenix && panel?.isVisible()) { panel.focus(); void load() }
}
const tell = () => button?.webContents.send('state', { open: config.open, unread })

/* ---------- Windows ---------- */

const own = { preload: at('src', 'own.cjs'), sandbox: true }, frameless = { show: false, frame: false, skipTaskbar: true, minimizable: false, maximizable: false, fullscreenable: false }
function makePanel() {
  panel = new BrowserWindow({ ...frameless, width: config.width, height: 600, minWidth: LEAST, thickFrame: true, roundedCorners: false, hasShadow: false, backgroundColor: '#0c0716', webPreferences: { preload: at('src', 'preload.cjs'), sandbox: true, backgroundThrottling: false } })
  const c = panel.webContents, ours = url => URL.parse(url)?.origin === config.home
  c.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) void shell.openExternal(url); return { action: 'deny' } })
  c.on('will-navigate', e => { if (!ours(e.url)) { e.preventDefault(); if (/^https?:/.test(e.url)) void shell.openExternal(e.url) } })
  c.on('ipc-message', (e, what, n) => { if (what === 'unread' && e.senderFrame && ours(e.senderFrame.url)) { unread = n; tell() } })
  c.on('ipc-message', (e, what) => { if (what === 'own:browser' && isOwn(e.senderFrame?.url)) void shell.openExternal(config.home) })
  panel.on('focus', () => button?.moveTop())
  // Its left edge changes how wide it is. The rest is up to Phoenix.
  panel.on('will-resize', (e, _b, { edge }) => { if (edge !== 'left') e.preventDefault(); else dragging = true })
  panel.on('will-move', e => e.preventDefault())
  panel.on('resized', () => { if (dragging) { dragging = false; save({ width: panel.getBounds().width }); before = '' } })
  panel.on('close', e => { if (!quitting) { e.preventDefault(); show(false) } })
  // Windows closes it together with the Phoenix it belongs to.
  panel.on('closed', () => { panel = null; where = ''; dragging = false; before = '' })
  void load()
}
function makeButton() {
  button = new BrowserWindow({ ...frameless, width: BUTTON, height: BUTTON, resizable: false, thickFrame: false, transparent: true, hasShadow: false, webPreferences: own })
  button.webContents.on('will-navigate', e => e.preventDefault())
  button.webContents.on('did-finish-load', tell)
  button.on('close', e => { if (!quitting) e.preventDefault() })
  button.on('closed', () => { button = null; before = '' })
  void button.loadFile(at('pages', 'button.html'))
}
function openSetup() {
  if (setup) return setup.focus()
  setup = new BrowserWindow({ width: 520, height: 560, title: 'VoidSync for Phoenix', icon: at('built', 'art', 'icon.png'), backgroundColor: '#0c0716', webPreferences: own })
  setup.webContents.on('will-navigate', e => e.preventDefault())
  setup.on('closed', () => { setup = null })
  void setup.loadFile(at('built', 'pages', 'setup.html'))
}

/* ---------- The chat ---------- */

/** What the panel shows: signing in, the chat block, or why there's none. */
let where = '', loading = false
async function load() {
  if (!panel || !config.home || loading) return
  loading = true
  try {
    let want
    try {
      const r = await session.defaultSession.fetch(`${config.home}/api/board`, { credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(8000) })
      const chat = r.ok && (await r.json()).find(b => b.type === 'chat')
      want = r.status === 401 ? `${config.home}/` : !r.ok ? 'away' : chat ? `${config.home}/?widget=${encodeURIComponent(chat.id)}` : 'none'
    } catch { want = 'away' }
    // An open chat stays through a hiccup, and signs in again by itself.
    if (!panel || want === where || (where.includes('?widget=') && !want.includes('?widget=') && want !== 'none')) return
    where = want
    if (!want.includes('?widget=')) { unread = 0; tell() }
    await (want.startsWith('http') ? panel.loadURL(want) : panel.loadFile(at('pages', `${want}.html`))).catch(() => { where = '' })
  } finally { loading = false }
}

/* ---------- What the program's own pages say ---------- */

const isOwn = url => !!url?.startsWith(pathToFileURL(here).href)
function messages() {
  const only = f => (e, ...a) => { if (!isOwn(e.senderFrame?.url)) throw new Error('No.'); return f(...a) }
  ipcMain.handle('own:get', only(() => ({ home: config.home })))
  ipcMain.handle('own:home', only(async text => {
    const found = await findServer(text, (u, o) => session.defaultSession.fetch(u, o))
    if (found.error) return found
    save({ home: found.home }); where = ''
    setTimeout(() => { setup?.close(); look(); void load() }, 600)
    return found
  }))
  ipcMain.on('own:toggle', only(() => show(!config.open)))
  // The button follows the mouse, and stays at its corner of Phoenix from then on.
  ipcMain.on('own:drag', only(() => { const f = phoenix && os.frame(phoenix.h); if (f) { config.spot = spotAt(screen.screenToDipRect(null, f), screen.getCursorScreenPoint()); follow() } }))
  ipcMain.on('own:drop', only(() => save({})))
}
