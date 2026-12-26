/**
 * Fetches feeds for the VoidSync pages you connected, and for no other page.
 * With your sign-ins, only the addresses below can be read, so a connected page
 * never gets at anything else on these sites, such as your messages or settings.
 * Articles are read without any sign-in, and never from your home network.
 * What you send to VoidSync with a right-click is the one thing read from other sites. To send it, there's a key in here
 * that can put something into your chats and nothing else. It never has your password, and can't read a message.
 */
const ROUTES = [
  { host: 'danbooru.donmai.us', paths: /^\/(posts|autocomplete)\.json$/, cookies: true },
  // Checks a name and key you entered. The sign-in in this browser plays no part.
  { host: 'danbooru.donmai.us', paths: /^\/profile\.json$/, query: /[?&]only=id%2Cname(&|$)/ },
  { host: 'cdn.donmai.us', paths: /^\//, cookies: true, image: true },
  // Public pages only: search results, one post, tag suggestions. Without your sign-in.
  { host: 'gelbooru.com', paths: /^\/index\.php$/, query: /^\?page=(post&s=(list|view)|autocomplete2)&/ },
  { host: 'img1.gelbooru.com', paths: /^\//, image: true }, { host: 'img2.gelbooru.com', paths: /^\//, image: true }, { host: 'img3.gelbooru.com', paths: /^\//, image: true }, { host: 'img4.gelbooru.com', paths: /^\//, image: true },
  { host: 'www.pixiv.net', paths: /^\/(ranking\.php|ajax\/search\/artworks\/[^/]+|ajax\/user\/\d+(\/profile\/(all|illusts))?)$/, cookies: true },
  { host: 'i.pximg.net', paths: /^\//, image: true },
  { host: 'www.youtube.com', paths: /^\/feeds\/videos\.xml$/ },
  // This page also holds account details, so only the channel's id and name are passed on.
  { host: 'www.youtube.com', paths: /^\/@[^/]+$/, cookies: true, only: [/"externalId":"UC[\w-]{22}"/, /<meta property="og:title" content="[^"]+"/] },
  // Songs for the radio, where YouTube asks about cookies before it shows anything. This page too holds account details.
  { host: 'www.youtube.com', paths: /^\/results$/, query: /^\?search_query=[^&]+$/, cookies: true, pick: found },
  // Whether a channel is live. This page too is cut down to what the block shows.
  { host: 'www.youtube.com', paths: /^\/channel\/UC[\w-]{22}\/live$/, cookies: true, only: [
    /<link rel="canonical" href="[^"]+">/, /"isLiveNow":(true|false)/, /"isUpcoming":true/, /"startTimestamp":"[^"]+"/, /<meta name="title" content="[^"]*"/, /"ownerChannelName":"(?:[^"\\]|\\.)*"/, /"originalViewCount":"\d+"/] },
  { host: 'www.twitch.tv', paths: /^\/\w{2,40}$/, only: [/<script[^>]+type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/, /<meta[^>]+property="og:title"[^>]*>/, /<meta[^>]+property="og:image"[^>]*>/, /<meta[^>]+property="og:description"[^>]*>/] },
  { host: 'kick.com', paths: /^\/api\/v2\/channels\/[\w-]{2,40}$/ },
  { host: 'holodex.net', paths: /^\/api\/v2\/(live|users\/live)$/ },
  { host: 'news.google.com', paths: /^\/rss\/search$/ },
  { host: 'www.reddit.com', paths: /^\/r\/\w+\/hot\.rss$/ },
]
/** Of a page of search results, the videos: what they're called, whose they are and how long. */
function found(text) {
  const songs = [], raw = text.match(/var ytInitialData = (\{.*?\});<\/script>/s)?.[1]
  const look = v => {
    if (!v || typeof v !== 'object' || songs.length >= 20) return
    const r = v.videoRenderer
    if (r?.videoId) songs.push({ videoId: r.videoId, title: r.title, lengthText: r.lengthText, ownerText: { runs: [{ text: r.ownerText?.runs?.[0]?.text }] } })
    else for (const x of Object.values(v)) look(x)
  }
  if (raw) look(JSON.parse(raw))
  return JSON.stringify(songs.map(videoRenderer => ({ videoRenderer })))
}
const HEADERS = ['x-apikey', 'accept', 'accept-language']
const MAX = 20 * 1024 * 1024

const sites = async () => (await chrome.storage.local.get({ sites: [] })).sites

const isPublic = u => u.protocol === 'https:' && !u.port && /\.[a-z][a-z0-9-]+$/i.test(u.hostname) && !/\.(local|localhost|lan|home|internal|intranet|corp|test|arpa)$/i.test(u.hostname)

/**
 * Google News links lead to a page of Google's that forwards to the article. This asks Google where to,
 * the way that page does. Only the first request has your cookies, for the consent choice you made there.
 */
async function behindGoogle(url) {
  const id = new URL(url).pathname.match(/^\/(?:rss\/)?(?:articles|read)\/([\w-]+)$/)?.[1]
  const failed = new Error('Google News didn’t say where this article is.')
  if (!id) throw failed
  const signal = AbortSignal.timeout(15_000)
  const page = await (await fetch(`https://news.google.com/rss/articles/${id}?hl=en-US&gl=US&ceid=US:en`, { credentials: 'include', signal })).text()
  const signature = page.match(/data-n-a-sg="([^"]+)"/)?.[1], time = page.match(/data-n-a-ts="(\d+)"/)?.[1]
  if (!signature || !time) throw failed
  const ask = ['garturlreq', [['X', 'X', ['X', 'X'], null, null, 1, 1, 'US:en', null, 1, null, null, null, null, null, 0, 1], 'X', 'X', 1, [1, 1, 1], 1, 1, null, 0, 0, null, 0], id, Number(time), signature]
  const res = await fetch('https://news.google.com/_/DotsSplashUi/data/batchexecute', {
    method: 'POST', credentials: 'omit', signal, body: new URLSearchParams({ 'f.req': JSON.stringify([[['Fbv4je', JSON.stringify(ask), null, 'generic']]]) }),
  })
  try {
    const rows = JSON.parse((await res.text()).replace(/^\)\]\}'\s*/, ''))
    return new URL(JSON.parse(rows.find(r => r[1] === 'Fbv4je')[2])[1]).href.replace(/^http:/, 'https:')
  } catch { throw failed }
}

async function article(url) {
  if (new URL(url).origin === 'https://news.google.com') url = await behindGoogle(url)
  if (!isPublic(new URL(url))) throw new Error('This address can’t be read.')
  const res = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(20_000), headers: { Accept: 'text/html' } })
  const type = res.headers.get('content-type') ?? ''
  if (!isPublic(new URL(res.url)) || !/^(text\/html|application\/xhtml)/.test(type)) throw new Error('This isn’t a page to read.')
  // Pages written in an older character set, such as Shift JIS, name it in the header or at the top.
  const bytes = await res.arrayBuffer()
  if (bytes.byteLength > MAX) throw new Error('This page is too big.')
  const start = new TextDecoder('latin1').decode(bytes.slice(0, 2048))
  const charset = (type.match(/charset="?([\w-]+)/i) ?? start.match(/<meta[^>]+charset=["']?([\w-]+)/i))?.[1] ?? 'utf-8'
  let decoder
  try { decoder = new TextDecoder(charset) } catch { decoder = new TextDecoder() }
  return { status: res.status, type: 'text/html', url: res.url, text: decoder.decode(bytes) }
}

async function load({ url, headers = {} }) {
  const u = new URL(url)
  const route = u.protocol === 'https:' && !u.port && ROUTES.find(r => r.host === u.hostname && r.paths.test(u.pathname) && (!r.query || r.query.test(u.search)))
  if (!route) throw new Error('This address isn’t one VoidSync reads.')
  const res = await fetch(u, {
    credentials: route.cookies ? 'include' : 'omit', signal: AbortSignal.timeout(20_000),
    headers: Object.fromEntries(Object.entries(headers).filter(([k]) => HEADERS.includes(k.toLowerCase()))),
  })
  const type = res.headers.get('content-type') ?? ''
  if (!route.image) {
    const text = await res.text()
    return { status: res.status, type, text: route.pick ? route.pick(text) : route.only ? route.only.map(r => text.match(r)?.[0] ?? '').join('\n') : text }
  }
  if (!/^image\/(jpeg|png|gif|webp|avif)/.test(type)) return { status: res.ok ? 415 : res.status, type: '', text: '' }
  const bytes = new Uint8Array(await res.arrayBuffer())
  if (bytes.length > MAX) throw new Error('This image is too big.')
  let raw = ''
  for (let i = 0; i < bytes.length; i += 32768) raw += String.fromCharCode(...bytes.subarray(i, i + 32768))
  return { status: res.status, type, base64: btoa(raw) }
}

/**
 * X in a block. Browsers keep a sign-in away from pages shown inside other sites, so your X cookies
 * are copied into a compartment of this browser that only counts for X inside your VoidSync page.
 * They go nowhere else: VoidSync itself can't read them. Your normal X session isn't changed.
 */
const jars = async () => (await chrome.storage.local.get({ jars: {} })).jars
const X = 'https://x.com'
/** Whether X's page is dark is decided by VoidSync's theme. */
const NIGHT = 'night_mode'
const signedIn = async () => !!(await chrome.cookies.get({ url: X, name: 'auth_token' }))
async function fill(partitionKey, theme) {
  const [real, copies] = await Promise.all([chrome.cookies.getAll({ domain: 'x.com' }), chrome.cookies.getAll({ domain: 'x.com', partitionKey })])
  const at = c => `https://${c.domain.replace(/^\./, '')}${c.path}`
  const put = c => chrome.cookies.set({
    url: at(c), name: c.name, value: c.value, path: c.path, httpOnly: c.httpOnly, expirationDate: c.expirationDate,
    ...(c.hostOnly ? {} : { domain: c.domain }), secure: true, sameSite: 'no_restriction', partitionKey,
  }).catch(() => {})
  const same = (a, b) => a.name === b.name && a.domain === b.domain && a.path === b.path
  await Promise.all([
    ...real.filter(c => c.name !== NIGHT && !copies.some(d => same(c, d) && c.value === d.value)).map(put),
    ...copies.filter(c => c.name !== NIGHT && !real.some(d => same(c, d))).map(c => chrome.cookies.remove({ url: at(c), name: c.name, partitionKey })),
    ...(theme ? [put({ domain: '.x.com', path: '/', name: NIGHT, value: theme === 'dark' ? '2' : '0' })] : []),
  ])
}
async function empty(partitionKey) {
  for (const c of await chrome.cookies.getAll({ domain: 'x.com', partitionKey })) await chrome.cookies.remove({ url: `https://${c.domain.replace(/^\./, '')}${c.path}`, name: c.name, partitionKey })
}
async function prepareX(sender, theme) {
  // Firefox works the compartment out from the page's address by itself.
  const key = chrome.cookies.getPartitionKey
    ? { topLevelSite: (await chrome.cookies.getPartitionKey({ tabId: sender.tab.id, frameId: 0 })).partitionKey.topLevelSite, hasCrossSiteAncestor: true }
    : { topLevelSite: sender.origin }
  await chrome.storage.local.set({ jars: { ...(await jars()), [sender.origin]: key } })
  const on = await signedIn()
  if (on) await fill(key, theme); else await empty(key)
  return { signedIn: on }
}
/** Signing in or out on x.com reaches VoidSync at once, and so do X's own renewals. */
let soon = 0, told = null
chrome.cookies.onChanged.addListener(({ cookie, removed, cause }) => {
  if (cookie.partitionKey || !/(^|\.)x\.com$/.test(cookie.domain) || (removed && cause === 'overwrite')) return
  if (cookie.name === 'auth_token') told = false
  clearTimeout(soon)
  soon = setTimeout(async () => {
    const all = await jars(), on = await signedIn(), tell = told === false
    told = null
    for (const key of Object.values(all)) await (on ? fill(key) : empty(key))
    if (!tell) return
    for (const origin of Object.keys(all)) for (const tab of await chrome.tabs.query({ url: `${origin.replace(/:\d+$/, '')}/*` })) chrome.tabs.sendMessage(tab.id, { x: on }, { frameId: 0 }).catch(() => {})
  }, 300)
})
/**
 * X renews the token (ct0) that its requests must carry, and refuses them until the new one is used. Browsers don't
 * let a page inside another site keep it, so a block would show errors forever. This keeps it, as X's own tab would:
 * in the block's compartment and in this browser. Nothing else is read from X's answers.
 */
chrome.webRequest.onHeadersReceived.addListener(d => {
  if (d.tabId < 0 || d.parentFrameId !== 0) return
  // Firefox puts all cookies into one header, a line each.
  const line = d.responseHeaders.filter(h => h.name.toLowerCase() === 'set-cookie').flatMap(h => (h.value ?? '').split('\n')).find(v => /^ct0=\w+/.test(v))
  if (!line) return
  const value = line.match(/^ct0=(\w+)/)[1], age = Number(line.match(/;\s*max-age=(\d+)/i)?.[1] ?? 6 * 3600)
  if (!age) return
  (async () => {
    const { url } = await chrome.tabs.get(d.tabId), key = (await jars())[new URL(url).origin]
    if (!key || !(await signedIn())) return
    const token = { url: X, domain: '.x.com', path: '/', name: 'ct0', value, secure: true, expirationDate: Date.now() / 1000 + age }
    await chrome.cookies.set({ ...token, sameSite: 'no_restriction', partitionKey: key })
    await chrome.cookies.set({ ...token, sameSite: 'lax' })
  })().catch(() => {})
}, { urls: ['https://x.com/*'], types: ['sub_frame', 'xmlhttprequest'] }, ['responseHeaders', ...(chrome.webRequest.OnHeadersReceivedOptions?.EXTRA_HEADERS ? ['extraHeaders'] : [])])

/** X wraps every link in t.co, which answers with a page that names the real address. */
async function unwrap(url) {
  const u = new URL(url)
  if (u.hostname !== 't.co') return u.href
  const res = await fetch(`https://t.co${u.pathname}`, { credentials: 'omit', signal: AbortSignal.timeout(8000) })
  if (new URL(res.url).hostname !== 't.co') return res.url
  const to = (await res.text()).match(/<title>\s*(https?:\/\/[^<\s]+)\s*<\/title>/i)?.[1]
  return to ? to.replace(/&amp;/g, '&') : url
}

/**
 * Reminders for streams and countdowns, set in a connected page. They come as a whole list and stay in this browser,
 * so they show up on time even while the page is closed.
 */
const reminders = async () => (await chrome.storage.local.get({ reminders: {} })).reminders
async function plan() {
  const all = await reminders()
  for (const a of await chrome.alarms.getAll()) if (a.name.startsWith('remind ')) await chrome.alarms.clear(a.name)
  for (const [origin, list] of Object.entries(all)) for (const r of list) await chrome.alarms.create(`remind ${origin} ${r.id}`, { when: Math.max(r.at, Date.now() + 500) })
}
async function remember(origin, list) {
  const clean = list.slice(0, 200).filter(r => typeof r?.id === 'string' && Number.isFinite(r.at))
    .map(r => ({ id: r.id.slice(0, 1000), at: r.at, title: String(r.title).slice(0, 200), text: String(r.text).slice(0, 200), ...(/^https:\/\//.test(r.url) && { url: String(r.url).slice(0, 1000) }) }))
  await chrome.storage.local.set({ reminders: { ...(await reminders()), [origin]: clean } })
  await plan()
  return { reminders: clean.length }
}
chrome.alarms.onAlarm.addListener(async ({ name }) => {
  if (!name.startsWith('remind ')) return
  const all = await reminders(), origin = name.split(' ')[1], r = all[origin]?.find(r => name === `remind ${origin} ${r.id}`)
  if (!r || !(await sites()).includes(origin)) return
  await chrome.storage.local.set({ reminders: { ...all, [origin]: all[origin].filter(x => x !== r) }, [`shown ${name}`]: r })
  // The computer may have been asleep.
  const late = Date.now() - r.at > 5 * 60_000
  await chrome.notifications.create(name, { type: 'basic', iconUrl: 'icon.png', title: r.title, message: late ? `Was due at ${new Date(r.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : r.text })
})
/** An open page of a connected VoidSync, the one used last. */
async function pageOf(origin) {
  return (await chrome.tabs.query({ url: `${origin.replace(/:\d+$/, '')}/*` })).filter(t => t.url && new URL(t.url).origin === origin).sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0))[0]
}
/** Goes to the VoidSync page, which then plays the stream or shows the chat. */
chrome.notifications.onClicked.addListener(async name => {
  const [kind, origin, chat] = name.split(' '), key = `shown ${name}`, r = (await chrome.storage.local.get(key))[key], to = kind === 'sent' && `chat:${chat}`
  await chrome.notifications.clear(name)
  await chrome.storage.local.remove(key)
  const tab = await pageOf(origin)
  if (!tab) return void chrome.tabs.create({ url: to ? `${origin}/?go=${to}` : origin })
  await chrome.tabs.update(tab.id, { active: true }); await chrome.windows.update(tab.windowId, { focused: true })
  if (to || r?.url) chrome.tabs.sendMessage(tab.id, to ? { go: to } : { open: r.url }, { frameId: 0 }).catch(() => {})
})
chrome.notifications.onClosed.addListener(name => void chrome.storage.local.remove(`shown ${name}`))

/**
 * "Send to VoidSync": a right-click on a picture, a link or a page of any site. Only what was clicked is read, and only then. It waits here
 * until the connected page asks for it, once, and is gone after that. Where it goes is chosen there.
 */
let parcel = null
const SEND = { image: 'Send picture to VoidSync', link: 'Send link to VoidSync', page: 'Send this page to VoidSync' }
/** With a key, the menu names the latest chats. Until then there's one entry, and the page asks where it goes. */
let drawing = Promise.resolve()
const menus = () => (drawing = drawing.then(drawMenus).catch(() => {}))
async function drawMenus() {
  const on = (await sites()).length > 0, to = await chosen(), contexts = Object.keys(SEND), documentUrlPatterns = ['http://*/*', 'https://*/*']
  await chrome.contextMenus.removeAll()
  if (!on) return
  const add = (id, title, more) => chrome.contextMenus.create({ id, contexts, documentUrlPatterns, ...(title && { title }), ...more })
  if (!to) return void Object.entries(SEND).forEach(([id, title]) => add(id, title, { contexts: [id] }))
  add('send', 'Send to VoidSync')
  // In titles, & marks a key and %s is what's selected.
  for (const c of to.chats) add(`to ${to.origin} ${c.id}`, c.name.replace(/&/g, '&&').replace(/%s/g, '%\u200bs'), { parentId: 'send' })
  add('line', '', { parentId: 'send', type: 'separator' })
  add('choose', 'Somewhere else…', { parentId: 'send' })
  // A picture that leads somewhere, such as the one of a video.
  add('only link', 'Only the link…', { parentId: 'send', contexts: ['link'] })
}
const packed = async res => {
  const bytes = new Uint8Array(await res.arrayBuffer()), type = (res.headers.get('content-type') ?? '').split(';')[0]
  if (!res.ok || !type.startsWith('image/') || !bytes.length || bytes.length > MAX) return null
  let raw = ''
  for (let i = 0; i < bytes.length; i += 32768) raw += String.fromCharCode(...bytes.subarray(i, i + 32768))
  return { type, base64: btoa(raw) }
}
/** Runs in the page that was clicked, for pictures only that page may load. */
async function fromPage(url) {
  try {
    const blob = await (await fetch(url)).blob()
    if (!blob.type.startsWith('image/') || blob.size > 20 * 1024 * 1024) return null
    return await new Promise(ok => { const r = new FileReader(); r.onload = () => ok({ type: blob.type, base64: String(r.result).split(',')[1] }); r.onerror = () => ok(null); r.readAsDataURL(blob) })
  } catch { return null }
}
async function pictureAt(url, tab, frame) {
  const u = new URL(url)
  if (u.protocol === 'data:' || isPublic(u)) try { const p = await packed(await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(15_000) })); if (p) return p } catch { /* the page may */ }
  return (await chrome.scripting.executeScript({ target: { tabId: tab, frameIds: [frame ?? 0] }, func: fromPage, args: [url] }).catch(() => []))[0]?.result ?? null
}
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const id = String(info.menuItemId), what = SEND[id] ? id : id === 'only link' ? 'link' : info.mediaType === 'image' && info.srcUrl ? 'image' : info.linkUrl ? 'link' : 'page'
  // Asked first, while the click still counts. Usually it was allowed when connecting.
  const may = what === 'image' ? chrome.permissions.request({ origins: ['https://*/*'] }).catch(() => false) : null
  await may
  const list = await sites()
  if (!list.length || !tab) return
  const [, origin, chat] = id.match(/^to (\S+) (\d+)$/) ?? []
  const [picture, explicit] = what === 'image' ? await Promise.all([pictureAt(info.srcUrl, tab.id, info.frameId), chat ? isExplicit(info, tab) : false]) : [null, false]
  const page = info.pageUrl ?? tab.url, src = /^https?:/.test(info.srcUrl ?? '') ? info.srcUrl : undefined
  // With a picture goes the page it's from, or the post it leads to on sites that show many.
  const link = what === 'link' ? info.linkUrl : what === 'image' ? (picture ? (/^https:\/\/(danbooru\.donmai\.us\/posts\/|gelbooru\.com\/index\.php\?.*s=view)/.test(info.linkUrl ?? '') ? info.linkUrl : page) : src ?? page) : page
  const cargo = what !== 'image' ? { link } : picture ? { pictures: [picture], explicit } : null
  if (chat && cargo && list.includes(origin) && await deliver(origin, Number(chat), cargo).then(() => true, () => false)) return
  // Asked for, or the picture or the chat couldn't be reached: then it's decided in VoidSync.
  const open = (await Promise.all(list.map(pageOf))).filter(Boolean).sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0))[0]
  await ask(open ? new URL(open.url).origin : list[0], open, { ...(picture && { picture }), src, link, title: what === 'link' ? info.linkText ?? '' : (tab.title ?? '') })
})
/** Opens VoidSync, which asks where it goes. */
async function ask(to, open, what) {
  parcel = { at: Date.now(), to, what }
  if (!open) return void chrome.tabs.create({ url: to })
  await chrome.tabs.update(open.id, { active: true }); await chrome.windows.update(open.windowId, { focused: true })
  // A page with the companion's older script asks once it's loaded again.
  chrome.tabs.sendMessage(open.id, { sent: true }, { frameId: 0 }).catch(() => chrome.tabs.reload(open.id))
}
/** Whether a picture from Danbooru, Gelbooru or Pixiv is marked as explicit there, so it's blurred in the chat too. When they don't say, it's better blurred. */
async function isExplicit(info, tab) {
  const all = [info.linkUrl, info.srcUrl, info.pageUrl ?? tab.url].filter(Boolean).join(' '), signal = AbortSignal.timeout(8000)
  const at = info.srcUrl.match(/^https:\/\/[^/]*(donmai\.us|gelbooru\.com|pximg\.net)\//)?.[1]
  if (!at) return false
  try {
    if (at === 'donmai.us') return !/^(g|s)$/.test((await (await fetch(`https://danbooru.donmai.us/posts.json?tags=id:${all.match(/donmai\.us\/posts\/(\d+)/)[1]}`, { credentials: 'include', signal })).json())[0].rating)
    if (at === 'gelbooru.com') return !/Rating:\s*(General|Sensitive|Safe)/i.test(await (await fetch(`https://gelbooru.com/index.php?page=post&s=view&id=${all.match(/[?&]id=(\d+)/)[1]}`, { credentials: 'omit', signal })).text())
    return (await (await fetch(`https://www.pixiv.net/ajax/illust/${all.match(/\/(\d+)_\w+\.\w+/)[1]}`, { credentials: 'include', signal })).json()).body.xRestrict !== 0
  } catch { return true }
}

/**
 * Straight into a chat. For each VoidSync, `couriers` holds the key its page handed over, whom it's for, and the latest chats. The Windows
 * program runs this too (`chrome.program`). It's signed in by itself, so it has no key.
 */
const couriers = async () => (await chrome.storage.local.get({ couriers: {} })).couriers
let noting = Promise.resolve()
/** One change after the other, as each reads what's there first. */
const note = (origin, change) => (noting = noting.catch(() => {}).then(async () => {
  const all = await couriers(), { [origin]: old, ...others } = all, now = change(old)
  await chrome.storage.local.set({ couriers: now ? { ...others, [origin]: now } : others })
  if (JSON.stringify(now?.chats) !== JSON.stringify(old?.chats)) await menus()
}))
const named = list => list.filter(c => Number.isInteger(c?.id) && c.id > 0 && typeof c.name === 'string' && c.name).slice(0, 4).map(c => ({ id: c.id, name: c.name.slice(0, 60) }))
/** The VoidSync whose chats the menu shows. */
async function chosen() {
  const all = await couriers()
  for (const origin of await sites()) if ((all[origin]?.key || chrome.program) && all[origin]?.chats?.length) return { origin, chats: all[origin].chats }
}
/** What a page says about its chats. Answers whether there's a key for this person. */
async function introduce(origin, { user, chats, key }) {
  if (!user) { await note(origin, () => null); return { courier: false } }
  await note(origin, old => {
    const has = typeof key === 'string' && /^[\w-]{43}$/.test(key) ? key : old?.user === user ? old.key : undefined
    return has || chrome.program ? { user, key: has, chats: named(Array.isArray(chats) ? chats : []) } : null
  })
  return { courier: !!chrome.program || !!(await couriers())[origin]?.key }
}
async function call(origin, method, path, body, type = 'application/json') {
  const key = (await couriers())[origin]?.key
  if (!key && !chrome.program) throw new Error('No key.')
  const res = await fetch(`${origin}/api${path}`, { method, body: body === undefined || type !== 'application/json' ? body : JSON.stringify(body), cache: 'no-store', signal: AbortSignal.timeout(60_000),
    credentials: key ? 'omit' : 'include', headers: { ...(body !== undefined && { 'Content-Type': type }), ...(key && { Authorization: `Bearer ${key}` }) } })
  if (res.status === 401) {
    await note(origin, old => (old?.key === key ? null : old))
    // Still signed in there? Then the page brings a new one.
    const tab = await pageOf(origin)
    if (tab) chrome.tabs.sendMessage(tab.id, { keyless: true }, { frameId: 0 }).catch(() => {})
  }
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `VoidSync answered with an error (${res.status}).`)
  return res.status === 204 ? null : res.json()
}
/** The latest chats, for when no page is open that says them. */
async function fresh() {
  await chrome.alarms.create('chats', { when: Date.now() + 15 * 60_000 })
  const all = await couriers()
  for (const origin of await sites()) if (all[origin]?.key || chrome.program) await call(origin, 'GET', '/carry').then(({ chats }) => note(origin, old => (old || chrome.program) && { ...old, chats: named(chats) }), () => {})
}
chrome.alarms.onAlarm.addListener(({ name }) => { if (name === 'chats') void fresh() })

/** Pictures in chats are PNGs, which every program takes. What moves stays as it is. Null for what can't be read. Runs in a page in the Windows program. */
async function ready({ type, base64 }) {
  const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0)), blob = new Blob([bytes], { type }), img = await createImageBitmap(blob).catch(() => null)
  if (!img) return null
  const same = { type, base64, w: img.width, h: img.height }
  if (/^image\/(png|gif)$/.test(type) || (/^image\/(webp|avif)$/.test(type) && /ANIM|ftypavis/.test(new TextDecoder('latin1').decode(bytes.subarray(0, 4096))))) return same
  // Some browsers mix noise into what's drawn, against tracking. A picture must not go through that.
  const probe = new OffscreenCanvas(16, 16).getContext('2d')
  probe.fillStyle = '#3c5a78'; probe.fillRect(0, 0, 16, 16)
  if (!probe.getImageData(0, 0, 16, 16).data.every((v, i) => v === [60, 90, 120, 255][i % 4])) return null
  const s = type === 'image/jpeg' ? Math.min(1, 3000 / Math.max(img.width, img.height)) : 1, w = Math.max(1, Math.round(img.width * s)), h = Math.max(1, Math.round(img.height * s)), c = new OffscreenCanvas(w, h), g = c.getContext('2d')
  g.imageSmoothingQuality = 'high'
  g.drawImage(img, 0, 0, w, h)
  let out = await c.convertToBlob({ type: 'image/png' })
  if (out.size > 20 * 1024 * 1024) out = await c.convertToBlob({ type: 'image/jpeg', quality: .92 })
  const b = new Uint8Array(await out.arrayBuffer())
  let raw = ''
  for (let i = 0; i < b.length; i += 32768) raw += String.fromCharCode(...b.subarray(i, i + 32768))
  return { type: out.type, base64: btoa(raw), w, h }
}
const PIECE = 900 * 1024
async function upload(origin, chat, picture) {
  const p = await (chrome.program ? chrome.program.page(ready, picture) : ready(picture))
  if (!p) throw new Error('This picture can’t be read.')
  const bytes = Uint8Array.from(atob(p.base64), c => c.charCodeAt(0)), path = `/conversations/${chat}/files?w=${Math.min(p.w, 20_000)}&h=${Math.min(p.h, 20_000)}`
  if (bytes.length <= PIECE) return (await call(origin, 'POST', path, bytes, p.type)).id
  const { id } = await call(origin, 'POST', '/uploads', { size: bytes.length })
  for (let n = 0; n * PIECE < bytes.length; n++) await call(origin, 'PUT', `/uploads/${id}/${n}`, bytes.slice(n * PIECE, (n + 1) * PIECE), 'application/octet-stream')
  return (await call(origin, 'POST', `${path}&from=${id}`)).id
}
/** `pictures` as one message, or a `link`. Fails if anything about it does, and then nothing was sent. */
async function deliver(origin, chat, { pictures, explicit, link }) {
  const files = []
  for (const p of pictures ?? []) files.push(await upload(origin, chat, p))
  const { message } = await call(origin, 'POST', `/carry/${chat}`, files.length ? { files, explicit: !!explicit } : { link })
  const list = (await couriers())[origin]?.chats ?? [], to = list.find(c => c.id === chat)
  if (to) void note(origin, old => old && { ...old, chats: [to, ...old.chats.filter(c => c !== to && c.id !== chat)] })
  const about = { type: 'basic', iconUrl: 'icon.png', title: `Sent to ${to?.name ?? 'the chat'}`, message: files.length > 1 ? `${files.length} pictures` : files.length ? 'Your picture is there.' : link }, name = `sent ${origin} ${chat} ${message}`
  // Firefox has no buttons on these, and refuses the whole thing.
  await (async () => chrome.notifications.create(name, { ...about, buttons: [{ title: 'Undo' }] }))().catch(() => chrome.notifications.create(name, about))
}
chrome.notifications.onButtonClicked?.addListener(async name => {
  const [kind, origin, chat, message] = name.split(' ')
  if (kind !== 'sent') return
  await chrome.notifications.clear(name)
  const said = await call(origin, 'DELETE', `/carry/${chat}/${message}`).then(() => 'Taken back', e => e.message)
  await chrome.notifications.create(`undone ${origin} ${message}`, { type: 'basic', iconUrl: 'icon.png', title: said, message: said === 'Taken back' ? 'It’s gone from the chat.' : 'Click to open VoidSync.' })
})

/** Handed over once, to the page it's meant for. */
function handOver(origin) {
  if (!parcel || parcel.to !== origin) return { parcel: null }
  const { at, what } = parcel
  parcel = null
  return { parcel: Date.now() - at < 5 * 60_000 ? what : null }
}

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  (async () => {
    // A link clicked in X's page, inside a connected VoidSync page.
    if (m.leave && sender.id === chrome.runtime.id && sender.origin === X && sender.tab?.url) {
      const to = new URL(sender.tab.url).origin
      return (await sites()).includes(to) ? { to, url: await unwrap(m.leave).catch(() => m.leave) } : {}
    }
    if (sender.id !== chrome.runtime.id || sender.frameId !== 0 || !(await sites()).includes(sender.origin)) return { error: 'This page isn’t connected.' }
    return m.hello ? { version: chrome.runtime.getManifest().version } : m.take ? handOver(sender.origin) : m.courier ? introduce(sender.origin, m.courier) : m.x ? prepareX(sender, m.x) : Array.isArray(m.reminders) ? remember(sender.origin, m.reminders) : m.article ? article(m.url) : load(m)
  })().then(reply, e => reply({ error: e.message }))
  return true
})

/**
 * Pixiv and Gelbooru only hand out images to pages that say they came from there.
 * Danbooru wants programs to say what they are, and turns away those that look like a browser.
 */
async function rules(list) {
  // The companion's own address is its id in Chrome, and a random one in Firefox.
  const from = [location.hostname, ...new Set(list.map(s => new URL(s).hostname))]
  const rule = (id, requestDomains, headers) => ({
    id, condition: { requestDomains, initiatorDomains: from, resourceTypes: ['image', 'xmlhttprequest', 'other'] },
    action: { type: 'modifyHeaders', requestHeaders: Object.entries(headers).map(([header, value]) => ({ header, operation: 'set', value })) },
  })
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [1, 2, 3, 4],
    addRules: [
      rule(1, ['i.pximg.net', 'www.pixiv.net'], { referer: 'https://www.pixiv.net/' }),
      rule(2, ['danbooru.donmai.us', 'cdn.donmai.us'], { referer: 'https://danbooru.donmai.us/', 'user-agent': `VoidSync/${chrome.runtime.getManifest().version} (browser companion)` }),
      rule(4, ['gelbooru.com'], { referer: 'https://gelbooru.com/' }),
      // X forbids other sites to show its pages. This lifts it for connected VoidSync pages only.
      ...(list.length ? [{
        id: 3, condition: { requestDomains: ['x.com'], initiatorDomains: [...from.slice(1), 'x.com'], resourceTypes: ['sub_frame'] },
        action: {
          type: 'modifyHeaders', responseHeaders: ['x-frame-options', 'content-security-policy'].map(header => ({ header, operation: 'remove' })),
          requestHeaders: Object.entries({ 'sec-fetch-dest': 'document', 'sec-fetch-site': 'none' }).map(([header, value]) => ({ header, operation: 'set', value })),
        },
      }] : []),
    ],
  })
}
async function apply() {
  const list = await sites()
  await rules(list)
  await menus()
  void fresh()
  const matches = [...new Set(list.map(s => { const u = new URL(s); return `${u.protocol}//${u.hostname}/*` }))]
  await chrome.scripting.unregisterContentScripts()
  const x = { matches: [`${X}/*`], allFrames: true, runAt: 'document_start' }
  if (matches.length) await chrome.scripting.registerContentScripts([
    { id: 'bridge', js: ['bridge.js'], matches, runAt: 'document_start' },
    { ...x, id: 'x-frame', js: ['x-frame.js'] }, { ...x, id: 'x-page', js: ['x-page.js'], world: 'MAIN' },
  ])
}
/** Downloads from VoidSync carry its address in home.json, so the companion connects there by itself. */
chrome.runtime.onInstalled.addListener(async () => {
  const home = await fetch(chrome.runtime.getURL('home.json')).then(r => r.json()).then(h => new URL(h.origin), () => null)
  const list = await sites()
  if (home && !list.includes(home.origin)) await chrome.storage.local.set({ sites: [...list, home.origin] })
  await apply()
  await plan()
  const connected = await sites()
  const tabs = (await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] })).filter(t => t.url && connected.includes(new URL(t.url).origin))
  for (const t of tabs) await chrome.scripting.executeScript({ target: { tabId: t.id }, files: ['bridge.js'] }).catch(() => {})
  // Back to where they came from, to see that it worked.
  const back = home && tabs.filter(t => new URL(t.url).origin === home.origin).sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0))[0]
  if (back) { await chrome.tabs.update(back.id, { active: true }); await chrome.windows.update(back.windowId, { focused: true }) }
})
chrome.runtime.onStartup.addListener(() => { void apply(); void plan() })

/** A click on the button connects the open page, or disconnects it. */
chrome.action.onClicked.addListener(async tab => {
  const u = tab.url && new URL(tab.url)
  if (!u || !/^https?:$/.test(u.protocol)) return
  // Asked first, while the click still counts. The wide one is for reading articles.
  if (!(await chrome.permissions.request({ origins: [`${u.protocol}//${u.hostname}/*`, 'https://*/*'] }))) return
  const list = await sites(), on = !list.includes(u.origin)
  await chrome.storage.local.set({ sites: on ? [...list, u.origin] : list.filter(s => s !== u.origin) })
  await apply()
  if (on) await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['bridge.js'] })
  else {
    const { [u.origin]: key, ...rest } = await jars()
    if (key) await empty(key)
    const { [u.origin]: _, ...others } = await reminders()
    await chrome.storage.local.set({ jars: rest, reminders: others })
    await note(u.origin, () => null)
    await plan()
    await chrome.tabs.reload(tab.id)
  }
  await chrome.action.setBadgeBackgroundColor({ color: '#8b5cf6' })
  await chrome.action.setBadgeText({ tabId: tab.id, text: on ? 'on' : 'off' })
})
