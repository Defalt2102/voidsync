/**
 * Fetches feeds for the VoidSync pages you connected, and for no other page.
 * With your sign-ins, only the addresses below can be read, so a connected page
 * never gets at anything else on these sites, such as your messages or settings.
 * Articles are read without any sign-in, and never from your home network.
 */
const ROUTES = [
  { host: 'danbooru.donmai.us', paths: /^\/(posts|autocomplete)\.json$/, cookies: true },
  // Checks a name and key you entered. The sign-in in this browser plays no part.
  { host: 'danbooru.donmai.us', paths: /^\/profile\.json$/, query: /[?&]only=id%2Cname(&|$)/ },
  { host: 'cdn.donmai.us', paths: /^\//, cookies: true, image: true },
  { host: 'www.pixiv.net', paths: /^\/(ranking\.php|ajax\/search\/artworks\/[^/]+|ajax\/user\/\d+(\/profile\/(all|illusts))?)$/, cookies: true },
  { host: 'i.pximg.net', paths: /^\//, image: true },
  { host: 'syndication.twitter.com', paths: /^\/srv\/timeline-profile\/screen-name\/\w{1,15}$/, cookies: true },
  { host: 'api.x.com', paths: /^\/2\/tweets\/search\/recent$/ },
  { host: 'www.youtube.com', paths: /^\/feeds\/videos\.xml$/ },
  // This page also holds account details, so only the channel's id and name are passed on.
  { host: 'www.youtube.com', paths: /^\/@[^/]+$/, cookies: true, only: [/"externalId":"UC[\w-]{22}"/, /<meta property="og:title" content="[^"]+"/] },
  { host: 'holodex.net', paths: /^\/api\/v2\/live$/ },
  { host: 'news.google.com', paths: /^\/rss\/search$/ },
  { host: 'www.reddit.com', paths: /^\/r\/\w+\/hot\.rss$/ },
]
const HEADERS = ['authorization', 'x-apikey', 'accept', 'accept-language']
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
    return { status: res.status, type, text: route.only ? route.only.map(r => text.match(r)?.[0] ?? '').join('\n') : text }
  }
  if (!/^image\/(jpeg|png|gif|webp|avif)/.test(type)) return { status: res.ok ? 415 : res.status, type: '', text: '' }
  const bytes = new Uint8Array(await res.arrayBuffer())
  if (bytes.length > MAX) throw new Error('This image is too big.')
  let raw = ''
  for (let i = 0; i < bytes.length; i += 32768) raw += String.fromCharCode(...bytes.subarray(i, i + 32768))
  return { status: res.status, type, base64: btoa(raw) }
}

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  (async () => {
    if (sender.id !== chrome.runtime.id || sender.frameId !== 0 || !(await sites()).includes(sender.origin)) return { error: 'This page isn’t connected.' }
    return m.hello ? { version: chrome.runtime.getManifest().version } : m.article ? article(m.url) : load(m)
  })().then(reply, e => reply({ error: e.message }))
  return true
})

/**
 * Pixiv only hands out images to pages that say they came from Pixiv.
 * Danbooru wants programs to say what they are, and turns away those that look like a browser.
 */
async function rules(list) {
  const from = [chrome.runtime.id, ...new Set(list.map(s => new URL(s).hostname))]
  const rule = (id, requestDomains, headers) => ({
    id, condition: { requestDomains, initiatorDomains: from, resourceTypes: ['image', 'xmlhttprequest', 'other'] },
    action: { type: 'modifyHeaders', requestHeaders: Object.entries(headers).map(([header, value]) => ({ header, operation: 'set', value })) },
  })
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [1, 2],
    addRules: [
      rule(1, ['i.pximg.net', 'www.pixiv.net'], { referer: 'https://www.pixiv.net/' }),
      rule(2, ['danbooru.donmai.us', 'cdn.donmai.us'], { referer: 'https://danbooru.donmai.us/', 'user-agent': `VoidSync/${chrome.runtime.getManifest().version} (browser companion)` }),
    ],
  })
}
async function apply() {
  const list = await sites()
  await rules(list)
  const matches = [...new Set(list.map(s => { const u = new URL(s); return `${u.protocol}//${u.hostname}/*` }))]
  const known = await chrome.scripting.getRegisteredContentScripts({ ids: ['bridge'] })
  if (known.length) await chrome.scripting.unregisterContentScripts({ ids: ['bridge'] })
  if (matches.length) await chrome.scripting.registerContentScripts([{ id: 'bridge', js: ['bridge.js'], matches, runAt: 'document_start' }])
}
chrome.runtime.onInstalled.addListener(() => void apply())
chrome.runtime.onStartup.addListener(() => void apply())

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
  else await chrome.tabs.reload(tab.id)
  await chrome.action.setBadgeBackgroundColor({ color: '#8b5cf6' })
  await chrome.action.setBadgeText({ tabId: tab.id, text: on ? 'on' : 'off' })
})
