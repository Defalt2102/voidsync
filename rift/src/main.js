/**
 * Discord's web version and VoidSync in one window. They're two pages that know nothing of each other: each has its own
 * sign-ins, and Discord's has no way into this program. Most of what VoidSync needs comes from the Windows program in
 * `desktop/`, which scripts/prepare.js copies to `built/desktop`.
 */
import { execFile, spawn } from 'node:child_process'
import { constants as system, setPriority } from 'node:os'
import { app, BaseWindow, clipboard, desktopCapturer, dialog, globalShortcut, ipcMain, Menu, nativeImage, Notification, powerMonitor, screen, session, shell, systemPreferences, Tray, WebContentsView, BrowserWindow } from 'electron'
import { accessSync, appendFileSync, constants, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { dress, openSites } from '../built/desktop/src/sites.js'
import { background } from '../built/desktop/src/background.js'
import { companion } from '../built/desktop/src/companion.js'
import { change, config } from '../built/desktop/src/config.js'
import { findServer } from '../built/desktop/src/find.js'
import { fetchWith } from '../built/desktop/src/net.js'
import { KEYS } from '../built/desktop/src/proof.js'
import { updater } from '../built/desktop/src/update.js'
import * as win from '../built/desktop/src/windows.js'
import { dropOn, fromDiscord, toFile } from './carry.js'
import { CALM_CSS, BAR_CSS, BUTTONS, CSS, dockCss, findEnd, findIcon, findMark, findPlace, findSide, ICON, MARK_CSS, shape, SIDE_CSS, VEIL_CSS } from './discord.js'
import { docked, fits, high, known, MOST } from './dock.js'
import { FRAME } from './frame.js'
import { around, changed, play, screens, vast, within } from './genesis.js'
import { BAR, landing, layout, LIST, PANE, paneWide, pill, SHARE, SIDE, SPLIT } from './layout.js'
import { exposed, needsX11, replace, startAfter } from './linux.js'
import { measure } from './meter.js'
import { asView, cut, follow, TOP } from './phoenix.js'
import { called, findPill } from './pill.js'
import { sharing } from './share.js'

const here = join(import.meta.dirname, '..'), shared = join(here, 'built', 'desktop'), KEY = 'Ctrl+Alt+P'
app.setName('VoidSync Rift')
app.setAppUserModelId('voidsync.rift')
const given = name => app.commandLine.getSwitchValue(name)
if (given('user-data-dir')) app.setPath('userData', given('user-data-dir'))
// Sites that see an unknown browser turn it away. This is the Chrome that Electron is made of.
app.userAgentFallback = app.userAgentFallback.replace(/ (Electron|VoidSync\w*|voidsync[\w-]*|Rift)\/\S+/gi, '')
// Electron can't offer passkeys quietly in the field for the name, so Discord's sign-in would begin with a window of Windows asking for a security key.
app.commandLine.appendSwitch('disable-blink-features', 'WebAuth')
if (/^http:\/\/(?!localhost|127\.)/.test(config().home)) app.commandLine.appendSwitch('unsafely-treat-insecure-origin-as-secure', config().home)
/** Tests put a page of their own here, on this computer only. */
const trial = /^http:\/\/localhost:\d+$/.test(given('discord')) ? given('discord') : '', DISCORD = trial || 'https://discord.com'
/** Discord is the program Phoenix and not a page in here, see src/phoenix.js. */
const PHOENIX = process.platform === 'win32' && !!config().phoenix, /** What lies lowest in the window after Discord. */ LOW = PHOENIX ? 0 : 1
let phoenix = null, /** What to open once Phoenix is there. */ later = null
/** Whether people are in this window, or in Phoenix below it. */
const inFront = () => !!w?.isFocused() || !!phoenix?.front
// The button, the edge and so on share one process instead of taking 20 to 60 MB each, and none is kept ready for a page that may never come.
app.commandLine.appendSwitch('process-per-site')
// The second one: "the PC's sound" is that of other programs. Else a call in Discord would be in a stream, and friends would hear themselves. src/share.js adds what VoidSync plays.
app.commandLine.appendSwitch('disable-features', 'SpareRendererForSitePerProcess,RestrictOwnAudioAddChromiumBack')
app.commandLine.appendSwitch('disk-cache-size', String(256 * 1048576))
/** For how long VoidSync's page stays loaded once it's closed. Tests keep it, unless they say otherwise. */
const REST = trial ? Number(given('rest')) || Infinity : 10_000
/** For how long it stays open in a window nobody can see. */
const DOZE = trial ? Number(given('doze')) || Infinity : 60_000
const OPENING = 2600, CLOSING = 1300
/** Tests make several screens out of one. */
const FAKE = trial && given('screens') ? JSON.parse(given('screens')) : null

/** The AppImage this runs from, if it does. */
const image = process.env.APPIMAGE ?? ''
const alone = { linux: process.platform === 'linux', packaged: app.isPackaged, env: process.env, argv: process.argv, has: name => app.commandLine.hasSwitch(name) }
const X11 = ['--ozone-platform=x11']
if (needsX11(alone)) { const args = [...X11, ...process.argv.slice(1)]; if (image) startAfter(image, args); else app.relaunch({ args }); app.exit() }
else if (exposed(alone) && !trial) void app.whenReady().then(() => { dialog.showErrorBox('VoidSync Rift can’t start safely', 'This Linux doesn’t let the AppImage shield web pages from your files, and Discord’s page would run without that. Install the .deb of VoidSync Rift instead, which sets it up.'); app.exit(1) })
else if (!app.requestSingleInstanceLock()) app.quit()
else void app.whenReady().then(start)
app.on('second-instance', (_e, argv) => (!config().home ? win.openSetup() : called(argv) ? fromPlugin() : argv.includes('--note') ? note() : trial && argv.includes('--turn') ? rotate() : front()))
app.on('before-quit', () => { leaving = true; big?.gone(); big = null; win.quitting(); updates?.stop() })
app.on('window-all-closed', () => { if (!config().home) app.quit() })

let w = null, discord = null, voidsync = null, button = null, edge = null, drop = null, rift = null, bar = null, tray = null, helper = null, leaving = false
let open = false, moving = null, wish = null, strip = false, icon = null, seen = false, since = 0, unread = 0, calm = config().notes.calm, split = config().split ?? SPLIT, turned = !!config().turned, share = config().share ?? SHARE, side = 0
/** VoidSync over all screens, after Genesis. `playing` while that's on its way, `desk` what the screens looked like before. */
let big = null, playing = false, desk = null
/** Discord's own bar on top, once there's room in it for the window's buttons. `mark` is taken away again when it was seen. */
let top = null, mark = '', marked = false
/** The place for the button before it has arrived: `veil` is the CSS that keeps it empty, `veiled` while the button covers it, `come` counts how often it arrived. */
let veil = '', veiled = false, come = 0
const alive = v => !!v?.webContents && !v.webContents.isDestroyed()

function start() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: 'VoidSync Rift', submenu: [
    { role: 'zoomIn', accelerator: 'CmdOrCtrl+Plus' }, { role: 'zoomIn', accelerator: 'CmdOrCtrl+=' }, { role: 'zoomOut' }, { role: 'resetZoom' },
    { label: 'Load again', accelerator: 'F5', click: () => focused()?.reload() }, { label: 'Full screen', accelerator: 'F11', click: () => w?.setFullScreen(!w.isFullScreen()) },
    { label: 'Show VoidSync', accelerator: KEY, click: () => void toggle() },
    // Not every Linux desktop has a place next to the clock to quit from.
    ...(alone.linux ? [{ label: 'Quit', accelerator: 'Ctrl+Q', click: () => void quit() }] : []),
  ] }]))
  const s = session.defaultSession
  openSites(s, () => config().home, win.isOurs)
  permissions(s, url => win.isHome(url), 'loopback', 'voidsync')
  helper = companion({
    dir: join(shared, 'built'), session: s, fetch: fetchWith(s, dress), find: id => win.homes().find(x => x.webContents.id === id)?.webContents,
    pages: { list: () => win.homes().filter(x => win.isHome(x.webContents.getURL())).map(x => ({ id: x.webContents.id, url: x.webContents.getURL(), main: x === win.mainWindow() })), send: (id, m) => win.homes().find(x => x.webContents.id === id)?.webContents.send('companion', m), front: () => void show(), go: to => void go(to) },
    page: async (f, ...a) => { await makeVoidSync(); return voidsync.webContents.executeJavaScript(`(${f})(...${JSON.stringify(a)})`) },
  })
  win.rules((p, c) => (c === discord?.webContents ? [] : helper.menu(p, c)))
  // VoidSync opens links in windows of its own. Here they belong in the browser, except for signing in to what blocks show.
  win.on.link = (url, features) => { if (/^https:\/\/(x\.com\/i\/flow\/|accounts\.pixiv\.net\/|www\.pixiv\.net\/)/.test(url)) win.popup(url, features); else void shell.openExternal(url) }
  // A page that shares its process with solid ones is solid too, see `process-per-site`. With a session of its own, the note has a process of its own and stays see-through.
  win.on.note = { partition: 'note' }
  win.on.program = 'rift'
  win.on.frame = { ...FRAME, page: { preload: join(shared, 'built', 'rift.cjs') } }
  messages()
  // Pictures of the last time.
  rmSync(sent, { recursive: true, force: true })
  helper.start()
  tray = new Tray(nativeImage.createFromPath(win.art('tray.png')))
  tray.on('click', front); tray.setToolTip('VoidSync Rift')
  drawMenu()
  shortcuts()
  // With a screen more or less, VoidSync can't stay as wide as it was.
  for (const what of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(what, (...a) => { if (big && !playing && !FAKE && changed(...a)) { playing = true; moving = compact({ quick: true }).finally(() => { moving = null }) } })
  watchUpdates()
  if (process.platform === 'win32' && app.isPackaged) app.setAsDefaultProtocolClient('voidsync-rift', process.execPath, given('user-data-dir') ? [`--user-data-dir=${given('user-data-dir')}`] : [])
  if (config().home) void begin().then(() => { if (called(process.argv)) fromPlugin() }); else win.openSetup()
}
/** Discord's web version in here, or the program Phoenix. The program starts anew for it. */
function switchTo(on) { change({ phoenix: on }); app.relaunch({ args: process.argv.slice(1).filter(a => !a.startsWith('voidsync-rift:')) }); app.quit() }
/** The plugin's own button in Phoenix, which is below ours once that's there. */
let switching = false
async function fromPlugin() {
  // That it could be pressed may mean that ours isn't on top of it.
  if (PHOENIX) { if (w && !icon) seek(); return w ? void toggle() : void show() }
  if (switching) return
  switching = true
  const { response } = await dialog.showMessageBox({ type: 'question', title: 'VoidSync Rift', icon: win.art('icon.png'), message: 'Put VoidSync into Discord Phoenix?', detail: 'Rift moves into Phoenix’s window, and its own Discord closes. That also ends a call in it. You can change back in the menu next to the clock.', buttons: ['Move into Phoenix', 'Not now'], defaultId: 0, cancelId: 1 }).finally(() => { switching = false })
  if (response === 0) switchTo(true)
}
function drawMenu() {
  const { phase, version } = updates?.state ?? {}
  tray.setContextMenu(Menu.buildFromTemplate([
    ...(phase === 'ready' ? [{ label: `Restart to update to ${version}`, click: () => void putIn() }, { type: 'separator' }] : []),
    { label: 'Open', click: front }, { label: 'Show or hide VoidSync', accelerator: KEY, registerAccelerator: false, click: () => { front(); void toggle() } },
    turning(), { label: 'How VoidSync opens', submenu: Object.entries(EFFECTS).map(([kind, label]) => ({ label, type: 'radio', checked: (config().effect ?? 'rift') === kind, click: () => take(kind) })) },
    { label: 'Write a note', click: () => win.openNote(config().notes) },
    { label: 'Change VoidSync’s address', click: win.openSetup }, ...(process.platform === 'win32' ? [{ label: 'Use Discord Phoenix', type: 'checkbox', checked: PHOENIX, click: () => switchTo(!PHOENIX) }] : []), { type: 'separator' },
    { label: 'Copy a resource report', click: () => void report() }, { label: `Version ${app.getVersion()}`, enabled: false },
    ...(alone.linux && !updates ? [] : [{ label: 'Update by itself', type: 'checkbox', checked: config().update, click: i => { change({ update: i.checked }); if (i.checked) void updates?.check() } }]),
    { type: 'separator' }, { label: 'Quit', click: () => void quit() },
  ]))
}

/** Numbers only: how much each process takes. No names, no addresses, no messages. */
let reporting = false
async function report() {
  if (reporting) return
  reporting = true
  const say = body => new Notification({ title: 'Resource report', body, icon: win.art('icon.png'), silent: true }).show()
  try {
    say('It starts in 3 seconds and takes 10. Use Rift the way you want it measured.')
    await new Promise(r => setTimeout(r, 3000))
    const whose = () => {
      const named = new Map([[process.pid, 'Program']]), add = (v, name) => { if (alive(v)) named.set(v.webContents.getOSProcessId(), name) }
      add(button, 'Button and edge'); add(discord, 'Discord')
      for (const { webContents: c } of win.homes()) if (!c.isDestroyed()) { for (const f of c.mainFrame.framesInSubtree) if (!named.has(f.osProcessId)) named.set(f.osProcessId, 'Website in a block'); named.set(c.getOSProcessId(), 'VoidSync') }
      return named
    }
    const state = () => [`VoidSync ${open ? 'open' : 'closed'}`, `window ${unseen() ? 'out of sight' : inFront() ? 'in front' : 'behind'}`, PHOENIX && `in Phoenix, ${icon ? `room for the button at ${icon.x}, ${icon.y} and ${icon.room} below` : 'no room for the button found'}`, pane && 'block beside Discord', streaming > 0 && 'streaming'].filter(Boolean).join(', ')
    await clipboard.writeText(await measure({ app, screen, named: whose, state })); say('It’s copied. Paste it wherever you need it.')
  } catch (e) { console.error('Report:', e.message); say('That didn’t work. Try again.') } finally { reporting = false }
}

/* ---------- New versions of this program, see desktop/src/update.js ---------- */

let updates = null, splash = null, again = true
function watchUpdates() {
  // On Linux only the AppImage can replace itself. A .deb belongs to the system.
  if (trial || !app.isPackaged || (alone.linux ? !image : process.platform !== 'win32')) return
  if (image) try { accessSync(dirname(image), constants.W_OK) } catch { return }
  const s = session.defaultSession
  updates = updater({
    of: image ? 'rift-linux' : 'rift', version: app.getVersion(), dir: join(app.getPath('userData'), 'updates'), wanted: () => config().update && !!config().home,
    ask: (path, signal) => s.fetch(`${config().home}/api${path}`, { credentials: 'include', cache: 'no-store', signal }),
    keys: async () => (await (await s.fetch(KEYS, { credentials: 'omit', signal: AbortSignal.timeout(15_000) })).json()).keys,
    tried: { get: () => config().tried, set: t => change({ tried: t }) },
    // It goes to the folder it's in now, whichever that is.
    install: file => {
      if (image) return void (async () => {
        try { replace(file, image) } catch (e) { console.error('Update:', e.message); if (again) startAfter(image, X11); return app.exit() }
        await Promise.all([s, session.fromPartition('persist:discord')].map(x => x.cookies.flushStore().catch(() => {})))
        if (again) startAfter(image, X11)
        app.quit(); setTimeout(() => app.exit(), 5000)
      })()
      const kid = spawn(file, ['/S', '--updated', ...(again ? ['--force-run'] : [])], { detached: true, stdio: 'ignore' })
      kid.on('error', e => { console.error('Update:', e.message); if (again) app.relaunch(); app.exit() })
      kid.on('spawn', async () => { kid.unref(); await Promise.all([s, session.fromPartition('persist:discord')].map(x => x.cookies.flushStore().catch(() => {}))); app.quit(); setTimeout(() => app.exit(), 5000) })
    },
    changed: drawMenu,
    ready: v => {
      if (splash) return
      const n = new Notification({ title: `VoidSync Rift ${v} is ready`, body: 'Click to restart it now, which also ends a call. Otherwise it’s installed the next time you quit or start it.', icon: win.art('icon.png'), silent: true })
      toasts.add(n); n.on('click', () => { toasts.delete(n); void putIn() }); n.show()
    },
  })
}
/** Never by itself while it runs, even with the window closed: there may be a call. */
const putIn = () => { again = true; return updates.install() }
async function quit() {
  if (updates?.state.phase === 'ready' && config().update) { again = false; if (await updates.install()) return }
  app.quit()
}
/** Updates first, if there's something new. It can be skipped, and a slow server isn't waited for. */
async function begin() {
  if (!updates || !config().update) return openWindow()
  if (await updates.left() && await putIn()) return
  const p = await updates.offer(2500).catch(() => null)
  if (!p || updates.often(p.version) || w) { openWindow(); return void updates.check(null, p ?? undefined) }
  const box = splash = win.openUpdate(() => { splash = null; openWindow() })
  const say = code => { if (!box.isDestroyed()) void box.webContents.executeJavaScript(code).catch(() => {}) }
  let last = 0
  const { phase } = await updates.check(n => { if (Date.now() - last > 150) { last = Date.now(); say(`part(${n})`) } }, p)
  if (splash !== box) return
  if (phase === 'ready' && !w) { say('last()'); if (await putIn()) return }
  splash = null
  openWindow(); box.destroy()
}
const focused = () => [voidsync, discord].find(v => alive(v) && v.webContents.isFocused())?.webContents ?? discord?.webContents

/** Those of the program, and of the Note Delivery blocks. They work whatever is in front. */
function shortcuts(fromPage = false) {
  globalShortcut.unregisterAll()
  globalShortcut.register(KEY, () => { if (playing) return; if (!w) return void show(); if (big ? big.window.isFocused() : inFront()) void toggle(); else { front(); void show() } })
  for (const key of config().notes.keys) {
    let ok = false
    try { ok = globalShortcut.register(key, note) } catch { /* not a key Windows knows */ }
    if (!ok && fromPage) toast({ title: `${key} only works inside VoidSync`, body: 'Another program uses these keys, maybe your other VoidSync. Close it, or pick others in the header of Note Delivery.', to: 'block:delivery' })
  }
}
/** While someone is in VoidSync, the page does it itself, so the note can fly into its block. */
function note() {
  if (open && !moving && (big?.window ?? w)?.isFocused() && alive(voidsync) && voidsync.webContents.isFocused()) voidsync.webContents.send('write')
  else if (config().home) win.openNote(config().notes)
}

/* ---------- What pages may do ---------- */

const wants = new Map(), sources = async () => (await desktopCapturer.getSources({ types: ['window', 'screen'], thumbnailSize: { width: 400, height: 225 }, fetchWindowIcons: true }))
  .filter(x => x.id.startsWith('screen:') || (x.name && !x.thumbnail.isEmpty())).map(x => ({ id: x.id, name: x.name, kind: x.id.split(':')[0], picture: x.thumbnail.toDataURL(), icon: x.appIcon && !x.appIcon.isEmpty() ? x.appIcon.resize({ width: 32 }).toDataURL() : '' }))
/** How many streams on Discord go through this program. Decoration holds still meanwhile, as all that moves on a shared screen is sent too. */
let streaming = 0
/** The one who asks what to stream, as Discord or as VoidSync. Only Windows can give the PC's sound. */
const asks = {}
const asking = (look, sound) => (asks[look] ??= sharing({ here, trace, own: () => win.homes().map(x => x.webContents).filter(c => !c.isDestroyed() && win.isHome(c.getURL())), warn: body => toast({ title: 'Streaming', body }), sound: process.platform === 'win32' ? sound : '', ...(look === 'discord' && { tell: liveBar, going: on => { streaming += on ? 1 : -1; trace('quiet', streaming > 0); for (const { webContents: c } of win.homes()) if (!c.isDestroyed()) c.send('quiet', streaming > 0) } }), kept: () => config().streams?.[look], keep: x => change({ streams: { ...config().streams, [look]: x } }) }))
function askWhat(look, sound, heard) {
  if (look === 'voidsync' && big) return asking(look, sound).answer({ window: big.window, area: big.main, card: true, look, heard, hue: config().notes.hue })
  const area = () => { const { width, height } = w.getContentBounds(), y = w.isFullScreen() ? 0 : barOf().bar; return { x: 0, y, width, height: Math.max(1, height - y) } }
  return asking(look, sound).answer({ window: w, area, look, heard, hue: config().notes.hue, tone: icon?.list, light: !!top?.light })
}
/** The sound of a stream on Discord, in the bar on top. It's only there while one goes out. */
let live = null
function liveBar(parts) {
  if (!w) return
  if (parts && !alive(live)) { live = own('live'); w.contentView.addChildView(live); live.webContents.on('did-finish-load', arrange) }
  if (!parts && live) { const v = live; live = null; w.contentView.removeChildView(v); v.webContents.close() }
  arrange()
}
/** `ours` says which pages of a session may use the microphone and so on. Everything else, such as players in them, may only fill the screen. */
function permissions(s, ours, sound, look) {
  const OURS = new Set(['notifications', 'media', 'display-capture', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen', 'pointerLock', 'background-sync', 'speaker-selection', 'persistent-storage', 'window-management']), ANY = new Set(['fullscreen', 'clipboard-sanitized-write', 'mediaKeySystem', 'pointerLock', 'storage-access', 'top-level-storage-access'])
  const may = (what, url) => ANY.has(what) || (OURS.has(what) && ours(url ?? ''))
  s.setPermissionRequestHandler((_c, what, answer, d) => answer(may(what, d.requestingUrl)))
  s.setPermissionCheckHandler((_c, what, origin) => may(what, origin))
  s.setDisplayMediaRequestHandler((req, answer) => void (async () => {
    if (!req.frame || !ours(req.frame.url)) return answer(null)
    const c = [voidsync, discord].find(v => alive(v) && v.webContents.mainFrame === req.frame.top)?.webContents
    // The radio only wants the sound. Of a picture nobody sees, any screen will do.
    if (c && wants.get(c.id) === 'sound') { const [video] = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } }); return answer({ video, audio: sound }) }
    if (w && (c || look === 'discord')) { const it = await askWhat(look, sound, req.audioRequested); (c && !c.isDestroyed() ? c : null)?.focus(); return answer(it) }
    // A block in a window of its own has no room for it.
    const it = await win.pickScreen(null, sources, req.audioRequested && process.platform === 'win32')
    answer(it ? { video: { id: it.id, name: it.name }, ...(it.sound && { audio: sound }) } : null)
  })().catch(e => { trace('share', e?.message); try { answer(null) } catch { /* it was answered */ } }))
}

/* ---------- The window ---------- */

const originOf = url => URL.parse(url)?.origin ?? ''
const safe = { sandbox: true, contextIsolation: true, nodeIntegration: false }
const own = name => {
  const v = new WebContentsView({ webPreferences: { ...safe, preload: join(here, 'src', 'own.cjs'), /* The rift gets ready while it's hidden, and then rests like the others, see `ready`. */ backgroundThrottling: name !== 'rift' } })
  v.setBackgroundColor('#00000000'); v.webContents.on('will-navigate', e => e.preventDefault())
  void v.webContents.loadFile(join(here, 'pages', `${name}.html`))
  return v
}
function openWindow() {
  if (w) return
  if (PHOENIX) return void waitForPhoenix()
  w = new BaseWindow({ ...win.place('rift', 1440, 900), minWidth: 640, minHeight: 480, title: 'VoidSync Rift', titleBarStyle: 'hidden', icon: win.art('icon.png'), backgroundColor: '#1e1f22', show: false, autoHideMenuBar: true })
  w.setMenuBarVisibility(false)
  win.remember('rift', w)
  makeDiscord()
  w.contentView.addChildView(discord)
  furnish()
  if (config().windows.rift?.max ?? true) w.maximize()
  w.show(); arrange()
}
/** Waits for Phoenix, and gives each one that starts a window of Rift's. */
async function waitForPhoenix() {
  if (phoenix) return
  phoenix = { front: false, bring: () => false, launch: () => false }
  phoenix = await follow({
    window: () => w, rail: list, below: () => (button?.getVisible() ? button.getBounds().y + button.getBounds().height : TOP), busy: () => playing,
    found: at => {
      w = new BaseWindow({ ...at, title: 'VoidSync Rift', icon: win.art('icon.png'), frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: false, thickFrame: false, resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false, /* Not in the list for Alt + Tab either. */ type: 'toolbar', skipTaskbar: true, show: false })
      cut(w)
      top = { tall: TOP, light: false }; icon = null; side = 0; since = Date.now(); gone = true; seen = false; next = settled = 0
      discord = asView({ bring: () => phoenix.bring(), picture: async b => { const [p] = await phoenix.look(b).catch(() => [null]); return p ? nativeImage.createFromBitmap(p[0], { width: p[1], height: p[2] }) : nativeImage.createEmpty() } })
      furnish()
      if (later !== null) { const to = later; later = null; setTimeout(() => void (to ? go(to) : toggle(true)), 400) }
    },
    glance: x => { if (x === undefined || Math.abs(x - side) < 24) seek() },
    scrolled: async () => { const before = JSON.stringify(icon); seek(1); await lookForIcon(); if (before === JSON.stringify(icon)) return false; glance(); return true },
    turned: () => { stir(); giveWay() },
  })
  // It may already have messages for people before Phoenix is there.
  if (!w) void listen()
}
/** Everything in the window besides Discord. */
function furnish() {
  ;[button, edge, drop, rift, bar] = ['button', 'edge', 'drop', 'rift', ...(PHOENIX ? [] : ['bar'])].map(own)
  for (const v of [edge, drop, button, rift, bar]) if (v) w.contentView.addChildView(v)
  for (const v of [edge, drop, rift, button]) v.setVisible(false)
  button.webContents.on('did-finish-load', tell)
  rift.webContents.on('did-finish-load', ready)
  bar?.webContents.on('did-finish-load', arrange)
  edge.webContents.on('did-finish-load', stir)
  for (const what of ['resize', 'maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen']) w.on(what, () => { unchoose(); arrange(); unpark() })
  w.on('close', e => { if (leaving) return; e.preventDefault(); w.hide(); hint() })
  w.on('closed', () => { big?.gone(); w = big = null; for (const v of [discord, voidsync, button, edge, drop, rift, bar, choice, live, line, ...panes.values()]) if (alive(v)) v.webContents.close(); panes.clear(); line = null; back = false; if (PHOENIX) { voidsync = null; open = dozed = shrunk = opening = false; icon = null; wish = null; pane = ''; choice = live = null; void listen() } })
  arrange()
  win.openWidgets()
  void learn()
  // VoidSync's page comes when someone wants it. Until then the program hears of messages by itself.
  if (REST === Infinity) void makeVoidSync(); else void listen()
  // What Discord piled up goes once nobody has seen it for a while. Never while it's on the screen: it would have to make all of that again.
  for (const what of ['hide', 'minimize']) w.on(what, () => { clearTimeout(openWindow.tidy); if (!PHOENIX) openWindow.tidy = setTimeout(() => { if (unseen()) slim() }, 10 * 60_000) })
  for (const what of ['hide', 'minimize']) w.on(what, sleepy)
  for (const what of ['show', 'restore']) w.on(what, awake)
  for (const what of ['focus', 'blur']) w.on(what, giveWay)
  clearInterval(openWindow.timer); openWindow.timer = setInterval(() => { if (Date.now() >= next) void lookForIcon() }, PHOENIX ? 200 : 600)
  for (const what of ['resize', 'show', 'restore']) w.on(what, () => seek())
  if (!PHOENIX) w.on('focus', () => seek(1))
  for (const what of ['focus', 'blur']) w.on(what, stir)
}
function hint() {
  if (config().told) return
  change({ told: true })
  new Notification({ title: 'VoidSync Rift is still running', body: alone.linux ? 'Calls and messages go on. Start it again to open it, or press Ctrl+Q in it to quit.' : 'It’s next to the clock, so calls and messages go on. Right-click it there to quit.', silent: true }).show()
}
function front() { if (!config().home) return win.openSetup(); if (!w) { openWindow(); if (PHOENIX && !phoenix.bring() && !phoenix.launch()) toast({ title: 'Discord Phoenix isn’t running', body: 'Start it with Sunbird, and VoidSync is in it.', to: '' }); return } if (big) { big.window.show(); big.window.focus(); return voidsync.webContents.focus() } if (PHOENIX) { phoenix.bring(); w.focus(); return } if (w.isMinimized()) w.restore(); w.show(); w.focus() }
const show = async () => { front(); if (!w) { later ??= ''; return } if (!open) await toggle(true) }
async function go(to) {
  if (!to) return show()
  // It opens where it's asked to, not where it was.
  const slept = dozed; dozed = false
  if (alive(voidsync)) { await show(); return voidsync.webContents.send('go', to) }
  front(); if (!w) { later = to; return } await makeVoidSync(`/?go=${encodeURIComponent(to)}`); if (slept && open && alive(voidsync)) { voidsync.setVisible(true); voidsync.webContents.focus() } await show()
}

const list = () => (icon ? Math.round(icon.x * 2 + icon.size) : LIST)
let places = null
/** Until Discord's bar is there, on its sign-in page for one, the buttons lie over the page. If it never shows up, they get a bar of their own. */
const barOf = () => (w.isFullScreen() ? { bar: 0 } : top ? { bar: top.tall } : { bar: BAR, above: inside(discord.webContents.getURL()) && Date.now() - since > 12_000 })
function arrange() {
  if (!w) return
  const { width, height } = w.getContentBounds(), p = places = layout(width, height, { split, turned, share, open: shrunk, strip, side, pane: paneNow(width), ...barOf(), list: icon ? list() : places?.list ?? LIST })
  p.list = icon ? list() : places.list ?? LIST
  // Whoever fills the screen gets all of it.
  const all = { x: 0, y: 0, width, height }, beside = filled === 'pane' ? all : p.pane
  if (filled === 'discord') p.discord = all
  if (alive(line)) { line.setVisible(!!p.pane && filled !== 'pane'); if (p.pane) line.setBounds({ ...p.pane, x: p.pane.x - 6, width: p.pane.width + 6 }) }
  for (const [id, v] of panes) if (alive(v)) { v.setVisible(!!beside && id === pane && v.there); if (beside) v.setBounds(filled === 'pane' ? all : { ...beside, x: beside.x + 2, width: beside.width - 2 }) }
  for (const [v, b] of [[discord, p.discord], [big ? null : voidsync, p.voidsync], [edge, p.edge], [drop, p.drop], [rift, { x: 0, y: 0, width, height }]]) if (alive(v)) v.setBounds(b)
  const b = barOf(), full = w.isFullScreen()
  if (alive(bar)) bar.setVisible(!full)
  // Beside a narrower Discord, the bar above VoidSync or a block is this one's.
  const from = turned && shrunk ? p.voidsync.x : p.pane?.x, own = from !== undefined && !!top, column = own && { x: from, width: width - from }
  if (!full && alive(bar)) bar.setBounds(own ? { ...column, y: 0, height: b.bar } : top ? { x: width - BUTTONS, y: 0, width: BUTTONS, height: b.bar } : { x: 0, y: 0, width, height: b.bar })
  if (alive(bar)) bar.webContents.send('bar', { own: !!b.above, void: own, light: !own && !!top?.light, max: w.isMaximized() })
  const parts = asks.discord?.parts()
  if (alive(live) && parts) {
    const at = pill(width, { n: Object.keys(parts).length, height: b.bar, buttons: BUTTONS, icons: top ? undefined : 8, column })
    live.setVisible(!full); live.setBounds(at.bounds); live.webContents.send('live', { parts, small: at.small, light: !own && !!top?.light })
  }
  const room = roomy()
  button.setBounds(strip ? { x: 0, y: b.bar, width: LIST, height: Math.max(height - b.bar, 1) } : { x: 0, y: Math.round(p.discord.y + (icon?.y ?? 4) - 5), width: list(), height: room + (PHOENIX && icon ? icon.room : dockNow().high) })
  makeRoom()
}
/** How high the button's own part is, in Discord's list. */
const roomy = () => Math.round((strip || !icon ? 40 : icon.size) + 10)
/** Whether Discord is narrower now, to make room for VoidSync on the right. */
let shrunk = false
/** From the upper part to a column on the right and back. */
function rotate(to = !turned) { turned = to; change({ turned }); shrunk = turned && open && !big; if (w) { arrange(); stir() } drawMenu() }
/** The button: opens it that way, turns it if it's open the other way, or closes it. */
async function press(side) {
  if (moving) await moving
  if (open && turned === side) return toggle(false)
  if (turned !== side) rotate(side)
  if (!open) return toggle(true)
}
/** The choice of how VoidSync opens, beside the button. It's only there while someone chooses. */
let choice = null
/** Opens one of these at `y`, and tells it what it needs. Clicking elsewhere closes it, also on what opened it. */
function offer(name, { y, wide, high: tall }, tell) {
  const v = choice = own(name), b = button.getBounds(), { height } = w.getContentBounds()
  v.name = name; v.setBounds({ x: b.x + b.width + 4, y: Math.max(0, Math.min(Math.round(y), height - tall)), width: wide, height: tall }); w.contentView.addChildView(v)
  v.webContents.once('did-finish-load', () => { if (!alive(v)) return; tell(v.webContents); v.webContents.focus(); v.webContents.on('blur', () => { left = { name, at: Date.now() }; unchoose(v) }) })
}
let left = null
function choose() {
  if (alive(choice)) return unchoose()
  const b = button.getBounds(), { width, height } = w.getContentBounds(), wide = Math.min(668, width - b.width - 12), rows = Math.ceil((Object.keys(EFFECTS).length - 1) / 3), high = Math.min(Math.round(rows * ((wide - 60) / 3 * .625 + 59) + (wide - 40) * .3 + 59 + (still() ? 87 : 63)), height)
  offer('choose', { y: strip ? b.y + 8 : b.y, wide, high }, c => c.send('choose', { effect: config().effect, still: still() }))
}
function unchoose(v = choice) { if (choice === v) choice = null; if (!alive(v)) return; w?.contentView.removeChildView(v); v.webContents.close() }
const EFFECTS = { rift: 'Rift', hole: 'Black hole', nova: 'Supernova', stars: 'Constellation', dawn: 'Sunrise', meteor: 'Meteor shower', genesis: 'Genesis' }
function take(effect) { if (!EFFECTS[effect]) return; change({ effect }); if (alive(rift)) ready(); drawMenu() }
/** The drawing gets ready out of sight. Only for that the window isn't held back: one page that isn't keeps all of them drawing. */
let readying = 0
function ready() {
  clearTimeout(readying); rift.webContents.setBackgroundThrottling(false); readying = setTimeout(rested, 20_000)
  rift.webContents.send('effect', small())
}
function rested() { clearTimeout(readying); if (alive(rift)) rift.webContents.setBackgroundThrottling(true) }
/** What plays in the window. Genesis needs all screens, so closing VoidSync in the window afterwards is up to the hole. */
const small = () => { const { effect } = config(); return effect === 'genesis' ? 'hole' : EFFECTS[effect] ? effect : 'rift' }
const turning = () => ({ label: 'VoidSync on the right side', type: 'checkbox', checked: turned, click: () => rotate() })
function tell() {
  if (!alive(button)) return
  button.setVisible(strip || !!icon)
  const dock = dockNow()
  button.webContents.send('button', { open, waiting, unread, size: strip ? 40 : icon?.size ?? 40, room: roomy(), around: icon?.list, face: ICON, veiled, come, still: still(), dock: dock.high ? { blocks: dock.blocks.map(b => ({ ...b, on: b.id === pane, plays: alive(panes.get(b.id)) && panes.get(b.id).webContents.isCurrentlyAudible() })) } : null, ...(strip && { icon: ICON, list: '#1e1f22' }), /* In Phoenix there's no picture below it, only the plugin's bars, which it covers. */ ...(PHOENIX && { icon: ICON, cover: icon?.list }) })
}

/* ---------- VoidSync's page, which only stays while it's of use ---------- */

let coming = null, ear = null, letting = 0
/** Resolves once there's something to see. */
function makeVoidSync(path = '/') {
  clearTimeout(letting)
  if (alive(voidsync)) return coming
  const v = voidsync = new WebContentsView({ webPreferences: { ...safe, spellcheck: true, autoplayPolicy: 'no-user-gesture-required', v8CacheOptions: 'bypassHeatCheck', nodeIntegrationInSubFrames: true, preload: join(shared, 'built', 'rift.cjs'), additionalArguments: [`--voidsync-home=${config().home}`, '--voidsync-mini=no', win.named()] } }), c = v.webContents
  if (floats.radio) floats.told.set(c, floats.radio)
  v.setBackgroundColor('#0c0716'); v.setVisible(false)
  w.contentView.addChildView(v, LOW)
  arrange()
  coming = new Promise(done => { c.once('did-finish-load', () => setTimeout(done, 350)); c.once('did-fail-load', () => setTimeout(done, 350)); setTimeout(done, 8000) })
  c.on('did-finish-load', () => { if (win.isHome(c.getURL())) setTimeout(() => { if (alive(v)) { ear?.stop(); ear = null } }, 3000) })
  // The window with the page in it, as the shared part knows it.
  win.adopt(standIn(v, () => open), path)
  return coming
}
/** The window as the shared part knows it, with the page of `v` in it. `here`: whether that's what people look at. */
function standIn(v, here) {
  const c = v.webContents, kept = {}
  return new Proxy(w, {
    set: (_t, k, x) => { kept[k] = x; return true },
    get: (t, k) => {
      if (k in kept) return kept[k]
      if (k === 'webContents') return c
      if (k === 'isDestroyed') return () => t.isDestroyed() || c.isDestroyed()
      if (k === 'loadURL' || k === 'loadFile') return (...a) => c[k](...a)
      if (k === 'setBackgroundColor') return x => v.setBackgroundColor(x)
      if (k === 'isFocused') return () => (big?.window ?? t).isFocused() && here()
      const at = big && v === voidsync && /^(is(Focused|Visible|Minimized)|get(Content)?Bounds|show|focus|restore)$/.test(k) ? big.window : t, x = at[k]
      return typeof x === 'function' ? x.bind(at) : x
    },
  })
}

/* ---------- The dock, and one block beside Discord ---------- */

/** What the server said last about the blocks on someone's boards. It's kept, so the dock arrives with the button. */
let blocks = config().blocks ?? []
/** The blocks beside Discord, by id: the one that's shown, and those that still play. `pane` is the one that's shown. */
const panes = new Map()
let pane = '', paneShare = config().paneShare ?? PANE, line = null, /** Who fills the whole screen, with a video for one. */ filled = '', /** The one from last time came back. */ back = false
/** VoidSync is on its way, so its room has to be right already. */
let opening = false
const paneNow = width => (pane && !filled ? paneWide(width, paneShare, (open || opening) && !big ? (turned ? 400 : side || LIST) : null) : 0)
/** VoidSync is there and has no room for it, or is on all screens. Then the block is on its board, not here. */
function park() { if (pane && (big || !paneNow(w.getContentBounds().width))) tuck(pane) }
function unpark() { if (pane && !big && !alive(panes.get(pane)) && paneNow(w.getContentBounds().width)) { makePane(pane); lit() } }
function dockNow() {
  const some = w ? docked(blocks, config().dock).slice(0, fits(w.getContentBounds().height)) : []
  // In Phoenix there's as much room as the plugin made, see its settings.
  if (PHOENIX) { while (some.length && high(some.length, blocks.length) > (icon?.room ?? 0)) some.pop(); if (high(some.length, blocks.length) > (icon?.room ?? 0)) return { blocks: [], high: 0 } }
  return { blocks: some, high: high(some.length, blocks.length) }
}
async function learn() {
  const { home } = config(), get = path => fetchWith(session.defaultSession)(`${home}/api${path}`, { credentials: 'include', signal: AbortSignal.timeout(10_000) })
  try {
    const [a, b] = await Promise.all([get('/board'), get('/boards')])
    // Without the server, it stays as it was. Signed out, there's no dock.
    if (a.ok && b.ok) blocks = known(await a.json(), await b.json()); else if (a.status === 401) blocks = []; else return
  } catch { return }
  if (JSON.stringify(blocks) !== JSON.stringify(config().blocks ?? [])) change({ blocks })
  if (w) { arrange(); tell() }
}
/** Room in Discord's list, for as many as there are. One after the other, or an older one would stay. */
let roomFor = 0, roomKey = '', making = Promise.resolve()
function makeRoom(fresh = false) {
  making = making.then(async () => {
    if (!alive(discord)) return
    if (fresh) { roomFor = 0; roomKey = '' }
    const n = dockNow().high, old = roomKey
    if (n === roomFor || (!fresh && !inside(discord.webContents.getURL()))) return
    roomFor = n; roomKey = n ? await discord.webContents.insertCSS(dockCss(n)) : ''
    if (old) await discord.webContents.removeInsertedCSS(old)
  }).catch(() => {})
}
/** While VoidSync is open, Discord's endless little animations play once instead: each of them, also out of sight, makes the whole window be drawn again. What opens with one still opens. */
let calmed = '', calming = Promise.resolve()
function calmDiscord(fresh = false) {
  calming = calming.then(async () => {
    if (!alive(discord)) return
    if (fresh) calmed = ''
    const c = discord.webContents
    if (open && !calmed && inside(c.getURL())) calmed = await c.insertCSS(CALM_CSS)
    else if (!open && calmed) { const k = calmed; calmed = ''; await c.removeInsertedCSS(k) }
  }).catch(() => {})
}
/** Shows a block beside Discord, or puts it away when it's there. */
function pin(id) {
  if (!w || !config().home) return
  const before = pane
  pane = before === id ? '' : id
  change({ pane })
  if (before) tuck(before)
  if (pane) {
    if (!alive(line)) { line = own('pane'); w.contentView.addChildView(line, LOW); line.webContents.on('did-finish-load', () => lit()) }
    if (!alive(panes.get(pane))) makePane(pane)
  } else if (line) { const v = line; line = null; w.contentView.removeChildView(v); v.webContents.close() }
  lit(); arrange(); tell()
  // Typing in Discord goes on.
  if (w.isFocused()) (open && alive(voidsync) ? voidsync : discord).webContents.focus()
}
const lit = () => { if (alive(line)) line.webContents.send('pane', !!panes.get(pane)?.there) }
function makePane(id) {
  const v = new WebContentsView({ webPreferences: { ...safe, spellcheck: true, autoplayPolicy: 'no-user-gesture-required', v8CacheOptions: 'bypassHeatCheck', nodeIntegrationInSubFrames: true, preload: join(shared, 'built', 'rift.cjs'), additionalArguments: [`--voidsync-home=${config().home}`, '--voidsync-mini=yes', win.named()] } }), c = v.webContents
  panes.set(id, v); v.there = false; v.setBackgroundColor('#171026'); v.setVisible(false)
  w.contentView.addChildView(v, alive(line) ? w.contentView.children.indexOf(line) + 1 : LOW)
  // It may be out in a small window, since VoidSync was closed with it playing.
  const small = floats.all.get(id)
  if (small && !small.isDestroyed()) { if (small.radio) floats.told.set(c, small.radio); small.close() }
  const shown = () => setTimeout(() => { if (!alive(v) || v.there) return; v.there = true; lit(); arrange() }, 350)
  c.on('did-finish-load', shown); c.on('did-fail-load', shown)
  c.on('dom-ready', () => { if (win.isHome(c.getURL())) void c.insertCSS('.block.widget .block-head { -webkit-app-region: no-drag !important; app-region: no-drag !important }') })
  c.on('destroyed', () => lost(id, v))
  c.on('audio-state-changed', () => { tell(); if (!c.isCurrentlyAudible()) setTimeout(() => { if (id !== pane && panes.get(id) === v) tuck(id) }, 30_000) })
  fills(c, 'pane')
  win.adoptBlock(id, standIn(v, () => pane === id && alive(v) && c.isFocused()))
}
/** Out of sight. Only what plays stays, until it's quiet. */
function tuck(id) {
  const v = panes.get(id)
  if (!alive(v)) return void panes.delete(id)
  if (v.webContents.isCurrentlyAudible()) return v.setVisible(false)
  close(id)
}
function close(id) { const v = panes.get(id); panes.delete(id); if (!alive(v)) return; w?.contentView.removeChildView(v); v.webContents.close() }
/** Closed by its own X, or by the board that wants it back. */
function lost(id, v) {
  if (panes.get(id) !== v || leaving || !w) return
  panes.delete(id); try { w.contentView.removeChildView(v) } catch { /* it's gone */ }
  if (pane === id) pin(id); else tell()
}
/** A video that fills the screen isn't left with a block beside it. */
function fills(c, who) {
  c.on('enter-html-full-screen', () => { filled = who; if (who === 'pane' && alive(panes.get(pane))) w.contentView.addChildView(panes.get(pane)); arrange() })
  c.on('leave-html-full-screen', () => { filled = ''; arrange() })
}
/** What a block in the dock can do besides being clicked. */
function dockMenu(id) {
  const ids = docked(blocks, config().dock).map(b => b.id), at = ids.indexOf(id), set = list => { change({ dock: list }); arrange(); tell() }
  if (at < 0) return
  const swap = to => () => { const list = [...ids]; list.splice(at, 1); list.splice(to, 0, id); set(list) }
  Menu.buildFromTemplate([
    { label: pane === id ? 'Put away' : 'Pin beside Discord', click: () => pin(id) }, { type: 'separator' },
    { label: 'Move up', enabled: at > 0, click: swap(at - 1) }, { label: 'Move down', enabled: at < ids.length - 1, click: swap(at + 1) },
    { label: 'Take out of the dock', click: () => set(ids.filter(x => x !== id)) }, { type: 'separator' }, { label: 'Choose blocks…', click: dockChoose },
  ]).popup({ window: w })
}
async function dockChoose() {
  // The click that closed it was on what opens it.
  if (alive(choice) || (left?.name === 'dock' && Date.now() - left.at < 300)) return unchoose()
  await learn()
  if (!w || alive(choice) || !blocks.length) return
  const { high: tall } = dockNow(), b = button.getBounds(), { width, height } = w.getContentBounds()
  offer('dock', { y: b.y + (strip ? 64 : roomy()) + tall - 60, wide: Math.min(330, width - b.width - 12), high: Math.min(112 + blocks.length * 48 + (blocks.length > 10 ? 44 : 0), 520, height) }, c => c.send('dock', { all: blocks, ids: docked(blocks, config().dock).map(x => x.id), most: MOST }))
}

/** One connection to the server for messages, pings and the number on the button, while there's no page. */
function listen() {
  const { home } = config(), s = session.defaultSession, get = fetchWith(s)
  ear ??= background({
    home, cookies: s.cookies, ask: path => get(home + path, { credentials: 'include', signal: AbortSignal.timeout(20_000) }),
    count: badge, told: t => { void helper.fresh(); void told(t, path => get(home + path, { credentials: 'include' })) },
    // The server can't be heard from here right now. VoidSync still isn't loaded for that.
    lost: () => { ear = null; setTimeout(() => { if (w && !alive(voidsync)) void listen() }, 5 * 60_000) },
    newer: () => void updates?.check(),
  })
  return ear.start()
}
/** What goes on in a small window of its own while VoidSync is closed: music and watchrooms. `radio` is the one that's heard there. */
const floats = { all: new Map(), radio: 0, /** Which page still has to be told what it plays. */ told: new WeakMap(), from: null }
ipcMain.on('tuned', e => { const n = floats.told.get(e.sender) ?? 0; floats.told.delete(e.sender); e.returnValue = n })
const ask = () => new Promise(done => {
  const v = voidsync, t = setTimeout(done, 3000, {}), got = (e, a) => { if (e.sender === v.webContents) { clearTimeout(t); done(a ?? {}) } }
  ipcMain.on('busy', got); setTimeout(() => ipcMain.off('busy', got), 3100)
  v.webContents.send('busy')
})
async function floatOut() {
  const v = voidsync, now = await ask()
  floats.from = v
  if (open || !alive(v) || v !== voidsync) return
  const wanted = (Array.isArray(now.pop) ? now.pop : []).map(id => ({ id: String(id), kind: 'room' }))
  if (now.tuned) {
    // The block of that radio, on whichever board. A shared board's own radio is the one that's there.
    const all = await fetchWith(session.defaultSession)(`${config().home}/api/board`, { credentials: 'include', signal: AbortSignal.timeout(5000) }).then(r => r.json(), () => []), one = all.find?.(b => b.type === 'radio' && b.config?.room === now.tuned)?.id ?? now.here?.find(id => !all.some?.(b => b.id === id))
    if (one) wanted.push({ id: one, kind: 'radio' })
  }
  if (open || !alive(v)) return
  const made = wanted.filter(x => !floats.all.has(x.id) && !alive(panes.get(x.id)) && !config().widgets.includes(x.id)).map(({ id, kind }, n) => {
    const a = screen.getDisplayMatching(w.getBounds()).workArea, size = kind === 'radio' ? { width: 380, height: 460 } : { width: 600, height: 480 }, at = { left: Math.max(a.x + 8, a.x + a.width - size.width - 16 - n * 616), top: a.y + a.height - size.height - 16, ...size, ...config().floats?.[kind] }
    if (floats.all.has(id)) return null
    const f = win.openWidget(id, Object.entries(at).map(([k, x]) => `${k}=${Math.round(x)}`).join())
    if (!f) return null
    // It's only there for now, and doesn't come back with the program.
    change({ widgets: config().widgets.filter(x => x !== id) })
    floats.all.set(id, f); if (kind === 'radio') floats.told.set(f.webContents, floats.radio = f.radio = now.tuned)
    f.on('close', () => { const b = f.getBounds(); change({ floats: { ...config().floats, [kind]: { left: b.x, top: b.y, width: b.width, height: b.height } } }) })
    f.on('closed', () => { floats.all.delete(id); if (kind === 'radio') floats.radio = 0 })
    return new Promise(r => { f.webContents.once('did-finish-load', () => setTimeout(r, 1500)); f.once('closed', r); setTimeout(r, 15_000) })
  }).filter(Boolean)
  if (!made.length) return
  await Promise.all(made)
  if (!open) void rest()
}
/** VoidSync is open again: what was out goes back to its place on the board. */
async function floatIn() {
  if (!floats.all.size || !alive(voidsync)) return
  const v = voidsync, ids = [...floats.all.keys()]
  // Opened again before it was unloaded: the radio had already moved out, so it's told again.
  if (floats.radio && floats.from === v) { floats.told.set(v.webContents, floats.radio); v.webContents.reload() }
  await new Promise(r => setTimeout(r, 1200))
  if (!open || v !== voidsync || !alive(v)) return
  await v.webContents.executeJavaScript(`{ const c = new BroadcastChannel('voidsync-widgets'); for (const home of ${JSON.stringify(ids)}) c.postMessage({ home }); setTimeout(() => c.close(), 500) }`).catch(() => {})
  setTimeout(() => { for (const id of ids) { const f = floats.all.get(id); if (open && f && !f.isDestroyed()) f.close() } }, 1000)
}
/** The edge only moves while someone is there to see it. */
function stir() { if (alive(edge)) edge.webContents.send('calm', calm, !open || !inFront(), turned) }
function letGo(wait = REST) {
  clearTimeout(letting)
  if (wait < Infinity && alive(voidsync)) letting = setTimeout(() => void rest(), wait)
}
/** VoidSync is closed, so nothing of it stays: boards go with the page. Only music and watchrooms go on, and what's on its way to the server is waited for. */
async function rest() {
  const v = voidsync, still = () => alive(v) && !open && !moving
  if (!still()) return
  const now = await ask()
  if (now.pings) change({ pings: { sound: now.pings.sound !== false, popup: now.pings.popup !== false } })
  if (!still()) return
  // Music and watchrooms go on in small windows, see `floatOut`. What can't, such as a sound that's shared with others, goes on here.
  if (now.sending || now.together || v.webContents.isCurrentlyAudible()) return letGo(5000)
  w.contentView.removeChildView(v); v.webContents.close()
  void listen()
}
/** Discord loads what it lost again, so it's only asked to let go of things once it holds this much, in MB. */
const LARGE = 700
const holds = c => { const m = app.getAppMetrics().find(m => m.pid === c.getOSProcessId())?.memory; return m ? (m.privateBytes ?? m.workingSetSize) / 1024 : Infinity }
/** As if the computer ran out of memory: Discord throws away what it can make again. All other pages do so as well, whichever is asked. Never in a call. */
function slim() {
  if (!alive(discord) || discord.webContents.isCurrentlyAudible() || holds(discord.webContents) < LARGE) return
  const d = discord.webContents.debugger
  if (d.isAttached()) return
  try { d.attach(); void d.sendCommand('Memory.simulatePressureNotification', { level: 'critical' }).catch(() => {}).finally(() => { try { d.detach() } catch { /* gone with the page */ } }) } catch { /* not now, then */ }
}
/** Minimised or next to the clock with VoidSync open: after a while it goes as if it was closed, and comes back with the window. What plays, waits or is on its way stays. */
let dozed = false, dozing = 0
const unseen = () => !!w && (!w.isVisible() || w.isMinimized())
function sleepy() { clearTimeout(dozing); if (DOZE < Infinity && unseen()) dozing = setTimeout(() => void doze(), DOZE) }
async function doze() {
  const v = voidsync, may = () => unseen() && open && !big && !playing && !moving && alive(v) && v === voidsync
  if (!may()) return sleepy()
  const now = await ask()
  if (!may()) return sleepy()
  // No answer isn't a yes.
  if (!now.pings || now.busy || now.sending || now.together || v.webContents.isCurrentlyAudible()) return sleepy()
  change({ pings: { sound: now.pings.sound !== false, popup: now.pings.popup !== false } })
  dozed = true; trace('dozes'); w.contentView.removeChildView(v); v.webContents.close()
  void listen(); sleepy()
}
function awake() {
  clearTimeout(dozing)
  if (!dozed) return
  dozed = false
  if (!open || big) return
  void makeVoidSync().then(() => { if (open && w?.isFocused() && alive(voidsync)) voidsync.webContents.focus() }); voidsync.setVisible(true)
}
/** While another program is in front, VoidSync's processes come after it. Never one that plays something, and never Discord's. Only Windows lets a program take that back. */
function giveWay() {
  if (process.platform !== 'win32') return
  clearTimeout(giveWay.timer)
  giveWay.timer = setTimeout(() => {
    const away = !inFront() && !big?.window.isFocused() && !BrowserWindow.getFocusedWindow()
    for (const { webContents: c } of win.homes()) if (!c.isDestroyed() && win.isHome(c.getURL())) for (const f of c.mainFrame.framesInSubtree) try { /* 0 would be this program itself. */ if (f.osProcessId) setPriority(f.osProcessId, away && !c.isCurrentlyAudible() ? system.priority.PRIORITY_BELOW_NORMAL : system.priority.PRIORITY_NORMAL) } catch { /* it just went */ }
  }, 400)
}
/** What the page would do for a message: its sound, and a notification with the face. */
async function told(t, ask) {
  const { pings } = config(), sound = pings.sound !== false && (t.ping || t.private), face = /^\/api\/files\/[0-9a-f]{32}$/.test(t.who.avatar ?? '')
  let icon = ''
  if (sound || face) {
    // Only pages can play sounds and read all kinds of pictures. This one is there for a few seconds.
    const b = new BrowserWindow({ show: false, width: 200, height: 200, webPreferences: { ...safe, autoplayPolicy: 'no-user-gesture-required', backgroundThrottling: false } })
    setTimeout(() => b.destroy(), 8000)
    try {
      await b.loadFile(join(shared, 'pages', 'ring.html'))
      if (sound) void b.webContents.executeJavaScript('ring()').catch(() => {})
      const r = face && await ask(t.who.avatar), type = r ? r.headers.get('content-type') ?? '' : ''
      if (r?.ok && /^image\/[\w.+-]+$/.test(type)) icon = await b.webContents.executeJavaScript(`face(${JSON.stringify(`data:${type};base64,${Buffer.from(await r.arrayBuffer()).toString('base64')}`)})`)
    } catch { /* without them, then */ }
  }
  if (pings.popup !== false) toast({ ...t, icon })
}
function badge(n, picture) {
  unread = Number(n) || 0; tell()
  w?.setOverlayIcon(unread && String(picture).startsWith('data:image/png') ? nativeImage.createFromDataURL(picture) : null, unread ? `${unread} unread in VoidSync` : '')
  tray.setImage(nativeImage.createFromPath(win.art(unread ? 'tray-new.png' : 'tray.png')))
}

/* ---------- Discord ---------- */

function makeDiscord() {
  const s = session.fromPartition('persist:discord'), isDiscord = url => originOf(url) === DISCORD
  // Everything the PC plays except this program, so people in a call don't hear themselves.
  permissions(s, isDiscord, 'loopbackWithoutChrome', 'discord')
  discord = new WebContentsView({ webPreferences: { ...safe, session: s, spellcheck: true } })
  // Until the page has drawn something. It would be white.
  discord.setBackgroundColor('#1e1f22')
  // A link into a watchroom, from a card of “/watch”, leads to VoidSync right here. All others open in the browser.
  const c = discord.webContents, out = url => { const to = win.isHome(url) && /^room:[\w-]{4,20}$/.exec(new URL(url).searchParams.get('go') ?? ''); if (to) void go(to[0]); else if (/^https?:/.test(url)) void shell.openExternal(url) }
  c.setWindowOpenHandler(({ url }) => {
    // A call in a window of its own is a page Discord fills itself.
    if (url === '' || url === 'about:blank' || (isDiscord(url) && /^\/popout/.test(new URL(url).pathname))) return { action: 'allow', overrideBrowserWindowOptions: { icon: win.art('icon.png'), autoHideMenuBar: true, webPreferences: { ...safe, session: s } } }
    out(url); return { action: 'deny' }
  })
  c.on('will-navigate', e => { if (!isDiscord(e.url)) { e.preventDefault(); out(e.url) } })
  c.on('dom-ready', () => { if (isDiscord(c.getURL())) { void c.insertCSS(CSS + BAR_CSS + SIDE_CSS); hide(); makeRoom(true); calmDiscord(true); void c.insertCSS(MARK_CSS).then(k => { mark = k }) } })
  c.on('did-navigate', () => { next = settled = 0; seen = false; marked = false; since = Date.now(); top = null; mark = veil = ''; veiled = false; gone = true; strip = false; icon = null; outside = inside(c.getURL()) ? 0 : Date.now(); if (places) arrange(); tell() })
  c.on('did-navigate-in-page', (_e, url, main) => { if (!main) return; glance(); if (!inside(url)) { seen = false; if (!outside) { outside = Date.now(); gone = true } since = 0; top = null } else { outside = 0; if (!since) { since = Date.now(); gone = true; if (!veil) hide() } } })
  c.on('did-fail-load', (_e, code, _why, _url, main) => { if (main && code !== -3) setTimeout(() => { if (alive(discord)) void c.loadURL(`${DISCORD}/app`).catch(() => {}) }, 4000) })
  c.on('render-process-gone', (_e, d) => { if (d.reason !== 'clean-exit') setTimeout(() => { if (alive(discord)) c.reload() }, 800) })
  c.on('activate', front)
  // A click may open something over the list, and so may keys such as Ctrl+K and Escape. The button and its dock aren't left standing on it. What's typed is nobody's business here.
  c.on('before-mouse-event', (_e, m) => { if (m.type === 'mouseUp' || (m.type === 'mouseWheel' && m.x < list())) glance() })
  c.on('before-input-event', (_e, k) => { if (k.type === 'keyUp' && (k.key === 'Escape' || k.key === 'Control' || k.control || k.meta)) glance() })
  fills(c, 'discord')
  void c.loadURL(`${DISCORD}/app`).catch(() => {})
}
const inside = url => /^\/(app|channels)\b/.test(URL.parse(url)?.pathname ?? '')
/** Looks at the corner of Discord with the server list, whether there's room for the button. */
let looking = false, looks = 0
/** `gone`: Discord's page is a new one, so the button arrives once more. `outside`: since when it's on a page without a server list, such as the one for signing in. */
let gone = true, outside = 0, covered = 0
/** How long Discord may take to show its list before the button looks for another place. Only the keys open VoidSync until then, but nothing jumps. */
const PATIENCE = trial ? 12_000 : 25_000
let showing = 0
function hide() {
  veil = ''; clearTimeout(showing)
  void discord.webContents.insertCSS(VEIL_CSS).then(k => { veil = k }).catch(() => {})
  // Its marks may not show up in some theme. Then the button comes without its place being hidden before.
  showing = setTimeout(() => void unveil(), 9000)
}
async function unveil() { const k = veil; veil = ''; if (k && alive(discord)) await discord.webContents.removeInsertedCSS(k).catch(() => {}); next = 0 }
/** Part of Discord's page, and how its pixels lie in memory. */
async function look(x, y, width, height) {
  if (PHOENIX) return (await phoenix.look({ x, y, width, height }))[0]
  const { width: w0, height: h0 } = discord.getBounds(), r = { x, y, width: Math.min(width, w0 - x), height: Math.min(height, h0 - y) }
  const bits = (await discord.webContents.capturePage(r)).toBitmap(), s = bits.length ? shape(bits.length / 4, r.width, r.height, screen.getDisplayMatching(w.getBounds()).scaleFactor) : null
  return s && [bits, s.width, s.height, s.scale]
}
/**
 * Every look costs a picture of Discord, which it has to draw for that. So the place is found once, and then nobody looks again until something may have moved it:
 * a click, some keys, the wheel over the list, another page, another size, the window in front again. There's no timer that looks now and then, also if nothing was found.
 */
let next = 0, settled = 0, soon = 0, tries = 0
const SETTLED = 3, /** How long it's looked for while Discord starts. */ EAGER = 60_000
/** Looks until it's the same a few times, but `most` times at most. */
function seek(most = 8) { next = 0; tries = most; if (most > 1) settled = 0 }
const enough = () => settled >= SETTLED || (--tries <= 0 && Date.now() - (since || outside || 0) > EAGER)
/** Twice, as things may still be moving the first time. */
function glance() { clearTimeout(soon); soon = setTimeout(() => { seek(1); void lookForIcon(); soon = setTimeout(() => { seek(1); void lookForIcon() }, 700) }, 220) }
async function lookForIcon() {
  if (looking || moving || !w?.isVisible() || w.isMinimized() || !alive(discord)) return
  looking = true; trace('look')
  try {
    if (!top && inside(discord.webContents.getURL())) {
      const corner = await look(discord.getBounds().width - 60, 0, 60, 64), at = corner && findMark(...corner)
      if (at) { top = at; if (mark) await discord.webContents.removeInsertedCSS(mark); mark = '' }
      if (at || barOf().above !== (places.discord.y > 0)) arrange()
    }
    if (PHOENIX) return await lookForPill()
    const shot = await look(0, 0, 120, 180), place = veil && shot && !veiled ? findPlace(...shot) : null
    if (place) { trace('place', place.size); veiled = true; covered = Date.now(); icon = place; strip = false; arrange(); tell(); return }
    const found = shot && findIcon(...shot)
    if (veiled && !found) { if (Date.now() - covered < 3000) return; veiled = false }
    // Signing in, or Discord changed: the button stands beside it. Behind a window of Discord's it just waits.
    if (found) seen = true
    const beside = !found && !seen && (inside(discord.webContents.getURL()) ? !!since && Date.now() - since > PATIENCE : !!outside && Date.now() - outside > 1200)
    let column = side
    if (!inside(discord.webContents.getURL())) column = 0
    else if ((found || beside) && (!side || JSON.stringify(found) !== JSON.stringify(icon) || looks++ % 3 === 0)) {
      // What people made of the width themselves counts too. Without anything to go by, it stays as it was.
      const base = found ? Math.round(found.x * 2 + found.size) : LIST, head = await look(0, 0, base + 640, 220), end = head ? findEnd(...head) : 0
      if (end) { marked = true; column = end }
      else if (!marked) {
        const { height: tall } = discord.getBounds(), all = await look(0, Math.round(tall * .15), base + 500, Math.round(tall * .8))
        column = (all && findSide(...all, base + 150, base + 480)) || side || base + SIDE
      }
    }
    settled = found && top && column === side ? settled + 1 : 0
    next = enough() ? Infinity : 0
    // It arrives where it stays, once.
    const arrives = (gone || veiled) && (found || beside)
    if (arrives) { gone = veiled = false; come++; trace('arrives', beside ? 'beside' : 'inside') }
    if (!arrives && (moving || (beside === strip && column === side && JSON.stringify(found) === JSON.stringify(icon)))) return
    strip = beside; icon = found; side = column; arrange(); tell()
    // The block that was beside Discord last time comes back after everything else.
    if (arrives && !back) { back = true; const id = config().pane; if (id && !pane) setTimeout(() => { if (w && !pane) pin(id) }, 1200) }
  } catch { /* it's just loading */ } finally { looking = false }
}

/** The same in Phoenix: where its plugin made room, and where the column with friends or channels ends. Without that room there's only the plugin's own button. */
let misses = 0
async function lookForPill() {
  const { width, height } = w.getContentBounds(), [shot, all] = await phoenix.look({ x: 0, y: 0, width: 110, height: Math.min(900, height) }, { x: 0, y: Math.round(height * .15), width: Math.min(width, LIST + 500), height: Math.round(height * .7) }), found = shot && findPill(...shot)
  let column = side
  if (!w || moving) return
  misses = found ? 0 : misses + 1
  if (found && (!side || JSON.stringify(found) !== JSON.stringify(icon) || looks++ % 3 === 0)) {
    const base = Math.round(found.x * 2 + found.size)
    column = (all && findSide(...all, base + 120, base + 480)) || side || base + SIDE
  }
  // Something in Discord may look like the edge of the channels now and then. The button's place is what counts.
  settled = found && JSON.stringify(found) === JSON.stringify(icon) ? settled + 1 : 0
  // The longer it isn't there, the longer until the next picture: Discord stops for each.
  next = enough() ? Infinity : found ? 0 : Date.now() + Math.min(5000, 200 * (1 + misses ** 2))
  const arrives = gone && found
  if (arrives) { gone = false; come++; trace('arrives', 'inside') }
  if (!arrives && column === side && JSON.stringify(found) === JSON.stringify(icon)) return
  icon = found; side = column; arrange(); tell()
  if (arrives && !back) { back = true; const id = config().pane; if (id && !pane) setTimeout(() => { if (w && !pane) pin(id) }, 1200) }
}

/* ---------- The rift ---------- */

/** Tests look at how it went. */
const trace = (...a) => { if (trial || app.commandLine.hasSwitch('trace')) console.error('RIFT', Date.now() % 1e6, ...a); /* The installed program has nowhere to say it. */ if (app.isPackaged && app.commandLine.hasSwitch('trace')) appendFileSync(join(app.getPath('userData'), 'trace.txt'), `RIFT ${Date.now() % 1e6} ${a.join(' ')}\n`) }

let answer = null
const says = (what, ms) => new Promise(done => { const t = setTimeout(() => done('late'), ms); answer = (now, took) => { if (now === what || now === 'failed') { clearTimeout(t); if (took) times.push(took); done(now) } } })
export const times = []
const still = () => calm || systemPreferences.getAnimationSettings().prefersReducedMotion || !systemPreferences.getAnimationSettings().shouldRenderRichAnimation && !trial
/** Opens or closes VoidSync. Pressed again on the way, it turns around once it's there. */
async function toggle(to = big ? false : !(wish ?? open)) {
  if (!w) return
  // On its way over all screens it isn't turned around. Escape or a click ends it.
  if (playing) return moving
  if (big) { if (to) return front(); if (moving) return moving; moving = compact(); try { return await moving } finally { moving = null } }
  wish = to
  if (moving) return moving
  moving = (async () => { while (w && wish !== open) await turn(wish); wish = null })()
  try { await moving } finally { moving = null }
}
let waiting = false
const stage = () => ({ w, fake: FAKE, here, trace, pace: trial ? Number(given('pace')) || 1 : 1 })
/** Genesis: everything on all screens goes, and VoidSync takes their place. */
async function spread() {
  playing = true
  try {
    if (!alive(voidsync)) void makeVoidSync()
    const began = Date.now(), swap = async () => {
      await coming
      const all = screens(w, FAKE)
      if (shrunk) { shrunk = false; arrange() }
      w.contentView.removeChildView(voidsync); edge.setVisible(false)
      big = vast({ all, here, icon: win.art('icon.png'), leave: () => { if (!leaving) void toggle(false) } })
      await big.hold(voidsync); open = true; park(); stir(); tell()
    }
    // Its blocks get as long to load as the hole needs.
    const picture = async () => { await new Promise(r => setTimeout(r, Math.max(1200, (trial ? 0 : 9000) - (Date.now() - began)))); return [{ at: [0, 0, 1, 1], picture: (await voidsync.webContents.capturePage()).toJPEG(90) }] }
    if (still()) await swap(); else desk = await play({ ...stage(), swap, picture })
    if (big) { front(); void floatIn() }
  } finally { playing = false }
}
/** And back: VoidSync closes, and the screens with Discord are as they were. */
async function compact({ quick = still() } = {}) {
  playing = true
  try {
    const all = screens(w, FAKE), a = around(all.map(d => d.bounds)), parts = desk ?? []
    const swap = async () => {
      const b = big; if (!b || !w) return
      await b.free(voidsync); big = null; w.contentView.addChildView(voidsync, LOW)
      lay(false); w.showInactive(); b.gone()
    }
    const picture = async () => {
      await new Promise(r => setTimeout(r, 500))
      const c = w.getContentBounds(), views = [discord, line, ...panes.values(), voidsync, edge, button, bar].filter(v => alive(v) && v.getVisible())
      return [...parts, ...await Promise.all(views.map(async v => { const b = v.getBounds(), p = await v.webContents.capturePage(); return { at: within({ x: c.x + b.x, y: c.y + b.y, width: b.width, height: b.height }, a), picture: v === discord || v === voidsync ? p.toJPEG(90) : p.toPNG() } }))]
    }
    if (quick) await swap(); else { big.bare(); await play({ ...stage(), swap, picture, back: true }) }
    desk = null; if (w) { w.show(); w.focus(); discord.webContents.focus() }
  } finally { playing = false; if (w && !big && !open && alive(voidsync)) leaves() }
}
/** VoidSync beside Discord, or Discord alone. */
function lay(to) {
  open = to; opening = false; if (to) park(); else unpark(); stir(); if (shrunk !== (turned && to)) { shrunk = turned && to; arrange() } calmDiscord(); if (!alive(voidsync)) { if (!to) { dozed = false; if (alive(edge)) edge.setVisible(false) } return tell() }
  voidsync.setVisible(to); edge.setVisible(to); if (!to) carry(false); (to ? voidsync : discord).webContents.focus(); if (pane) arrange(); tell(); if (!to) void learn(); if (to) void floatIn(); else if (!playing) leaves()
}
/** Closed: what plays gets its own small window, the rest is unloaded soon. After Genesis only once that's over, so nothing pops up in the middle of it. */
function leaves() { letGo(); if (REST < Infinity) void floatOut() }
async function turn(to) {
  if (to && config().effect === 'genesis') return spread()
  const set = () => lay(to)
  if (to && !alive(voidsync)) { waiting = true; tell(); await makeVoidSync() } else if (to) await coming
  waiting = false
  // The block beside Discord makes room first, if it has to.
  if (to && pane) { opening = true; arrange(); if (!places.pane) await new Promise(r => setTimeout(r, 160)) }
  if (!w.isVisible() || w.isMinimized() || still()) return set()
  try {
    // Discord gets its width back while VoidSync still covers it.
    if (!to && shrunk) { shrunk = false; arrange(); await new Promise(r => setTimeout(r, 160)) }
    // Discord as it is right now, also where VoidSync covers it.
    const { voidsync: v, discord: d } = places, shot = await look(v.x - d.x, v.y - d.y, v.width, v.height)
    if (!shot) return set()
    const [picture, width, height] = shot
    // The crack comes out from behind Discord's column, as high as the button.
    const b = button.getBounds(), from = { x: v.x, y: b.y + (strip ? 34 : roomy() / 2) }
    rift.setVisible(true); trace(to ? 'opens' : 'closes', width, picture.length)
    const ready = says('ready', trial ? 9000 : 900)
    rift.webContents.send('rift', { effect: small(), box: v, from, picture, width, height, ms: to ? OPENING : CLOSING, backwards: !to })
    const how = await ready
    if (how !== 'ready') { console.error('Rift:', how); return set() }
    const done = says('done', (to ? OPENING : CLOSING) * 2 + (trial ? 200_000 : 1500))
    if (to) { voidsync.setVisible(true); open = true; tell() } else { edge.setVisible(false); open = false; tell() }
    trace('ended', await done)
    set()
    // The page behind needs a moment until it's gone.
    if (!to) await new Promise(r => setTimeout(r, 50))
  } catch (e) { console.error('Rift:', e.message); set() } finally { if (alive(rift)) { rift.setVisible(false); rift.webContents.send('rift-over') } }
}

/* ---------- Pictures from one to the other ---------- */

const get = (url, o) => fetchWith(session.defaultSession, dress)(url, o)
// On Linux, everyone at the computer shares one folder for passing things.
const sent = process.platform === 'linux' ? join(app.getPath('userData'), 'sent') : join(app.getPath('temp'), 'voidsync-rift')
let sending = false
function carry(on) {
  if (alive(drop) && !sending) { drop.webContents.send('drop', ''); drop.setVisible(on && (open || !!pane)) }
}
async function hand({ raw, x, y }) {
  if (sending) return
  sending = true
  try {
    drop.webContents.send('drop', 'Getting the picture…')
    const file = await toFile(String(raw).slice(0, 200_000), { home: config().home, get, dir: sent })
    if (!file) { drop.webContents.send('drop', 'This picture couldn’t be loaded.'); return await new Promise(r => setTimeout(r, 2500)) }
    if (PHOENIX) {
      // Phoenix can't be handed a file from here, so it's copied like one from the Explorer.
      const copied = await new Promise(r => execFile('powershell', ['-NoProfile', '-Command', 'Set-Clipboard -LiteralPath $env:RIFT_FILE'], { env: { ...process.env, RIFT_FILE: file }, windowsHide: true }, e => r(!e)))
      drop.webContents.send('drop', copied ? 'Copied. Press Ctrl+V in Discord to add it.' : 'This picture couldn’t be copied.')
      discord.webContents.focus()
      return await new Promise(r => setTimeout(r, 2500))
    }
    drop.setVisible(false)
    const at = landing(places, x, y)
    await dropOn(discord.webContents, file, at.x, at.y)
    discord.webContents.focus()
  } catch (e) { console.error('Drop:', e.message) } finally { sending = false; carry(false) }
}

/* ---------- What pages say to the program ---------- */

function messages() {
  const home = f => (e, ...a) => (e.senderFrame && e.senderFrame === e.sender.mainFrame && win.isOurs(e.sender.id) && win.isHome(e.senderFrame.url) ? f(e, ...a) : null)
  ipcMain.handle('companion', (e, m) => {
    const f = e.senderFrame
    if (!f || !win.isOurs(e.sender.id)) return { error: 'This page isn’t connected.' }
    return helper.ask(m, { frameId: f === e.sender.mainFrame ? 0 : f.frameTreeNodeId, origin: f.origin, tab: { id: e.sender.id, url: e.sender.getURL() } })
  })
  ipcMain.handle('sharing', home((e, what) => { wants.set(e.sender.id, what === 'picture' ? 'picture' : 'sound') }))
  ipcMain.handle('state', home(e => ({ rest: true, audible: e.sender.isCurrentlyAudible(), muted: e.sender.isAudioMuted(), idle: powerMonitor.getSystemIdleTime() })))
  // How a website in a block looked, just before it goes to sleep. The page asks more often, but each costs a picture.
  ipcMain.handle('picture', home(async (e, r) => {
    const c = e.sender, z = c.getZoomFactor(), at = Object.fromEntries(['x', 'y', 'width', 'height'].map(k => [k, Math.round(Number(r?.[k]) * z)]))
    if (powerMonitor.getSystemIdleTime() < 14 * 60 || Object.values(at).some(n => !(n >= 0)) || !at.width || !at.height) return ''
    const p = await c.capturePage(at), { width } = p.getSize()
    return p.isEmpty() ? '' : `data:image/jpeg;base64,${(width > 900 ? p.resize({ width: 900, quality: 'good' }) : p).toJPEG(72).toString('base64')}`
  }))
  ipcMain.handle('quiet', home(() => streaming > 0))
  ipcMain.handle('from-discord', home((_e, urls) => fromDiscord([urls].flat().map(String), (u, o) => session.defaultSession.fetch(u, o))))
  ipcMain.on('front', home(() => void show()))
  ipcMain.on('update', home(() => void updates?.check()))
  ipcMain.on('badge', home((_e, n, picture) => badge(n, picture)))
  ipcMain.on('toast', home((_e, t) => { if (!(big ? big.window.isFocused() : inFront()) || !open) toast(t) }))
  ipcMain.on('know', home((_e, k) => {
    const keys = (Array.isArray(k?.notes) ? k.notes : []).filter(x => typeof x === 'string' && x.length < 60).slice(0, 5), notes = { keys, hue: /^[\d.]{1,8}$/.test(k?.hue) ? k.hue : '', calm: k?.calm === true }, old = config().notes
    if (JSON.stringify(old) === JSON.stringify(notes)) return
    change({ notes })
    if (JSON.stringify(old.keys) !== JSON.stringify(keys)) shortcuts(true)
  }))
  ipcMain.on('calm', home((_e, on) => { calm = on === true; stir() }))
  ipcMain.on('carry', home((_e, on) => carry(on === true)))

  const from = (v, f) => (e, ...a) => { if (alive(v()) && e.sender === v().webContents) f(...a) }
  ipcMain.on('toggle', from(() => button, side => void press(side === true)))
  // The mouse is on its way to the button: the page can begin to load.
  ipcMain.on('near', from(() => button, () => { if (w && config().home && !alive(voidsync) && !floats.all.size) { void makeVoidSync(); letGo(Math.max(REST, 20_000)) } }))
  ipcMain.on('choose', from(() => button, choose))
  // The button covers the marks in its place, so the icon can take it.
  ipcMain.on('veiled', from(() => button, () => { if (veiled && veil) { covered = Date.now(); void unveil().then(() => setTimeout(() => void lookForIcon(), 60)) } }))
  const mine = f => id => { if (blocks.some(b => b.id === id)) f(id) }
  ipcMain.on('dock', from(() => button, mine(pin))); ipcMain.on('dock-menu', from(() => button, mine(dockMenu))); ipcMain.on('dock-choose', from(() => button, () => void dockChoose()))
  ipcMain.on('dock-set', from(() => choice, ids => { change({ dock: [ids].flat().filter(id => blocks.some(b => b.id === id)).slice(0, MOST) }); arrange(); tell() }))
  ipcMain.on('pane', from(() => line, done => {
    const { x, width } = w.getContentBounds()
    paneShare = done === 'reset' ? PANE : Math.min(.7, Math.max(.1, (x + width - screen.getCursorScreenPoint().x) / width))
    if (done) change({ paneShare })
    arrange()
  }))
  // Something a single block has no place for, such as a chat, opens in VoidSync.
  ipcMain.on('pane-go', home((e, to) => { if ([...panes.values()].some(v => alive(v) && v.webContents === e.sender)) { if (alive(voidsync)) void show(); else void go(String(to).slice(0, 2000)) } }))
  ipcMain.on('chosen', from(() => choice, kind => { if (kind) take(kind); else { unchoose(); (open && alive(voidsync) ? voidsync : discord).webContents.focus() } }))
  ipcMain.on('rift', from(() => rift, (what, took) => { trace(what); if (what === 'warm') rested(); else answer?.(what, took) }))
  ipcMain.on('bar', from(() => bar, what => { if (what === 'min') w.minimize(); else if (what === 'max') { if (w.isMaximized()) w.unmaximize(); else w.maximize() } else if (what === 'close') w.close() }))
  ipcMain.on('drop', from(() => drop, what => void hand(what)))
  ipcMain.on('live', from(() => live, (of, v, off, done) => asks.discord?.level(of, v, off, done)))
  ipcMain.on('edge', from(() => edge, done => {
    const { x, y, width, height } = w.getContentBounds(), at = screen.getCursorScreenPoint()
    if (turned) share = done === 'reset' ? SHARE : Math.min(.75, Math.max(.2, (x + width - at.x) / width))
    else split = done === 'reset' ? SPLIT : Math.min(.92, Math.max(.2, (at.y - y) / height))
    if (done) change({ split, share })
    arrange()
  }))

  // The question for the address, and which screen to share.
  const page = f => (e, ...a) => { if (!e.senderFrame || !win.isOwn(e.senderFrame.url)) throw new Error('No.'); return f(...a) }
  ipcMain.handle('own:get', page(() => ({ home: config().home })))
  ipcMain.handle('own:home', page(async text => {
    const found = await findServer(text, (u, o) => session.defaultSession.fetch(u, o))
    if (found.error) return found
    const before = config().home
    if (before !== found.home) change({ home: found.home })
    // What VoidSync's page may do is tied to its address when it's made.
    if (before && before !== found.home) { app.relaunch(); app.quit(); return found }
    setTimeout(() => { openWindow(); win.closeSetup() }, 400)
    return found
  }))
  ipcMain.handle('own:note', page(async text => {
    try {
      const r = await session.defaultSession.fetch(`${config().home}/api/captures`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: String(text) }), signal: AbortSignal.timeout(10_000) })
      return r.ok ? '' : r.status === 401 ? 'Open VoidSync and sign in first.' : r.status === 404 ? 'Your VoidSync server needs a newer version for this.' : (await r.json().catch(() => ({}))).error || 'That didn’t work. Try again.'
    } catch { return 'VoidSync can’t be reached right now. Your text stays here.' }
  }))
  ipcMain.on('own:done', page(() => win.closeNote()))
  ipcMain.handle('own:sources', e => win.picker(e.sender.id)?.list() ?? null)
  ipcMain.on('own:pick', (e, what) => win.picker(e.sender.id)?.pick(what))
}
const toasts = new Set()
function toast(t) {
  const n = new Notification({ title: String(t?.title).slice(0, 200), body: String(t?.body ?? '').slice(0, 300), icon: String(t?.icon).startsWith('data:image/') ? nativeImage.createFromDataURL(t.icon) : win.art('icon.png'), silent: true })
  toasts.add(n); n.on('click', () => { toasts.delete(n); void go(String(t?.to)) }); n.on('close', () => toasts.delete(n)); n.show()
}

process.on('unhandledRejection', e => console.error(e))
process.on('uncaughtException', e => { console.error(e); if (!app.isReady()) { dialog.showErrorBox('VoidSync Rift', String(e?.stack ?? e)); app.exit(1) } })
