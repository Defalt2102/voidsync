/** VoidSync as a Windows program: the page comes from your own server, everything else a browser and the companion do is here. */
import { app, BrowserWindow, ClipboardItem, Menu, Notification, Tray, clipboard, desktopCapturer, dialog, globalShortcut, ipcMain, nativeImage, powerMonitor, session, shell, webContents } from 'electron'
import { spawn } from 'node:child_process'
import { readFile, stat } from 'node:fs/promises'
import { basename, dirname, extname, join } from 'node:path'
import tls from 'node:tls'
import { fileURLToPath } from 'node:url'
import { background } from './background.js'
import * as beside from './beside.js'
import { clips } from './clips.js'
import { change, config } from './config.js'
import { companion } from './companion.js'
import { asked, TYPES, write } from './explorer.js'
import { findServer } from './find.js'
import { fetchWith } from './net.js'
import { dress, openSites } from './sites.js'
import { KEYS } from './proof.js'
import { called } from './spot.js'
import { updater } from './update.js'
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

// Pictures and pages of all sites, kept on the disk so they don't load again.
app.commandLine.appendSwitch('disk-cache-size', String(256 * 1048576))
// `redraw` below ends what draws each time VoidSync is closed. Three times within an hour, and Electron would do without the
// graphics card or even stop. So that isn't counted, and `trouble` looks after real trouble instead: then it's as usual.
const CAREFUL = '--careful'
if (!process.argv.includes(CAREFUL)) app.commandLine.appendSwitch('disable-gpu-process-crash-limit')
// What src/background.js connects with only knows the certificates it came with. Windows may know more, such as your own.
try { tls.setDefaultCACertificates([...tls.getCACertificates('default'), ...tls.getCACertificates('system')]) } catch { /* then those have to do */ }

if (!app.requestSingleInstanceLock()) app.quit()
else void app.whenReady().then(start)
app.on('second-instance', (_e, args) => {
  if (args.includes('--shelf')) return win.toggleShelf()
  if (!config().home) return win.openSetup()
  if (called(args)) return void beside.toggle()
  const parcel = asked(args)
  if (parcel) return carry(parcel)
  if (args.includes('--note')) win.openNote(config().notes); else win.front()
})
app.on('before-quit', () => { win.quitting(); forget(); updates?.stop(); shelf?.stop() })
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
  // Reaching the server takes a moment. It's ready by the time a window asks.
  if (config().home) s.preconnect({ url: config().home, numSockets: 4 })
  openSites(s, () => config().home, win.isOurs)
  permissions(s)
  helper = companion({
    dir: join(here, 'built'), session: s, fetch: fetchWith(s, dress), find: id => BrowserWindow.getAllWindows().find(w => w.webContents.id === id)?.webContents,
    pages: {
      list: () => win.homes().filter(w => win.isHome(w.webContents.getURL())).map(w => ({ id: w.webContents.id, url: w.webContents.getURL(), main: w === win.mainWindow() })),
      send: (id, m) => win.homes().find(w => w.webContents.id === id)?.webContents.send('companion', m),
      front: win.front, go: win.goTo,
    },
    page: async (f, ...a) => (await ringing(60_000)).executeJavaScript(`(${f})(...${JSON.stringify(a)})`),
    chats: () => inExplorer(),
  })
  win.rules(helper.menu)
  helper.start()
  inExplorer()
  messages()
  sleeping()
  for (const n of ['tray', 'tray-new', 'icon']) icons[n] = nativeImage.createFromPath(win.art(`${n}.png`))
  tray = new Tray(icons.tray)
  tray.on('click', win.front)
  drawTray()
  shelf = clips({ clipboard, dir: join(app.getPath('userData'), 'shelf'), idle: () => (process.env.VOIDSYNC_QUICK ? 0 : powerMonitor.getSystemIdleTime()), changed: tellShelf, picture: png => {
    const p = nativeImage.createFromBuffer(png), { width: w, height: h } = p.getSize()
    return { w, h, thumb: `data:image/jpeg;base64,${(w > 560 ? p.resize({ width: 560, quality: 'good' }) : p).toJPEG(80).toString('base64')}` }
  } })
  shelf.turn(!!config().shelf)
  // A right-click on the icon in the taskbar offers these. They reach the program as if it was opened a second time.
  if (process.platform === 'win32' && app.isPackaged) app.setUserTasks([['Write a note', '--note'], ['Clipboard shelf', '--shelf']].map(([title, args]) => ({ program: process.execPath, arguments: args, iconPath: process.execPath, iconIndex: 0, title, description: title })))
  // What the button in Discord opens, see src/beside.js. The uninstaller takes it away again, see art/installer.nsh.
  if (process.platform === 'win32' && app.isPackaged) app.setAsDefaultProtocolClient('voidsync', process.execPath, apart ? [`--user-data-dir=${apart}`] : [])
  shortcuts()
  win.on.held = beside.held
  win.on.loose = beside.loose
  win.on.opened = opened
  win.on.gone = () => { if (config().slim) void listen(); setTimeout(quiet, 4000) }
  powerMonitor.on('resume', () => { ear?.fresh(); setTimeout(() => void updates?.check(), 20_000) })
  void begin()
}

/* ---------- What pages may do ---------- */

/** What each page said it's about to share. */
const wants = new Map()
/** Windows and screens that can be streamed, with a small picture of each. */
async function sources() {
  const all = await desktopCapturer.getSources({ types: ['window', 'screen'], thumbnailSize: { width: 400, height: 225 }, fetchWindowIcons: true })
  return all.filter(s => s.id.startsWith('screen:') || (s.name && !s.thumbnail.isEmpty())).map(s => ({ id: s.id, name: s.name, kind: s.id.split(':')[0], picture: s.thumbnail.toDataURL(), icon: s.appIcon && !s.appIcon.isEmpty() ? s.appIcon.resize({ width: 32 }).toDataURL() : '' }))
}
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
      const from = webContents.fromFrame(req.frame)
      if (wants.get(from?.id) === 'picture') {
        const it = await win.pickScreen(BrowserWindow.fromWebContents(from), sources, req.audioRequested && process.platform === 'win32')
        return answer(it ? { video: { id: it.id, name: it.name }, ...(it.sound && { audio: 'loopback' }) } : null)
      }
      const which = await win.chooseSound(win.mainWindow())
      if (!which) return answer(null)
      if (which !== 'all') return answer({ video: which.webContents.mainFrame, audio: which.webContents.mainFrame, enableLocalEcho: true })
      const [screen] = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })
      answer({ video: screen, audio: 'loopback' })
    })().catch(() => { try { answer(null) } catch { /* it was answered */ } })
  })
}

/* ---------- What pages say to the program ---------- */

const settings = () => ({ ...config(), kept, updates: updates?.state ?? { phase: 'none' }, version: app.getVersion(), companion: helper.version, start: app.getLoginItemSettings({ args: ['--hidden'] }).openAtLogin, packaged: app.isPackaged, taken })
function messages() {
  ipcMain.handle('companion', (e, m) => {
    const f = e.senderFrame
    if (!f || !win.isOurs(e.sender.id)) return { error: 'This page isn’t connected.' }
    return helper.ask(m, { frameId: f === e.sender.mainFrame ? 0 : f.frameTreeNodeId, origin: f.origin, tab: { id: e.sender.id, url: e.sender.getURL() } })
  })
  const fromHome = f => (e, ...a) => { if (e.senderFrame && e.senderFrame === e.sender.mainFrame && win.isOurs(e.sender.id) && win.isHome(e.senderFrame.url)) f(...a) }
  ipcMain.on('update', fromHome(() => void updates?.check()))
  ipcMain.handle('sharing', (e, what) => { if (e.senderFrame && e.senderFrame === e.sender.mainFrame && win.isOurs(e.sender.id) && win.isHome(e.senderFrame.url)) wants.set(e.sender.id, what === 'picture' ? 'picture' : 'sound') })
  ipcMain.on('front', fromHome(() => win.front()))
  ipcMain.on('badge', fromHome((n, picture) => {
    unread = Number(n) || 0
    win.mainWindow()?.setOverlayIcon(unread && String(picture).startsWith('data:image/png') ? nativeImage.createFromDataURL(picture) : null, unread ? `${unread} unread` : '')
    drawTray()
  }))
  ipcMain.on('toast', fromHome(t => { if (config().toasts) toast(t) }))

  ipcMain.on('know', fromHome(w => {
    const keys = (Array.isArray(w?.notes) ? w.notes : []).filter(k => typeof k === 'string' && k.length < 60).slice(0, 5), hue = /^[\d.]{1,8}$/.test(w?.hue) ? w.hue : '', notes = { keys, hue, calm: w?.calm === true }, old = config().notes
    if (JSON.stringify(old) === JSON.stringify(notes)) return
    change({ notes })
    if (JSON.stringify(old.keys) !== JSON.stringify(keys)) shortcuts(true)
  }))

  const own = f => (e, ...a) => { if (!e.senderFrame || !win.isOwn(e.senderFrame.url)) throw new Error('No.'); return f(...a) }
  ipcMain.handle('own:get', own(settings))
  ipcMain.handle('own:set', own(what => {
    if ('start' in what) app.setLoginItemSettings({ openAtLogin: !!what.start, args: ['--hidden'] })
    for (const k of ['tray', 'toasts', 'slim', 'update', 'explorer']) if (k in what) change({ [k]: !!what[k] })
    if ('shelf' in what) keep(!!what.shelf)
    if ('explorer' in what) inExplorer()
    if (what.update) void updates?.check()
    if (what.keys) { const keys = {}; for (const k of ['show', 'mini', 'mute', 'shelf']) keys[k] = String(what.keys[k] ?? config().keys[k]).slice(0, 60); change({ keys }); shortcuts() }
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
    setTimeout(() => { forget(); win.reload(); helper.start(); win.closeSetup(); drawTray(); void updates?.check() }, 50)
    return found
  }))
  ipcMain.handle('own:note', own(async text => {
    try {
      const r = await session.defaultSession.fetch(`${config().home}/api/captures`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: String(text) }), signal: AbortSignal.timeout(10_000) })
      return r.ok ? '' : r.status === 401 ? 'Open VoidSync and sign in first.' : r.status === 404 ? 'Your VoidSync server needs a newer version for this.' : (await r.json().catch(() => ({}))).error || 'That didn’t work. Try again.'
    } catch { return 'VoidSync can’t be reached right now. Your text stays here.' }
  }))
  ipcMain.handle('own:sources', e => win.picker(e.sender.id)?.list() ?? null)
  ipcMain.on('own:pick', (e, what) => win.picker(e.sender.id)?.pick(what))
  ipcMain.on('own:done', own(() => win.closeNote()))
  ipcMain.handle('own:clip', own(async (what, id) => {
    if (what === 'on' || what === 'off') keep(what === 'on')
    if (what === 'copy') await shelf.copy(id, ClipboardItem)
    if (what === 'drop' && id) shelf.drop(id)
    if (what === 'clear') shelf.drop()
    return onShelf()
  }))
  ipcMain.on('own:whole', (e, id) => { e.returnValue = e.senderFrame && win.isOwn(e.senderFrame.url) ? shelf.whole(id) : '' })
  ipcMain.on('own:drag', (e, id) => {
    if (!e.senderFrame || !win.isOwn(e.senderFrame.url)) return
    const file = shelf.file(id)
    if (file) e.sender.startDrag({ file, icon: nativeImage.createFromPath(file).resize({ width: 96 }) })
  })
  ipcMain.handle('own:setup', own(() => win.openSetup()))
  ipcMain.handle('own:forget', own(async () => {
    const host = new URL(config().home).hostname, s = session.defaultSession
    for (const c of await s.cookies.get({})) if (c.domain.replace(/^\./, '') !== host) await s.cookies.remove(`https://${c.domain.replace(/^\./, '')}${c.path}`, c.name).catch(() => {})
    await s.cookies.flushStore()
  }))
}

/* ---------- The clipboard shelf, see src/clips.js, and notes ---------- */

let shelf = null
const onShelf = () => ({ on: config().shelf, list: shelf.list() })
const tellShelf = () => win.shelfWindow()?.webContents.send('clips', onShelf())
function keep(on) { change({ shelf: on }); shelf.turn(on); tellShelf() }
/** In VoidSync itself the page does it, so the note can fly into its block. */
function note() {
  const here = win.homes().find(w => w.isFocused() && win.isHome(w.webContents.getURL()))
  if (here) here.webContents.send('write'); else if (config().home) win.openNote(config().notes)
}

/* ---------- Pictures from the Explorer, see src/explorer.js ---------- */

function inExplorer() {
  if (process.platform !== 'win32' || !app.isPackaged) return
  void write({ exe: process.execPath, args: apart ? [`--user-data-dir=${apart}`] : [], chats: config().explorer ? helper.chats() : null })
}
/** Windows starts the program once for each file, so they're waited for and go out together. */
let batch = null
function carry({ to, file }) {
  if (batch && batch.to !== to) batch.go()
  if (!batch) { const b = batch = { to, files: [], go: () => { clearTimeout(b.timer); batch = null; void handOver(b) } } }
  if (file && !batch.files.includes(file)) batch.files.push(file)
  clearTimeout(batch.timer)
  batch.timer = setTimeout(batch.go, 700)
}
async function handOver({ to, files }) {
  try {
    if (!files.length) throw new Error('That file isn’t there anymore.')
    if (files.length > 10) throw new Error('A message can hold up to 10 pictures.')
    const pictures = []
    for (const f of files) {
      if ((await stat(f)).size > 40 * 1024 * 1024) throw new Error(`“${basename(f)}” is bigger than 40 MB.`)
      pictures.push({ type: TYPES[extname(f).toLowerCase()], base64: (await readFile(f)).toString('base64'), name: basename(f) })
    }
    if (to === 'choose') await helper.choose(pictures)
    else await helper.deliver(to, pictures)
  } catch (e) {
    toast({ title: 'The picture wasn’t sent', body: /^(No key|Failed to fetch)|aborted/.test(e.message) ? 'VoidSync can’t be reached right now.' : /Sign in/.test(e.message) ? 'Open VoidSync and sign in first.' : e.message, to: to === 'choose' ? 'chats' : `chat:${to}`, always: true })
  }
}

/* ---------- New versions of this program, see src/update.js ---------- */

let updates = null
/** For trying it out from the files here: a command in place of the installer, and other keys. A finished program ignores this. */
const trial = !app.isPackaged && process.env.VOIDSYNC_TRY_UPDATE ? JSON.parse(process.env.VOIDSYNC_TRY_UPDATE) : null
function watchUpdates() {
  if (!trial && (!app.isPackaged || process.platform !== 'win32')) return
  const s = session.defaultSession
  updates = updater({
    version: app.getVersion(), dir: join(app.getPath('userData'), 'updates'), wanted: () => config().update && !!config().home,
    ask: (path, signal) => s.fetch(`${config().home}/api${path}`, { credentials: 'include', cache: 'no-store', signal }),
    keys: async () => trial?.keys ?? (await (await s.fetch(KEYS, { credentials: 'omit', signal: AbortSignal.timeout(15_000) })).json()).keys,
    tried: { get: () => config().tried, set: t => change({ tried: t }) },
    install: file => {
      const [name, args] = trial ? [trial.run, [file]] : [file, ['/S', '--updated', '--force-run']]
      const kid = spawn(name, args, { detached: true, stdio: 'ignore' })
      kid.on('error', e => { console.error('Update:', e.message); app.relaunch(); app.exit() })
      kid.on('spawn', async () => { kid.unref(); await session.defaultSession.cookies.flushStore().catch(() => {}); app.quit(); setTimeout(() => app.exit(), 5000) })
    },
    changed: drawTray,
    ready: v => {
      if (quiet() || splash) return
      const n = new Notification({ title: `VoidSync ${v} is ready`, body: 'Click to restart it now. Otherwise it’s installed the next time you close or start VoidSync.', icon: icons.icon, silent: true })
      n.on('click', () => void putIn(false))
      shown.set('update', n)
      n.show()
    },
  })
}
setInterval(() => quiet(), 5 * 60_000).unref()
/** The installer can't be told how to start the program again, so it's written down. */
function putIn(hidden) { change({ after: { hidden, at: Date.now() } }); return updates.install() }
/** Nobody has a window of VoidSync open, so nobody notices. */
function quiet() {
  if (updates?.state.phase !== 'ready' || !config().update || BrowserWindow.getAllWindows().length) return false
  void putIn(true)
  return true
}
let splash = null
/** Updates first, if there's something new. Nobody is held up for it: it can be skipped, and a slow server isn't waited for. */
async function begin() {
  const { home, after } = config(), fresh = after && Date.now() - after.at < 5 * 60_000
  if (after) change({ after: null })
  const parcel = asked(process.argv), link = called(process.argv), hidden = fresh ? after.hidden : !!parcel || link || process.argv.includes('--hidden')
  const open = () => { if (hidden && config().slim) void listen(); else if (!win.pages().length) win.openMain({ hidden }); win.openWidgets(); if (link) void beside.toggle() }
  watchUpdates()
  if (!home) return win.openSetup()
  if (parcel) { open(); return carry(parcel) }
  if (!updates || !config().update) return open()
  if (await updates.left()) { if (await putIn(hidden)) return }
  if (hidden) { open(); return void setTimeout(() => void updates.check(), 5000) }
  const p = await updates.offer(2500).catch(() => null)
  if (!p || updates.often(p.version) || win.pages().length) { open(); return void updates.check(null, p ?? undefined) }
  const w = splash = win.openUpdate(() => { splash = null; open() })
  const tell = code => { if (!w.isDestroyed()) void w.webContents.executeJavaScript(code).catch(() => {}) }
  let last = 0
  const { phase } = await updates.check(n => { if (Date.now() - last > 150) { last = Date.now(); tell(`part(${n})`) } }, p)
  // Skipped in the meantime, or it didn't work out.
  if (splash !== w) return
  if (phase === 'ready' && !win.pages().length) { tell('last()'); if (await putIn(false)) return }
  splash = null
  open(); w.destroy()
}

/* ---------- Less memory: sleeping websites, and no page while VoidSync is closed ---------- */

/** What src/sleep.js has to know before it lets a website sleep. */
function sleeping() {
  const page = f => async (e, ...a) => (e.senderFrame && e.senderFrame === e.sender.mainFrame && win.isOurs(e.sender.id) && win.isHome(e.senderFrame.url) ? f(e.sender, ...a) : null)
  ipcMain.handle('state', page(c => ({ rest: config().slim, audible: c.isCurrentlyAudible(), muted: c.isAudioMuted(), idle: powerMonitor.getSystemIdleTime() })))
  ipcMain.handle('picture', page(async (c, r) => {
    const z = c.getZoomFactor(), at = Object.fromEntries(['x', 'y', 'width', 'height'].map(k => [k, Math.round(Number(r?.[k]) * z)]))
    if (Object.values(at).some(n => !(n >= 0)) || !at.width || !at.height) return ''
    const p = await c.capturePage(at), { width } = p.getSize()
    return p.isEmpty() ? '' : `data:image/jpeg;base64,${(width > 900 ? p.resize({ width: 900, quality: 'good' }) : p).toJPEG(72).toString('base64')}`
  }))
}
/** Pictures of all frames that aren't shown right now. They're still on the disk. */
function slim(w) {
  if (w.isDestroyed()) return
  for (const f of w.webContents.mainFrame.framesInSubtree) try { f.send('slim') } catch { /* it just went */ }
  // As if the computer ran out of memory: everything that can be made again is thrown away.
  const d = w.webContents.debugger
  if (d.isAttached() || w.webContents.isDevToolsOpened()) return
  try { d.attach(); void d.sendCommand('Memory.simulatePressureNotification', { level: 'critical' }).catch(() => {}).finally(() => { try { d.detach() } catch { /* gone with the page */ } }) } catch { /* not now, then */ }
}
const end = m => { try { process.kill(m.pid) } catch { /* it ended by itself */ } }
/**
 * Without a window, no process for pages has anything left to do: Electron keeps an empty one ready for the next page.
 * What draws holds on to over 100 MB, even with nothing left to draw. Ended without any window, it starts over small, and
 * with the graphics card like before.
 */
let drew = false, ours = 0, later = 0
function redraw() {
  clearTimeout(later)
  // The last one to close comes by here again.
  if (BrowserWindow.getAllWindows().length) return
  for (const m of app.getAppMetrics()) if (m.type === 'Tab') end(m); else if (m.type === 'GPU' && drew) { drew = false; ours++; end(m) }
}
app.on('browser-window-created', (_e, w) => {
  w.on('show', () => { drew = true })
  w.on('closed', () => { clearTimeout(later); if (config().slim) later = setTimeout(redraw, 2000) })
})
/** The graphics card fails again and again by itself. Started carefully, Electron does without it once it has to. */
const trouble = []
app.on('child-process-gone', (_e, d) => {
  if (d.type !== 'GPU' || d.reason === 'clean-exit') return
  if (ours > 0) { ours--; return }
  trouble.push(Date.now())
  if (trouble.length < 3 || Date.now() - trouble.at(-3) > 10 * 60_000 || process.argv.includes(CAREFUL)) return
  const hidden = !BrowserWindow.getAllWindows().some(w => w.isVisible())
  app.relaunch({ args: [...process.argv.slice(1).filter(a => !['--hidden', '--note', '--shelf'].includes(a) && !a.startsWith('--send=')), CAREFUL, ...(hidden ? ['--hidden'] : [])] })
  app.quit()
})

/** Hears of messages while there's no page. */
let ear = null, letting = 0, kept = ''
const soonest = { closed: 8000, hidden: 5 * 60_000, busy: 30_000, failed: 10 * 60_000 }
if (process.env.VOIDSYNC_QUICK) for (const k in soonest) soonest[k] /= 10
const forget = () => { clearTimeout(letting); ear?.stop(); ear = null }
function listen() {
  const { home } = config(), s = session.defaultSession, ask = fetchWith(s)
  ear ??= background({
    home, cookies: s.cookies, ask: path => ask(home + path, { credentials: 'include', signal: AbortSignal.timeout(20_000) }),
    count: n => { unread = n; drawTray() },
    newer: () => void updates?.check(),
    told: t => { void helper.fresh(); void told(t, path => ask(home + path, { credentials: 'include' })) },
    // Then it's as it was before: the page stays loaded.
    lost: () => { ear = null; if (!win.mainWindow()) { win.openMain({ hidden: true }); letGo(soonest.failed) } },
  })
  return ear.start()
}
function letGo(wait) {
  clearTimeout(letting)
  if (config().slim && config().tray) letting = setTimeout(() => void rest(), wait)
}
async function rest() {
  const w = win.mainWindow()
  if (!w) return
  if (win.busy()) { kept = 'another window of VoidSync is open'; return w.isVisible() ? undefined : letGo(soonest.busy) }
  const now = await new Promise(done => {
    const t = setTimeout(done, 3000, {}), got = (e, a) => { if (e.sender === w.webContents) { clearTimeout(t); ipcMain.off('busy', got); done(a ?? {}) } }
    ipcMain.on('busy', got)
    w.webContents.send('busy')
    setTimeout(() => ipcMain.off('busy', got), 3100)
  })
  if (now.pings) change({ pings: { sound: now.pings.sound !== false, popup: now.pings.popup !== false } })
  if (w.isDestroyed() || win.busy()) return
  if (now.busy || w.webContents.isCurrentlyAudible()) { kept = now.busy || 'something is playing'; return letGo(soonest.busy) }
  const heard = await listen()
  if (w.isDestroyed() || win.busy()) return forget()
  if (heard === 'no') { kept = 'the program couldn’t listen for messages by itself'; forget(); return letGo(soonest.failed) }
  kept = ''
  win.unload()
  setTimeout(redraw, 2000)
  setTimeout(quiet, 4000)
}
/** A window with the page again. What listened until now stops once the page does it. */
function opened(w, hidden) {
  clearTimeout(letting)
  watchMain(w)
  w.webContents.on('did-finish-load', () => { if (win.isHome(w.webContents.getURL())) setTimeout(() => { if (!w.isDestroyed()) { ear?.stop(); ear = null } }, 3000) })
  w.on('minimize', () => setTimeout(() => { if (!w.isDestroyed() && w.isMinimized()) slim(w) }, 10_000))
  w.on('tucked', closed => letGo(closed ? soonest.closed : soonest.hidden))
  w.on('show', () => clearTimeout(letting))
  if (hidden) letGo(soonest.closed)
}

/** A small window nobody sees, for a few seconds: only pages can play sounds and read all kinds of pictures. */
let bell = null, over = 0
function ringing(ms = 8000) {
  if (!bell || bell.w.isDestroyed()) { const w = new BrowserWindow({ show: false, width: 200, height: 200, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, autoplayPolicy: 'no-user-gesture-required', backgroundThrottling: false } }); w.webContents.on('will-navigate', e => e.preventDefault()); bell = { w, ready: w.loadFile(join(here, 'pages', 'ring.html')) } }
  clearTimeout(over)
  over = setTimeout(() => { bell?.w.destroy(); bell = null }, ms)
  const { w, ready } = bell
  return ready.then(() => w.webContents)
}
async function told(t, ask) {
  const { pings, toasts } = config(), sound = pings.sound !== false && !muted && (t.ping || t.private) && !win.pages().length
  if (sound) void ringing().then(c => c.executeJavaScript('ring()')).catch(() => {})
  // The one switch is in the profile, the other in the settings of the program and only for what isn't a ping.
  if (pings.popup === false || (!t.ping && !toasts)) return
  let icon = ''
  if (/^\/api\/files\/[0-9a-f]{32}$/.test(t.who.avatar ?? '')) try {
    const r = await ask(t.who.avatar), type = r.headers.get('content-type') ?? ''
    if (r.ok && /^image\/[\w.+-]+$/.test(type)) { const url = `data:${type};base64,${Buffer.from(await r.arrayBuffer()).toString('base64')}`; icon = await (await ringing()).executeJavaScript(`face(${JSON.stringify(url)})`) }
  } catch { /* without the face, then */ }
  toast({ title: t.title, body: t.body, to: t.to, icon })
}

/* ---------- Notifications ---------- */

const shown = new Map()
function toast({ title, body, to, icon, always }) {
  if (!always && win.homes().some(w => w.isFocused())) return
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
    { label: 'Write a note', enabled: ready, click: () => win.openNote(config().notes), accelerator: taken.note ? undefined : config().notes.keys[0], registerAccelerator: false },
    { label: 'Clipboard shelf', click: win.toggleShelf, ...key('shelf') },
    { label: 'Mute VoidSync', type: 'checkbox', checked: muted, click: () => mute(), ...key('mute') },
    ...(updates?.state.phase === 'ready' ? [{ label: `Restart to update to ${updates.state.version}`, click: () => void putIn(false) }] : []),
    { type: 'separator' },
    { label: 'Settings', click: win.openSettings },
    { label: 'Quit', click: () => app.quit() },
  ]))
}
/** Which shortcuts another program holds, or that don't exist. */
let taken = {}
function shortcuts(fromPage = false) {
  globalShortcut.unregisterAll()
  taken = {}
  const does = { show: () => (config().home ? win.toggleMain() : win.openSetup()), mini: win.toggleMini, mute: () => mute(), shelf: win.toggleShelf }
  for (const [name, run] of Object.entries(does)) {
    const key = config().keys[name]
    if (key) try { if (!globalShortcut.register(key, run)) taken[name] = true } catch { taken[name] = true }
  }
  for (const key of config().notes.keys) {
    let ok = false
    try { ok = globalShortcut.register(key, note) } catch { /* not a key Windows knows */ }
    if (ok) continue
    taken.note = key
    if (fromPage) toast({ title: `${key} only works inside VoidSync`, body: 'Another program uses these keys. Pick others in the header of Note Delivery.', to: 'block:delivery', always: true })
  }
  drawTray()
}

process.on('unhandledRejection', e => console.error(e))
process.on('uncaughtException', e => { console.error(e); if (!app.isReady()) { dialog.showErrorBox('VoidSync', String(e?.stack ?? e)); app.exit(1) } })
