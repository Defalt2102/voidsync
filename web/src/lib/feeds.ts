/**
 * Loads and watches feeds. Normally this happens right here in the browser, from
 * the reader's own connection. Only a server with SERVER_FEEDS or DEMO does it instead.
 */
import { create } from 'zustand'
import type { Page, Traits } from '../../../shared/types.ts'
import type { Who } from '../../../sources/looks.ts'
import { HttpError } from '../../../shared/error.ts'
import type { Watcher } from '../../../sources/watcher.ts'
import { useSession } from '../state/session.ts'
import { get } from './api.ts'
import { part } from './fresh.ts'
import { useCompanion } from './companion.ts'
import { reach, useBlocked } from './relay.ts'
import { watchServerFeed } from './live.ts'

export const NEEDS_COMPANION = 'This needs the VoidSync companion.'
export const onServer = () => { const f = useSession.getState().features; return f.demo || f.serverFeeds }
/** Counts up when the companion connects or a key changes, so blocks load anew. */
export const useEpoch = create<{ n: number }>(() => ({ n: 0 }))

/** The sources arrive as a separate download, once a feed is needed. */
let loading: ReturnType<typeof start> | undefined
export const local = () => (loading ??= start())
async function start() {
  const [sources, up, { Watcher }, { keys }, danbooru, gelbooru, pixiv, streams, { looks }, pinterest] = await part(() => Promise.all([
    import('../../../sources/index.ts'), import('../../../sources/upstream.ts'), import('../../../sources/watcher.ts'), import('../../../sources/keys.ts'),
    import('../../../sources/danbooru.ts'), import('../../../sources/gelbooru.ts'), import('../../../sources/pixiv.ts'), import('../../../sources/streams.ts'), import('../../../sources/looks.ts'), import('../../../sources/pinterest.ts'),
  ]))
  up.setTransport(async (url, headers) => {
    // Pinterest lets every web page read public boards.
    if (url.host === 'widgets.pinterest.com') return fetch(url, { referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(12_000) })
    if (useCompanion.getState().version) return reach(url.href, headers)
    // Danbooru is the one site that lets web pages read it.
    if (url.host === 'danbooru.donmai.us') try { return await fetch(url, { signal: AbortSignal.timeout(12_000) }) } catch { /* challenged by Cloudflare */ }
    throw new HttpError(428, NEEDS_COMPANION)
  })
  up.setKeeper({
    get: k => { try { return JSON.parse(localStorage.getItem(`voidsync-feed-${k}`) ?? 'null') } catch { return null } },
    set: (k, v) => { try { localStorage.setItem(`voidsync-feed-${k}`, JSON.stringify(v)) } catch { /* full or private */ } },
  })
  const feeds = sources.createFeeds()
  const page = { send: (raw: string) => { const e = JSON.parse(raw); handlers.get(e.feed)?.forEach(fn => fn(e.page)) } }
  const watcher = new Watcher(feeds)
  watch = () => watcher.set(page, document.hidden || !navigator.onLine ? [] : [...handlers.keys()])
  document.addEventListener('visibilitychange', () => watch())
  addEventListener('online', () => watch()); addEventListener('offline', () => watch())
  watch()
  return { feeds, keys, reset: up.forget, watcher: watcher as Watcher, danbooru, gelbooru, pixiv, pinterest, streams, looks }
}

const handlers = new Map<string, Set<(p: Page<any>) => void>>()
let watch = () => {}
let soon = 0
const rewatch = () => { clearTimeout(soon); soon = window.setTimeout(() => watch(), 50) }

export function watchFeed(address: string, fn: (p: Page<any>) => void) {
  if (onServer()) return watchServerFeed(address, fn)
  const set = handlers.get(address) ?? new Set()
  handlers.set(address, set.add(fn))
  void local().then(rewatch)
  return () => {
    set.delete(fn)
    if (!set.size && handlers.get(address) === set) handlers.delete(address)
    rewatch()
  }
}
export async function loadFeed<T>(address: string): Promise<Page<T>> {
  if (onServer()) return get<Page<T>>(`/feed/${address}`)
  const feed = (await local()).feeds(address)
  if (!feed) throw new HttpError(404, 'There’s no feed with that name.')
  return await feed.load() as Page<T>
}

/** Called when keys change or the companion comes or goes. */
export async function sourcesChanged(set: (keys: Awaited<ReturnType<typeof start>>['keys']) => void) {
  const s = await local()
  set(s.keys)
  s.reset()
  useEpoch.setState(e => ({ n: e.n + 1 }))
}
useCompanion.subscribe((c, p) => { if (c.version !== p.version && useSession.getState().me && !onServer()) void sourcesChanged(() => {}) })

// A block was found or lifted: what failed before loads anew.
useBlocked.subscribe(() => { if (useSession.getState().me && !onServer()) void sourcesChanged(() => {}) })

export const findTags = async (q: string, site: 'danbooru' | 'gelbooru') => (onServer() ? get<{ value: string; count: number; kind: string; also?: string }[]>(`/${site}/tags?q=${encodeURIComponent(q)}`)
  : (await local())[site].autocomplete(q.trim().toLowerCase().replace(/ /g, '_')))
export const pixivArtist = async (id: string) => (onServer() ? (await get<{ name: string }>(`/pixiv/artist/${id}`)).name : (await local()).pixiv.artistName(id))
/** What a character looks like. */
export const looksOf = async (who: Who): Promise<Traits | null> => {
  if (!onServer()) return (await local()).looks(who)
  const q = new URLSearchParams({ name: who.name, ...(who.first && { first: who.first }) }); for (const s of who.series) q.append('series', s); for (const o of who.others.slice(0, 5)) q.append('others', o)
  return get(`/danbooru/looks?${q}`)
}
/** Whether there is such a board or profile, and what it's called. */
export const pinboard = async (place: string) => (onServer() ? get<import('../../../sources/pinterest.ts').Found>(`/pinterest/find?place=${encodeURIComponent(place)}`) : (await local()).pinterest.find(place))
export const boardOfPin = async (id: string) => (onServer() ? (await get<{ place: string }>(`/pinterest/pin/${id}`)).place : (await local()).pinterest.boardOf(id))
export const youtubeChannel = async (handle: string) => (onServer() ? get<{ id: string; name: string }>(`/youtube/channel/${encodeURIComponent(handle)}`)
  : (await local()).streams.resolveChannel(handle))
