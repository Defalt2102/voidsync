/**
 * A way around geo-blocks, and to pictures sent in chats for phones, which have no companion. Browsers ask here only after
 * a site turned them away directly, see web/src/lib/relay.ts and `lent` in remoteImage.ts.
 * It reads public posts and pictures from fixed addresses, without anyone's sign-in or key.
 */
import { Router } from 'express'
import { z } from 'zod'
import { getText } from '../sources/upstream.ts'
import { headers } from '../sources/pixiv.ts'
import { HttpError, parse, rateLimiter } from './http.ts'
import { danbooruImage, gelbooruImage, pinterestImage, pixivImage, passOn } from './image.ts'

/** `query` lists what may be asked. Anything else, such as a key, is dropped. */
const FEEDS = [
  { name: 'Danbooru', host: 'danbooru.donmai.us', paths: /^\/(posts|autocomplete)\.json$/, query: ['tags', 'limit', 'page', 'search[query]', 'search[type]'], headers: () => ({}) },
  { name: 'Pixiv', host: 'www.pixiv.net', paths: /^\/(ranking\.php|ajax\/search\/artworks\/[^/]+|ajax\/user\/\d+(\/profile\/(all|illusts))?)$/, query: null, headers },
]
const IMAGES: Record<string, typeof danbooruImage> = { 'cdn.donmai.us': danbooruImage, 'i.pximg.net': pixivImage, /* Shows its pictures everywhere, but only this gets one as a file. */ 'i.pinimg.com': pinterestImage }
const imageOf = (host: string) => (Object.hasOwn(IMAGES, host) ? IMAGES[host] : /^img\d\.gelbooru\.com$/.test(host) ? gelbooruImage : null)
const KEEP = 25_000, MOST = 60

export function relay() {
  const r = Router()
  const limitFeeds = rateLimiter(150, 60_000, 'That’s a lot at once. It continues in a minute.')
  const limitImages = rateLimiter(1500, 60_000, 'That’s a lot of pictures at once. It continues in a minute.')
  // People blocked in the same place often look at the same things.
  const recent = new Map<string, { at: number; body: Promise<string> }>()

  r.get('/relay', async (req, res) => {
    const u = parse(z.url({ protocol: /^https$/, error: 'Not an address.' }).max(2000), req.query.u), url = new URL(u)
    const image = url.username ? null : imageOf(url.host)
    if (image) {
      limitImages(String(req.user.id))
      const img = await image(url.href, req.headers.range)
      res.status(img.status ?? 200).set({ ...img.headers, 'Content-Type': img.type, 'Cache-Control': 'private, max-age=604800, immutable' })
      return void await passOn(img.body, res)
    }
    const feed = FEEDS.find(f => f.host === url.host && !url.username && f.paths.test(url.pathname))
    if (!feed) throw new HttpError(400, 'This address isn’t one VoidSync reads.')
    limitFeeds(String(req.user.id))
    if (feed.query) for (const k of [...url.searchParams.keys()]) if (!feed.query.includes(k)) url.searchParams.delete(k)
    let hit = recent.get(url.href)
    if (!hit || Date.now() - hit.at > KEEP) {
      hit = { at: Date.now(), body: getText(feed.name, url, { Accept: 'application/json', ...feed.headers() }) }
      recent.delete(url.href); recent.set(url.href, hit)
      hit.body.catch(() => recent.delete(url.href))
      if (recent.size > MOST) recent.delete(recent.keys().next().value!)
    }
    const body = await hit.body
    // Nothing from elsewhere is ever run as a page of this site.
    res.set({ 'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store' }).end(body)
  })
  return r
}
