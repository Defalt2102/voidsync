/** Fetches an image for the browser, from one fixed host only. */
import { HttpError } from './http.ts'
import { headers } from '../sources/pixiv.ts'
import { request } from '../sources/upstream.ts'

export const danbooruImage = (u: string) => fetchImage('Danbooru', 'https://cdn.donmai.us', u, { Referer: 'https://danbooru.donmai.us/' })
export const gelbooruImage = (u: string) => fetchImage('Gelbooru', u.match(/^https:\/\/img\d\.gelbooru\.com(?=\/)/)?.[0] ?? '', u, { Referer: 'https://gelbooru.com/' })
export const pixivImage = (u: string) => fetchImage('Pixiv', 'https://i.pximg.net', u, headers())

export async function fetchImage(name: string, origin: string, u: string, headers?: Record<string, string>) {
  let url: URL
  try { url = new URL(u) } catch { throw new HttpError(400, 'Not an image address.') }
  if (url.origin !== origin || url.username) throw new HttpError(400, `Only ${name} images are served here.`)
  // A lane of its own, so images never hold up the feed.
  const res = await request(`${name} images`, url, headers)
  const type = res.headers.get('content-type') ?? ''
  if (!/^image\/(jpeg|png|gif|webp|avif)$/.test(type)) {
    await res.body?.cancel()
    throw new HttpError(502, `${name} sent something that isn’t an image.`)
  }
  return { type, body: res.body! }
}
