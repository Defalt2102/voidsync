/**
 * Images from Danbooru, Gelbooru and Pixiv. They turn some requests away, so there is a
 * second way: through the companion, or through a server that loads the feeds.
 */
import { useEffect, useState } from 'react'
import { create } from 'zustand'
import { reach, relayed, relaysPicture, relayUrl, useBlocked } from './relay.ts'
import { useCompanion } from './companion.ts'
import { onServer } from './feeds.ts'

const HOSTS = /^https:\/\/(cdn\.donmai\.us|img\d\.gelbooru\.com|i\.pximg\.net)\//
/** Gelbooru has no sample of small pictures. Its thumbnail then has to do. */
export const smaller = (url: string) => { const s = url.replace(/^(https:\/\/img\d\.gelbooru\.com\/)(?:samples\/(.+)\/sample_|images\/(.+)\/(?=\w{32}\.jpg$))/, '$1thumbnails/$2$3/thumbnail_'); return s === url ? undefined : s }
/** Older saves point at the server's copy. */
export const original = (url: string) => { const m = url.match(/^\/api\/(?:(?:pixiv|danbooru|gelbooru)\/image|relay)\?u=(.+)$/); return m ? decodeURIComponent(m[1]) : url }
/** Hosts that refused this browser, and when. For a while, images skip the direct attempt. */
const turned = new Map<string, number>()
const refused = { has: (host: string) => Date.now() - (turned.get(host) ?? -Infinity) < 60_000 }
useCompanion.subscribe((s, p) => { if (s.version !== p.version) { turned.clear(); useWalled.setState({}, true) } })
/**
 * Hosts whose pictures can't be shown without the companion. Danbooru's refuses all pictures
 * inside other sites, unless the request names Danbooru as its origin, which only the companion can do.
 */
export const useWalled = create<Record<string, boolean>>(() => ({}))
const misses = new Map<string, number>()
function missed(host: string) {
  const n = (misses.get(host) ?? 0) + 1
  misses.set(host, n)
  if (n >= 3 && navigator.onLine) useWalled.setState({ [host]: true })
}

/** What the companion fetched, the oldest first. Browsers keep these whole, so there's a limit, and `onError` below fetches one again that was let go. */
const MOST = 48 * 1048576
let held = 0
const copies = new Map<string, { src: string; size: number }>(), loading = new Map<string, Promise<{ src: string; size: number }>>()
function drop(url: string) { const c = copies.get(url)!; copies.delete(url); held -= c.size; URL.revokeObjectURL(c.src) }
/** Nobody looks at the page for a while: what's on it is there already, and the rest can come again. */
let resting = 0
document.addEventListener('visibilitychange', () => { clearTimeout(resting); if (document.hidden) resting = window.setTimeout(() => { const used = new Set([...document.images].map(i => i.src)); for (const [url, c] of [...copies]) if (!used.has(c.src)) drop(url) }, 60_000) })
/** A few at a time, or a wall of pictures would run into limits. */
let free = 6
const line: (() => void)[] = []
async function inTurn<T>(job: () => Promise<T>): Promise<T> {
  if (free) free--; else await new Promise<void>(r => line.push(r))
  try { return await job() } finally { const next = line.shift(); if (next) next(); else free++ }
}
async function fetchCopy(url: string) {
  for (let i = 0; ; i++) {
    const res = await reach(url).catch(() => null)
    if (res?.ok) { const b = await res.blob(); return { src: URL.createObjectURL(b), size: b.size } }
    // One hiccup shouldn't leave a hole in the wall. What's really gone stays gone.
    if (i === 2 || res?.status === 404) throw new Error('refused')
    await new Promise(r => setTimeout(r, 700 * 3 ** i))
  }
}
async function copy(url: string) {
  const known = copies.get(url)
  if (known) { copies.delete(url); copies.set(url, known); return known.src }
  if (!useCompanion.getState().version) throw new Error('refused')
  const got = await (loading.get(url) ?? loading.set(url, inTurn(() => fetchCopy(url)).finally(() => loading.delete(url))).get(url)!)
  // Two pictures may have waited for the same one.
  if (!copies.has(url)) { copies.set(url, got); held += got.size }
  for (const old of copies.keys()) { if (held <= MOST || old === url) break; drop(old) }
  return got.src
}

/**
 * Phones have no companion. What a friend sent then comes through the server once its website refused, and so does what's opened large.
 * Only for those: whole feeds stay with everyone's own connection. That's `sent` below.
 */
const lent = (u: string) => !onServer() && !useCompanion.getState().version && relaysPicture(u)
/** The first address to try. Undefined means it has to be fetched by the companion. */
function first(url: string, sent = false): string | undefined {
  const u = original(url), host = u.match(HOSTS)?.[1]
  if (!host) return u
  if (onServer()) return host === 'i.pximg.net' || refused.has(host) ? second(u) : u
  if (relayed(u) || (sent && refused.has(host) && lent(u))) return relayUrl(u)
  return copies.get(u)?.src ?? (refused.has(host) && useCompanion.getState().version ? undefined : u)
}
export const copyOnServer = (u: string) => second(u)
const second = (u: string) => (onServer() ? `/api/${u.includes('pximg') ? 'pixiv' : u.includes('gelbooru') ? 'gelbooru' : 'danbooru'}/image?u=${encodeURIComponent(u)}` : undefined)
/** Every way to a picture that may not exist, one after the other. Unlike below, a failure says nothing about the site. */
export function waysTo(u: string): (() => Promise<string>)[] {
  // Every size of a pin there is comes directly.
  if (original(u).startsWith('https://i.pinimg.com/')) return [async () => u]
  const now = first(u, true), other = second(u) ?? (lent(u) ? relayUrl(u) : undefined)
  return [...(now ? [async () => now] : []), ...(useCompanion.getState().version && !onServer() && !relayed(u) ? [() => copy(u)] : other && other !== now ? [async () => other] : [])]
}
export const imageUrl = (url: string, sent = false) => first(url, sent) ?? ''

export function useRemoteImage(url: string, sent = false) {
  const companion = useCompanion(s => s.version), blocked = useBlocked(s => (url.includes('donmai') ? s.Danbooru : url.includes('pximg') ? s.Pixiv : 0))
  /** Which way pictures come. A change starts over. */
  const version = companion && `${companion} ${blocked ?? 0}`
  const begin = () => ({ url, version, src: first(url, sent), failed: false })
  const [state, set] = useState(begin)
  const now = state.url === url && state.version === version ? state : begin()
  const fetching = now.src === undefined && !now.failed
  useEffect(() => {
    if (!fetching) return
    let here = true
    copy(original(url)).then(src => { if (here) set({ url, version, src, failed: false }) }, () => { if (here) set({ url, version, src: undefined, failed: true }) })
    return () => { here = false }
  }, [url, version, fetching])
  const onError = () => {
    const small = smaller(original(url))
    if (small && now.src !== first(small) && (onServer() || version)) return set({ url, version, src: first(small), failed: false })
    const u = original(url), host = u.match(HOSTS)?.[1]
    // A copy that was let go to save memory is fetched again.
    if (host && now.src?.startsWith('blob:') && copies.get(u)?.src !== now.src) return set({ url, version, src: undefined, failed: false })
    if (host && sent && now.src === u && lent(u)) { turned.set(host, Date.now()); missed(host); return set({ url, version, src: relayUrl(u), failed: false }) }
    if (!host || now.src !== u || !(onServer() || version)) { if (host && !version && !onServer()) missed(host); return set({ ...now, src: undefined, failed: true }) }
    turned.set(host, Date.now())
    set({ url, version, src: second(u), failed: false })
  }
  return { src: now.src, failed: now.failed, onError }
}
