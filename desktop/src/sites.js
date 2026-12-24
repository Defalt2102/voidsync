/**
 * What the companion does with rules of the browser: makes requests from the VoidSync page to Pixiv, Danbooru and Gelbooru
 * look the way these sites want, and lets X be shown in a block. Only for requests from the VoidSync page.
 */
import { app } from 'electron'

/** Danbooru wants programs to say what they are. */
const program = () => `VoidSync/${app.getVersion()} (desktop program)`
export function dress(url) {
  const { hostname: h } = new URL(url)
  if (h === 'i.pximg.net' || h === 'www.pixiv.net') return { Referer: 'https://www.pixiv.net/' }
  if (h === 'danbooru.donmai.us' || h === 'cdn.donmai.us') return { Referer: 'https://danbooru.donmai.us/', 'User-Agent': program() }
  if (h === 'gelbooru.com' || h.endsWith('.gelbooru.com')) return { Referer: 'https://gelbooru.com/' }
  return {}
}
const put = (all, more) => {
  const names = Object.keys(more).map(k => k.toLowerCase())
  return { ...Object.fromEntries(Object.entries(all).filter(([k]) => !names.includes(k.toLowerCase()))), ...more }
}

const X = ['https://x.com/*', 'https://*.x.com/*']
/** `home` gives VoidSync's address, `ours` tells whether a window shows VoidSync. */
export function openSites(session, home, ours) {
  const inBlock = d => d.resourceType === 'subFrame' && ours(d.webContentsId) && new URL(d.url).hostname === 'x.com'
  session.webRequest.onBeforeSendHeaders({ urls: ['https://i.pximg.net/*', 'https://www.pixiv.net/*', 'https://danbooru.donmai.us/*', 'https://cdn.donmai.us/*', 'https://gelbooru.com/*', 'https://*.gelbooru.com/*', 'https://x.com/*'] }, (d, go) => {
    if (inBlock(d)) return go({ requestHeaders: put(d.requestHeaders, { 'Sec-Fetch-Dest': 'document', 'Sec-Fetch-Site': 'none' }) })
    const page = !['mainFrame', 'subFrame'].includes(d.resourceType) && d.initiatorOrigin === home()
    go({ requestHeaders: page ? put(d.requestHeaders, dress(d.url)) : d.requestHeaders })
  })
  session.webRequest.onHeadersReceived({ urls: X }, (d, go) => {
    const block = inBlock(d)
    go({ responseHeaders: Object.fromEntries(Object.entries(d.responseHeaders ?? {}).flatMap(([k, v]) => {
      const name = k.toLowerCase()
      if (block && (name === 'x-frame-options' || name === 'content-security-policy')) return []
      return [[k, name === 'set-cookie' ? v.map(everywhere) : v]]
    })) })
  })
  // A browser would keep X's cookies away from X inside another page. This program holds nothing but VoidSync, so they may count there.
  session.cookies.on('changed', (_e, c, _why, removed) => {
    if (removed || !/(^|\.)x\.com$/.test(c.domain ?? '') || c.sameSite === 'no_restriction') return
    session.cookies.set({ ...plain(c), sameSite: 'no_restriction', secure: true }).catch(() => {})
  })
}
const everywhere = line => `${line.replace(/;\s*(samesite=\w+|secure)(?=;|$)/gi, '')}; SameSite=None; Secure`
/** A cookie as Electron wants it back. */
export const plain = c => ({
  url: `https://${c.domain.replace(/^\./, '')}${c.path}`, name: c.name, value: c.value, path: c.path, httpOnly: !!c.httpOnly, secure: !!c.secure,
  ...(c.hostOnly ? {} : { domain: c.domain }), ...(c.expirationDate && { expirationDate: c.expirationDate }),
})
