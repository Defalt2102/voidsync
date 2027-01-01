/** All windows: VoidSync itself, the small one that stays on top, small ones for other sites, and the program's own pages. */
import { app, BrowserWindow, Menu, clipboard, dialog, nativeTheme, screen, session, shell } from 'electron'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { change, config } from './config.js'

const here = join(dirname(fileURLToPath(import.meta.url)), '..')
export const art = name => join(here, 'art', name)
const page = name => join(here, 'pages', name)
const PAGES = pathToFileURL(join(here, 'pages')).href + '/'
/** The program's own pages may change its settings, and nothing else may. */
export const isOwn = url => url.startsWith(PAGES)
const originOf = url => { try { return new URL(url).origin } catch { return '' } }
export const isHome = url => !!config().home && originOf(url) === config().home

/** Set by main.js, for every new main window. */
export const on = { opened: () => {}, /** It ended without being asked, as a page can do that to itself. */ gone: () => {}, /** A link from VoidSync to another site. */ link: (url, features) => outside(popup(url, features)) }
const widgets = new Map()
let main = null, mini = null, settings = null, leaving = false, dark = '#0c0716'
export const quitting = () => { leaving = true }
export const mainWindow = () => main
/** The windows with the whole page. */
export const pages = () => [main, mini].filter(w => w && !w.isDestroyed())
/** Also those with one block. */
export const homes = () => [...pages(), ...[...widgets.values()].filter(w => !w.isDestroyed())]
export const isOurs = id => homes().some(w => w.webContents.id === id)

const base = () => ({
  icon: art('icon.png'), backgroundColor: dark, show: false, autoHideMenuBar: false,
  webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true, autoplayPolicy: 'no-user-gesture-required', /* Keeps the page's code ready to run from its first start on, as the page goes and comes back a lot. */ v8CacheOptions: 'bypassHeatCheck' },
})
/** Tells the page which program this is, see page.js. Rift sets `on.program`. */
export const named = () => `--voidsync-program=${on.program ?? 'desktop'}/${app.getVersion()}`
const withPage = small => ({ ...base().webPreferences, preload: join(here, 'built', 'preload.cjs'), nodeIntegrationInSubFrames: true, additionalArguments: [`--voidsync-home=${config().home}`, `--voidsync-mini=${small ? 'yes' : 'no'}`, named()] })

/** Where a window was, if that place is still on a screen. */
export function place(name, w, h) {
  const b = config().windows[name]
  const on = b && screen.getAllDisplays().some(({ workArea: a }) => b.x + b.width > a.x + 80 && b.x < a.x + a.width - 80 && b.y >= a.y - 10 && b.y < a.y + a.height - 60)
  return on ? { x: b.x, y: b.y, width: b.width, height: b.height } : { width: w, height: h }
}
export function remember(name, win) {
  let t
  const keep = () => { clearTimeout(t); t = setTimeout(() => { if (!win.isDestroyed()) change({ windows: { ...config().windows, [name]: { ...win.getNormalBounds(), max: win.isMaximized() } } }) }, 400) }
  for (const e of ['resize', 'move', 'maximize', 'unmaximize']) win.on(e, keep)
}

/* ---------- VoidSync ---------- */

const RETRY = 3000
/** Shows VoidSync, or says that it can't be reached and tries again until it can. */
function load(win, path = '/') {
  const { home } = config()
  clearTimeout(win.again)
  win.path = path
  win.loadURL(home + path).catch(() => { /* did-fail-load */ })
}
function watch(win) {
  const c = win.webContents
  c.on('did-fail-load', (_e, code, why, url, isMain) => {
    // -3: it was only interrupted by the next one.
    if (!isMain || code === -3 || !isHome(url)) return
    void win.loadFile(page('away.html'), { query: { home: config().home, why } })
  })
  c.on('did-finish-load', () => {
    if (!isOwn(c.getURL()) || !c.getURL().includes('away.html')) return
    const look = async () => {
      if (win.isDestroyed() || !c.getURL().includes('away.html')) return
      const back = await session.defaultSession.fetch(config().home, { method: 'HEAD', cache: 'no-store', signal: AbortSignal.timeout(8000) }).then(r => r.status < 500, () => false)
      if (back) load(win, win.path); else win.again = setTimeout(look, RETRY)
    }
    clearTimeout(win.again)
    win.again = setTimeout(look, RETRY)
  })
  c.on('render-process-gone', (_e, d) => { if (d.reason !== 'clean-exit') setTimeout(() => { if (!win.isDestroyed()) load(win, win.path) }, 800) })
  // Links to Discord and Spotify leave this window to link an account, and come back by themselves.
  const guard = (e, url) => {
    if (isHome(url) || isOwn(url)) return
    // A button on the page that says VoidSync can't be reached.
    if (url === 'voidsync:setup') { e.preventDefault(); if (isOwn(c.getURL())) openSetup(); return }
    if (/^(ms-settings|mailto):/.test(url)) { e.preventDefault(); return void shell.openExternal(url) }
    const from = c.getURL(), to = originOf(url)
    if (/^https:\/\/(discord\.com|accounts\.spotify\.com)$/.test(to) || (!isHome(from) && !isOwn(from) && to.startsWith('https:'))) return
    e.preventDefault()
    if (/^https?:/.test(url)) on.link(url)
  }
  c.on('will-navigate', e => guard(e, e.url))
  // The page says which colour its bars should have, and so whether it's dark.
  c.on('did-change-theme-color', (_e, colour) => {
    const m = colour?.match(/^#(..)(..)(..)/)
    if (!m || !isHome(c.getURL())) return
    if (win.framed) return
    dark = colour.slice(0, 7)
    nativeTheme.themeSource = m.slice(1).reduce((n, x) => n + parseInt(x, 16), 0) / 3 < 128 ? 'dark' : 'light'
    win.setBackgroundColor(dark)
  })
}

export function openMain({ hidden = false, path = '/' } = {}) {
  if (main && !main.isDestroyed()) { if (!hidden) front(); return main }
  main = new BrowserWindow({ ...base(), ...place('main', 1440, 900), minWidth: 380, minHeight: 480, title: 'VoidSync', paintWhenInitiallyHidden: !hidden, webPreferences: withPage(false) })
  main.setMenuBarVisibility(false)
  remember('main', main)
  watch(main)
  if (!hidden) { if (config().windows.main?.max ?? true) main.maximize(); main.show() }
  main.on('close', e => {
    if (leaving || !config().tray) return
    e.preventDefault()
    main.hide()
    main.emit('tucked', true)
  })
  main.on('closed', () => { main = null; if (!config().tray) app.quit(); else if (!leaving) on.gone() })
  on.opened(main, hidden)
  load(main, path)
  return main
}
/** For a program that shows VoidSync in a part of its own window, see ../../rift: `w` is that window with VoidSync's `webContents`. */
export function adopt(w, path) { main = w; watch(w); load(w, path) }
/** The same for one block in a part of that window. */
export function adoptBlock(id, w) { widgets.set(id, w); w.webContents.once('destroyed', () => { if (widgets.get(id) === w) widgets.delete(id) }); w.framed = true; watch(w); load(w, `/?widget=${encodeURIComponent(id)}&beside`) }
/** Windows filled by the page, such as the chat of a watchroom. They go when it does. */
const filled = new Set()
export const busy = () => [...filled].some(w => !w.isDestroyed()) || pages().some(w => w.isVisible())
/** Closed to the tray: the page goes, and `front` makes a new one. */
export function unload() {
  const old = pages()
  main = mini = null
  for (const w of old) { w.removeAllListeners('close'); w.removeAllListeners('closed'); w.destroy() }
}
/** Brings VoidSync to the front, wherever it is. */
export function front() {
  if (!main || main.isDestroyed()) return openMain()
  if (main.isMinimized()) main.restore()
  // Started next to the clock, it has never been shown.
  if (!main.isVisible()) { if (config().windows.main?.max && !main.isMaximized()) main.maximize(); main.show() }
  main.focus()
  return main
}
export const toggleMain = () => { if (main?.isVisible() && main.isFocused()) { main.hide(); main.emit('tucked', false) } else front() }
export function goTo(to) {
  if (!main || main.isDestroyed()) return openMain({ path: `/?go=${encodeURIComponent(to)}` })
  front().webContents.send('go', to)
}

/** The layout for phones, in a small window above everything else. */
export function toggleMini() {
  if (!config().home) return front()
  if (mini && !mini.isDestroyed()) { if (mini.isVisible() && mini.isFocused()) mini.hide(); else { mini.show(); mini.focus() } return }
  const { workArea: a } = screen.getPrimaryDisplay()
  mini = new BrowserWindow({ ...base(), x: a.x + a.width - 420, y: a.y + a.height - 700, ...place('mini', 400, 680), minWidth: 300, minHeight: 360, maxWidth: 700, title: 'VoidSync mini', maximizable: false, fullscreenable: false, webPreferences: withPage(true) })
  mini.setMenuBarVisibility(false)
  mini.setAlwaysOnTop(true, 'floating')
  remember('mini', mini)
  watch(mini)
  mini.once('ready-to-show', () => mini?.show())
  mini.on('closed', () => { mini = null })
  load(mini, '/?go=chats')
}
/** After the address changed. */
export function reload() {
  if (mini && !mini.isDestroyed()) mini.close()
  for (const w of [...widgets.values()]) w.close()
  // The address is given to the window when it's made, so there has to be a new one.
  const old = main
  main = null
  old?.removeAllListeners('close'); old?.removeAllListeners('closed')
  openMain()
  old?.destroy()
}

/* ---------- One block in a window of its own ---------- */

const blockIn = url => { try { return isHome(url) ? new URL(url).searchParams.get('widget') : null } catch { return null } }
/** `features` are those of window.open: its size on the board, and where it was dropped. */
export function openWidget(id, features = '') {
  const there = widgets.get(id)
  if (there && !there.isDestroyed()) return void there.focus()
  const n = (name, or) => { const m = features.match(new RegExp(`\\b${name}=(-?\\d+)`)); return m ? Number(m[1]) : or }, size = { width: Math.max(180, n('width', 400)), height: Math.max(120, n('height', 400)) }
  const name = `widget:${id}`, at = n('left', null) === null ? {} : { x: n('left'), y: n('top', 0) }
  const w = new BrowserWindow({ ...base(), ...(at.x === undefined ? place(name, size.width, size.height) : { ...size, ...at }), minWidth: 180, minHeight: 120, title: 'VoidSync', frame: false, maximizable: false, fullscreenable: false, skipTaskbar: true, webPreferences: { ...withPage(true), ...on.frame?.page }, ...on.frame?.options })
  widgets.set(id, w)
  if (on.frame) { w.framed = true; w.webContents.on('dom-ready', () => { if (isHome(w.webContents.getURL())) void w.webContents.insertCSS(on.frame.css) }) }
  w.setMenuBarVisibility(false)
  w.setAlwaysOnTop(true, 'floating')
  remember(name, w)
  watch(w)
  if (!config().widgets.includes(id)) change({ widgets: [...config().widgets, id] })
  w.once('ready-to-show', () => { if (!w.isDestroyed()) w.show() })
  w.on('closed', () => {
    widgets.delete(id)
    // Those that are open when the program ends come back with it.
    if (!leaving) { const { [name]: _, ...rest } = config().windows; change({ widgets: config().widgets.filter(x => x !== id), windows: rest }) }
  })
  load(w, `/?widget=${encodeURIComponent(id)}`)
  return w
}
export const openWidgets = () => { for (const id of config().widgets) openWidget(id) }

/* ---------- The program's own pages ---------- */

const ownPage = { ...base().webPreferences, preload: join(here, 'src', 'own.cjs') }
export function openSettings() {
  if (settings && !settings.isDestroyed()) { settings.show(); return settings.focus() }
  settings = new BrowserWindow({ ...base(), width: 560, height: Math.min(920, screen.getPrimaryDisplay().workAreaSize.height), title: 'VoidSync settings', resizable: true, minimizable: false, maximizable: false, webPreferences: ownPage })
  settings.setMenuBarVisibility(false)
  settings.once('ready-to-show', () => settings?.show())
  settings.on('closed', () => { settings = null })
  settings.webContents.on('will-navigate', e => e.preventDefault())
  void settings.loadFile(page('settings.html'))
}
/** Shown at the start while a new version is loaded. `skip` is called when someone would rather open VoidSync now, or closes it. */
export function openUpdate(skip) {
  const w = new BrowserWindow({ ...base(), width: 420, height: 400, title: 'VoidSync', resizable: false, maximizable: false, webPreferences: { ...base().webPreferences } })
  let done = false
  const over = () => { if (!done) { done = true; skip() } }
  w.setMenuBarVisibility(false)
  w.once('ready-to-show', () => { if (!w.isDestroyed()) w.show() })
  w.webContents.on('will-navigate', e => { e.preventDefault(); if (e.url === 'voidsync:now') { over(); w.destroy() } })
  w.on('close', () => { if (!leaving) over() })
  void w.loadFile(page('update.html'))
  return w
}
let note = null
/** The dark screen for a note, over everything on the screen with the pointer. */
export function openNote({ hue, calm }) {
  if (note && !note.isDestroyed()) return note.focus()
  const { bounds } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  note = new BrowserWindow({ ...bounds, icon: art('icon.png'), title: 'Write a note', show: false, frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: false, resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, webPreferences: { ...ownPage, ...on.note } })
  const w = note
  w.setAlwaysOnTop(true, 'screen-saver')
  w.setBounds(bounds)
  w.once('ready-to-show', () => { if (!w.isDestroyed()) { w.show(); w.focus() } })
  w.on('closed', () => { if (note === w) note = null })
  w.webContents.on('will-navigate', e => e.preventDefault())
  void w.loadFile(page('capture.html'), { query: { hue: String(hue ?? ''), calm: calm ? 'yes' : 'no' } })
}
/** Hidden first, so Windows gives the keyboard back to the program that had it. */
export function closeNote() { if (note && !note.isDestroyed()) { note.hide(); note.destroy() } }

let shelf = null
export const shelfWindow = () => (shelf && !shelf.isDestroyed() ? shelf : null)
export function toggleShelf() {
  if (shelfWindow()) return shelf.isFocused() ? shelf.close() : shelf.focus()
  const { workArea: a } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  shelf = new BrowserWindow({ ...base(), x: a.x + a.width - 320, y: a.y + Math.max(0, Math.round((a.height - 620) / 2)), ...place('shelf', 304, Math.min(620, a.height)), minWidth: 240, minHeight: 260, maxWidth: 560, title: 'Clipboard shelf', frame: false, maximizable: false, fullscreenable: false, skipTaskbar: true, webPreferences: ownPage })
  const w = shelf
  w.setAlwaysOnTop(true, 'floating')
  remember('shelf', w)
  w.once('ready-to-show', () => { if (!w.isDestroyed()) w.show() })
  w.on('closed', () => { if (shelf === w) shelf = null })
  w.webContents.on('will-navigate', e => e.preventDefault())
  void w.loadFile(page('shelf.html'))
}
let setup = null
/** Asks for the address of the server. Until there's one, this is all there is. */
export function openSetup() {
  if (setup && !setup.isDestroyed()) return setup.focus()
  setup = new BrowserWindow({ ...base(), width: 560, height: 620, title: 'VoidSync', resizable: false, maximizable: false, webPreferences: ownPage })
  setup.setMenuBarVisibility(false)
  setup.once('ready-to-show', () => setup?.show())
  setup.on('closed', () => { setup = null; if (!config().home) app.quit() })
  setup.webContents.on('will-navigate', e => e.preventDefault())
  void setup.loadFile(page('setup.html'))
}
export const closeSetup = () => { if (setup && !setup.isDestroyed()) setup.close() }

/* ---------- Other sites ---------- */

const small = features => {
  const n = (name, or) => Number(features.match(new RegExp(`\\b${name}=(\\d+)`))?.[1]) || or, a = screen.getPrimaryDisplay().workAreaSize
  return { width: Math.min(Math.max(n('width', 1100), 320), a.width), height: Math.min(Math.max(n('height', 860), 320), a.height) }
}
/** A window of its own for another site, without anything of VoidSync in it. Its title always says which site it is. */
export function popup(url, features = '') {
  const w = new BrowserWindow({ ...base(), backgroundColor: '#ffffff', ...small(features), title: new URL(url).host })
  w.show()
  w.loadURL(url).catch(() => {})
  return w
}
const open = new Map()
/** The windows of other sites that are open, for sharing the sound of one. */
export const others = () => [...open.values()].filter(w => !w.isDestroyed())
function outside(w) {
  w.setMenuBarVisibility(false)
  w.setIcon(art('icon.png'))
  open.set(w.id, w)
  w.on('closed', () => open.delete(w.id))
  const name = () => { const u = w.webContents.getURL(); if (/^https?:/.test(u)) w.setTitle(`${new URL(u).host}  ·  ${w.webContents.getTitle()}`) }
  w.on('page-title-updated', e => { e.preventDefault(); name() })
  w.webContents.on('did-navigate', name)
}

/* ---------- What holds for every window ---------- */

const separator = { type: 'separator' }
const tidy = items => items.filter((x, i, all) => x.type !== 'separator' || (i > 0 && i < all.length - 1 && all[i - 1].type !== 'separator'))
function contextMenu(c, p, more) {
  const { editFlags: can } = p, items = []
  if (p.misspelledWord) items.push(...p.dictionarySuggestions.map(s => ({ label: s, click: () => c.replaceMisspelling(s) })), { label: 'Add to the dictionary', click: () => c.session.addWordToSpellCheckerDictionary(p.misspelledWord) }, separator)
  if (p.isEditable) items.push({ role: 'undo', enabled: can.canUndo }, { role: 'redo', enabled: can.canRedo }, separator, { role: 'cut', enabled: can.canCut }, { role: 'copy', enabled: can.canCopy }, { role: 'paste', enabled: can.canPaste }, { role: 'selectAll' })
  else if (p.selectionText.trim()) items.push({ role: 'copy' })
  if (p.mediaType === 'image' && p.hasImageContents) items.push(separator, { label: 'Copy picture', click: () => c.copyImageAt(p.x, p.y) }, { label: 'Save picture as…', click: () => c.downloadURL(p.srcURL) })
  if (/^https?:/.test(p.linkURL)) items.push(separator, { label: 'Copy link address', click: () => clipboard.writeText(p.linkURL) }, { label: 'Open link in my browser', click: () => shell.openExternal(p.linkURL) })
  items.push(separator, ...more)
  if (!isHome(c.getURL()) && !isOwn(c.getURL()) && /^https?:/.test(c.getURL())) {
    items.push(separator, { label: 'Back', enabled: c.navigationHistory.canGoBack(), click: () => c.navigationHistory.goBack() }, { label: 'Load again', click: () => c.reload() }, { label: 'Open this page in my browser', click: () => shell.openExternal(c.getURL()) })
  }
  const shown = tidy(items)
  if (shown.length) Menu.buildFromTemplate(shown).popup({ window: BrowserWindow.fromWebContents(c) ?? undefined, frame: p.frame ?? undefined })
}
/** `send` gives the lines of "Send to VoidSync". */
export function rules(send) {
  app.on('web-contents-created', (_e, c) => {
    c.on('will-attach-webview', e => e.preventDefault())
    c.on('context-menu', (_e, p) => contextMenu(c, p, isHome(c.getURL()) || isOwn(c.getURL()) ? [] : send(p, c)))
    c.setWindowOpenHandler(({ url, features }) => {
      if (isOwn(c.getURL())) return { action: 'deny' }
      const plain = { ...base(), backgroundColor: '#ffffff', ...small(features), show: true, webPreferences: { ...base().webPreferences, preload: '', nodeIntegrationInSubFrames: false, additionalArguments: [] } }
      // The chat of a watchroom in a window of its own. The page fills it.
      if (url === '' || url === 'about:blank') return { action: 'allow', overrideBrowserWindowOptions: { ...plain, backgroundColor: dark, alwaysOnTop: isOurs(c.id) } }
      if (!/^https?:/.test(url)) { if (/^(mailto|ms-settings):/.test(url)) void shell.openExternal(url); return { action: 'deny' } }
      if (isOurs(c.id)) { const one = blockIn(url); if (one) openWidget(one, features); else if (isHome(url)) front(); else on.link(url, features); return { action: 'deny' } }
      // Sites that open a window to sign in need to hear back from it.
      return { action: 'allow', overrideBrowserWindowOptions: plain }
    })
    c.on('did-create-window', (w, { url }) => { if (/^https?:/.test(url)) outside(w); else { filled.add(w); w.on('closed', () => filled.delete(w)); w.setMenuBarVisibility(false); w.webContents.setWindowOpenHandler(d => { if (/^https?:/.test(d.url)) outside(popup(d.url, d.features)); return { action: 'deny' } }) } })
  })
}
/** Which window or screen to stream, chosen from pictures. Resolves to `{ id, name, sound }`, or null. */
let picking = null
export function pickScreen(parent, sources, sound) {
  picking?.w.close()
  return new Promise(done => {
    const w = new BrowserWindow({ ...base(), width: 760, height: 580, minWidth: 420, minHeight: 380, title: 'Share your screen', parent: parent ?? undefined, modal: !!parent, minimizable: false, maximizable: false, webPreferences: ownPage })
    let known = []
    const own = w.getMediaSourceId(), it = picking = {
      w,
      list: async () => { known = (await sources()).filter(s => s.id !== own); return { list: known, sound } },
      pick: what => { const s = known.find(s => s.id === what?.id); if (!s) return; done({ id: s.id, name: s.name, sound: sound && !!what.sound }); w.close() },
    }
    w.setMenuBarVisibility(false)
    w.once('ready-to-show', () => { if (!w.isDestroyed()) w.show() })
    w.on('closed', () => { if (picking === it) picking = null; done(null); if (parent && !parent.isDestroyed()) parent.focus() })
    w.webContents.on('will-navigate', e => e.preventDefault())
    void w.loadFile(page('pick.html'))
  })
}
export const picker = id => (picking?.w.webContents.id === id ? picking : null)
/** Which sound to share, as Windows has no list like a browser's. Resolves to a window, `all`, or null. */
export async function chooseSound(parent) {
  const windows = others().slice(0, 8), names = windows.map(w => w.getTitle().slice(0, 60))
  const whole = process.platform === 'win32' ? ['Everything you hear on this PC'] : []
  if (!windows.length && !whole.length) return null
  const { response: n } = await dialog.showMessageBox(parent, { type: 'question', title: 'VoidSync', message: 'Which sound do you want to share?', detail: 'Everything includes this radio and messages, so turn the radio down here. To share only one site, open it in a small window of VoidSync first.', buttons: [...whole, ...names, 'Cancel'], cancelId: whole.length + names.length, defaultId: 0, noLink: false })
  return n < whole.length ? 'all' : windows[n - whole.length] ?? null
}
