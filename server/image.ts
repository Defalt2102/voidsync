/** Fetches an image for the browser, from one fixed host only. */
import type { ServerResponse } from 'node:http'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { HttpError } from './http.ts'
import { headers } from '../sources/pixiv.ts'
import { request, UA } from '../sources/upstream.ts'

export const danbooruImage = (u: string, range?: string) => either('Danbooru', 'https://cdn.donmai.us', u, { Referer: 'https://danbooru.donmai.us/' }, range)
export const gelbooruImage = (u: string, range?: string) => either('Gelbooru', u.match(/^https:\/\/(?:img\d|video-cdn\d*)\.gelbooru\.com(?=\/)/)?.[0] ?? '', u, { Referer: 'https://gelbooru.com/' }, range)
export const pixivImage = (u: string, _range?: string) => fetchImage('Pixiv', 'https://i.pximg.net', u, headers())
export const pinterestImage = (u: string, _range?: string) => fetchImage('Pinterest', 'https://i.pinimg.com', u)

export interface Fetched { type: string; body: ReadableStream<Uint8Array>; /** For a part of a video. */ status?: number; headers?: Record<string, string> }
const either = (name: string, origin: string, u: string, headers: Record<string, string>, range?: string) => (/\.(mp4|webm)$/.test(u) ? fetchVideo(name, origin, u, headers, range) : fetchImage(name, origin, u, headers))

/** Players ask for a video in parts. Each gets a few megabytes at most, and comes back for more. */
const PART = 4 * 1024 * 1024
async function fetchVideo(name: string, origin: string, u: string, headers: Record<string, string>, range?: string): Promise<Fetched> {
  if (!URL.canParse(u) || new URL(u).origin !== origin || new URL(u).username) throw new HttpError(400, `Only ${name} videos are served here.`)
  const [, from, to] = range?.match(/^bytes=(\d{1,12})-(\d{0,12})$/) ?? []
  const part = from && `bytes=${from}-${Math.min(to ? +to : Infinity, +from + PART - 1)}`
  const res = await fetch(u, { redirect: 'error', signal: AbortSignal.timeout(part ? 60_000 : 15 * 60_000), headers: { 'User-Agent': UA, ...headers, ...(part && { Range: part }) } }).catch(() => { throw new HttpError(502, `Can’t reach ${name} right now.`) })
  const type = res.headers.get('content-type') ?? ''
  if (!res.ok || !/^video\/(mp4|webm)$/.test(type)) { await res.body?.cancel(); throw new HttpError(res.status === 404 ? 404 : 502, `${name} didn’t send this video.`) }
  const pass = ['content-range', 'content-length', 'accept-ranges'].flatMap(h => (res.headers.get(h) ? [[h, res.headers.get(h)!]] : []))
  return { type, body: res.body!, status: res.status, headers: Object.fromEntries(pass) }
}

export async function fetchImage(name: string, origin: string, u: string, headers?: Record<string, string>): Promise<Fetched> {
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

/** Hands a picture on while it loads. Neither someone leaving nor a download that breaks off is worth reporting, or may stop the server. */
export async function passOn(body: ReadableStream<Uint8Array>, res: ServerResponse) {
  const from = Readable.fromWeb(body as any)
  // With the browser gone already, `pipeline` gives up without looking after the download. Its timeout would then hit nobody.
  from.on('error', () => {})
  if (!res.destroyed) await pipeline(from, res).catch(() => {})
  from.destroy()
}
