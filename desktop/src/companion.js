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
 * `pages` are the windows that show VoidSync (`list`, `send`, `front`), `find` gives any window by its number.
 */
export function companion({ dir, session, fetch, pages, find }) {
  const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')), icon = nativeImage.createFromPath(join(dir, 'icon.png'))
  const events = { cookie: bell(), alarm: bell(), clicked: bell(), closed: bell(), menu: bell(), message: bell(), startup: bell() }
  const home = () => config().home

  /* Kept while the program runs. Only reminders are needed after a restart. */
  const memory = { jars: {} }
  const storage = {
    get: async want => {
      const all = { ...memory, sites: home() ? [home()] : [], reminders: config().reminders }
      return typeof want === 'string' ? { [want]: all[want] } : Object.fromEntries(Object.entries(want).map(([k, v]) => [k, all[k] ?? v]))
    },
    set: async what => { const { reminders, sites: _, ...rest } = what; if (reminders) change({ reminders }); Object.assign(memory, rest) },
    remove: async key => { delete memory[key] },
  }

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
    create: async (name, { title, message }) => {
      const n = new Notification({ title, body: message, icon })
      shown.set(name, n)
      n.on('click', () => { shown.delete(name); events.clicked.ring(name) })
      n.on('close', () => { if (shown.delete(name)) events.closed.ring(name) })
      n.show()
    },
    clear: async name => { shown.get(name)?.close(); shown.delete(name) },
    onClicked: events.clicked, onClosed: events.closed,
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
      create: async () => pages.front(), update: async () => pages.front(), reload: async () => {},
      sendMessage: async (id, m) => pages.send(id, m),
    },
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
  new Function('chrome', 'fetch', 'location', readFileSync(join(dir, 'background.js'), 'utf8'))(chrome, fetch, { hostname: 'voidsync' })

  return {
    version: manifest.version,
    /** Also after the address changed. */
    start: () => events.startup.ring(),
    /** A question from a page. `sender` says honestly which frame asks: the companion decides by that. */
    ask: (m, sender) => new Promise(done => events.message.ring(m, { id: 'voidsync', ...sender }, done)),
    /** "Send to VoidSync" for what was right-clicked in a window of another site. */
    menu: (p, contents) => items
      .filter(i => i.contexts.includes('page') ? !p.linkURL && p.mediaType !== 'image' : i.contexts.includes('link') ? !!p.linkURL : p.mediaType === 'image')
      .map(i => ({ label: i.title, click: () => events.menu.ring(
        { menuItemId: i.id, srcUrl: p.srcURL || undefined, linkUrl: p.linkURL || undefined, linkText: p.linkText, pageUrl: contents.getURL(), frameId: p.frame?.frameTreeNodeId },
        { id: contents.id, windowId: contents.id, url: contents.getURL(), title: contents.getTitle() }) })),
  }
}
