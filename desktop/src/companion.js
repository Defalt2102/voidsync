/**
 * Runs the companion inside the program. `extension/background.js` is used as it is, so there's one place that decides
 * what may be read. This gives it the few things of a browser it asks for.
 */
import { Notification, nativeImage } from 'electron'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { change, config } from './config.js'

const PICTURE = /^image\/(jpeg|png|gif|webp|avif)$/
const bell = () => { const all = new Set(); return { addListener: f => all.add(f), ring: (...a) => all.forEach(f => f(...a)) } }

/**
 * `pages` are the windows that show VoidSync (`list`, `send`, `front`, `go`), `find` gives any window by its number. `page` runs a function
 * where pictures can be drawn. `chats` hears of the latest ones.
 */
export function companion({ dir, session, fetch, pages, find, page, chats }) {
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')), icon = nativeImage.createFromPath(join(dir, 'icon.png'))
  const events = { cookie: bell(), alarm: bell(), clicked: bell(), closed: bell(), button: bell(), menu: bell(), message: bell(), startup: bell() }
  const home = () => config().home

  /* Kept while the program runs. Only reminders are needed after a restart. */
  const memory = { jars: {} }
  const storage = {
    get: async want => {
      const all = { ...memory, sites: home() ? [home()] : [], reminders: config().reminders, couriers: config().couriers }
      return typeof want === 'string' ? { [want]: all[want] } : Object.fromEntries(Object.entries(want).map(([k, v]) => [k, all[k] ?? v]))
    },
    set: async what => { const { reminders, couriers, sites: _, ...rest } = what; if (reminders) change({ reminders }); if (couriers) { change({ couriers }); told() } Object.assign(memory, rest) },
    remove: async key => { delete memory[key] },
  }

  /** The latest chats of the server this is for. */
  const latest = () => config().couriers[home()]?.chats ?? [], told = () => chats?.(latest())

  /* There's one jar here: X in a block and X in a window share it (see sites.js). So the copies are the cookies themselves, and are never removed. */
  const cookies = {
    get: async ({ url, name }) => (await session.cookies.get({ url, name }))[0] ?? null,
    getAll: async ({ domain }) => session.cookies.get({ domain }),
    set: async ({ partitionKey: _, ...c }) => { await session.cookies.set({ ...c, sameSite: 'no_restriction', secure: true }) },
    remove: async () => null,
    getPartitionKey: async () => ({ partitionKey: { topLevelSite: home() } }),
    onChanged: events.cookie,
  }
  session.cookies.on('changed', (_e, cookie, cause, removed) => events.cookie.ring({ cookie, cause, removed }))

  const timers = new Map()
  const alarms = {
    getAll: async () => [...timers.keys()].map(name => ({ name })),
    clear: async name => { clearTimeout(timers.get(name)); timers.delete(name) },
    create: async (name, { when }) => {
      clearTimeout(timers.get(name))
      // Timers can't wait longer than 24 days.
      const wait = () => { const left = when - Date.now(); timers.set(name, setTimeout(() => { if (left > 2e9) return wait(); timers.delete(name); events.alarm.ring({ name }) }, Math.max(0, Math.min(left, 2e9)))) }
      wait()
    },
    onAlarm: events.alarm,
  }

  const shown = new Map()
  const notifications = {
    create: async (name, { title, message, buttons = [] }) => {
      const n = new Notification({ title, body: message, icon, actions: buttons.map(b => ({ type: 'button', text: b.title })) })
      n.on('action', (e, i) => events.button.ring(name, e.actionIndex ?? i))
      shown.set(name, n)
      n.on('click', () => { shown.delete(name); events.clicked.ring(name) })
      n.on('close', () => { if (shown.delete(name)) events.closed.ring(name) })
      n.show()
    },
    clear: async name => { shown.get(name)?.close(); shown.delete(name) },
    onClicked: events.clicked, onClosed: events.closed, onButtonClicked: events.button,
  }

  let items = []
  const contextMenus = { removeAll: async () => { items = [] }, create: i => { items.push(i) }, onClicked: events.menu }

  const tab = p => ({ id: p.id, windowId: p.id, url: p.url, lastAccessed: p.main ? 2 : 1 })
  const chrome = {
    runtime: { id: 'voidsync', getManifest: () => manifest, getURL: p => p, onMessage: events.message, onInstalled: bell(), onStartup: events.startup },
    storage: { local: storage }, cookies, alarms, notifications, contextMenus,
    webRequest: { onHeadersReceived: bell() },
    declarativeNetRequest: { updateDynamicRules: async () => {} },
    permissions: { request: async () => true },
    action: { onClicked: bell(), setBadgeText: async () => {}, setBadgeBackgroundColor: async () => {} },
    tabs: {
      get: async id => tab(pages.list().find(p => p.id === id)), query: async () => pages.list().map(tab),
      create: async ({ url }) => { const to = new URL(url).searchParams.get('go'); if (to) pages.go(to); else pages.front() }, update: async () => pages.front(), reload: async () => {},
      sendMessage: async (id, m) => pages.send(id, m),
    },
    /** Says that this isn't a browser: signed in by itself, and without a place to draw. */
    program: { page },
    windows: { update: async () => pages.front() },
    scripting: {
      registerContentScripts: async () => {}, unregisterContentScripts: async () => {},
      /** Only used to read a picture that nobody but its own page may load. */
      executeScript: async ({ target, func, args }) => {
        const frame = find(target.tabId)?.mainFrame.framesInSubtree.find(f => f.frameTreeNodeId === target.frameIds?.[0]) ?? find(target.tabId)?.mainFrame
        const r = await frame?.executeJavaScript(`(${func})(...${JSON.stringify(args)})`)
        return [{ result: r && PICTURE.test(r.type) && typeof r.base64 === 'string' ? { type: r.type, base64: r.base64 } : null }]
      },
    },
  }
  const inside = new Function('chrome', 'fetch', 'location', `${readFileSync(join(dir, 'background.js'), 'utf8')}\nreturn { deliver, ask, fresh, pageOf }`)(chrome, fetch, { hostname: 'voidsync' })

  return {
    version: manifest.version,
    /** Also after the address changed. */
    start: () => events.startup.ring(),
    /** A question from a page. `sender` says honestly which frame asks: the companion decides by that. */
    ask: (m, sender) => new Promise(done => events.message.ring(m, { id: 'voidsync', ...sender }, done)),
    chats: latest,
    fresh: () => inside.fresh(),
    /** Pictures from this PC, as `{ type, base64 }`, into one of the chats. */
    deliver: (chat, pictures) => inside.deliver(home(), chat, { pictures }),
    /** Lets the person choose where they go. */
    choose: async pictures => inside.ask(home(), await inside.pageOf(home()), { pictures, title: '' }),
    /** "Send to VoidSync" for what was right-clicked in a window of another site. */
    menu: (p, contents) => {
      const fits = i => (i.contexts.includes('image') && p.mediaType === 'image') || (i.contexts.includes('link') && !!p.linkURL) || (i.contexts.includes('page') && !p.linkURL && p.mediaType !== 'image')
      const click = id => () => events.menu.ring(
        { menuItemId: id, mediaType: p.mediaType === 'image' ? 'image' : undefined, srcUrl: p.srcURL || undefined, linkUrl: p.linkURL || undefined, linkText: p.linkText, pageUrl: contents.getURL(), frameId: p.frame?.frameTreeNodeId },
        { id: contents.id, windowId: contents.id, url: contents.getURL(), title: contents.getTitle() })
      const under = parent => items.filter(i => i.parentId === parent && fits(i)).map(i => { const inner = under(i.id); return i.type === 'separator' ? { type: 'separator' } : { label: i.title, ...(inner.length ? { submenu: inner } : { click: click(i.id) }) } })
      return under(undefined)
    },
  }
}
