/**
 * Images from Danbooru and Pixiv. Both turn some requests away, so there is a
 * second way: through the companion, or through a server that loads the feeds.
 */
import { useEffect, useState } from 'react'
import { useCompanion, viaCompanion } from './companion.ts'
import { onServer } from './feeds.ts'

const HOSTS = /^https:\/\/(cdn\.donmai\.us|i\.pximg\.net)\//
/** Older saves point at the server's copy. */
export const original = (url: string) => { const m = url.match(/^\/api\/(?:pixiv|danbooru)\/image\?u=(.+)$/); return m ? decodeURIComponent(m[1]) : url }
/** Hosts that refused this browser. Later images skip the direct attempt. */
const refused = new Set<string>()
useCompanion.subscribe((s, p) => { if (s.version !== p.version) refused.clear() })

const copies = new Map<string, string>()
async function copy(url: string) {
  const known = copies.get(url)
  if (known) return known
  const res = await viaCompanion(url)
  if (!res.ok) throw new Error('refused')
  const src = URL.createObjectURL(await res.blob())
  copies.set(url, src)
  if (copies.size > 250) { const [oldest, old] = copies.entries().next().value!; copies.delete(oldest); URL.revokeObjectURL(old) }
  return src
}

/** The first address to try. Undefined means it has to be fetched by the companion. */
function first(url: string): string | undefined {
  const u = original(url), host = u.match(HOSTS)?.[1]
  if (!host) return u
  if (onServer()) return host === 'i.pximg.net' || refused.has(host) ? second(u) : u
  return copies.get(u) ?? (refused.has(host) && useCompanion.getState().version ? undefined : u)
}
const second = (u: string) => (onServer() ? `/api/${u.includes('pximg') ? 'pixiv' : 'danbooru'}/image?u=${encodeURIComponent(u)}` : undefined)
export const imageUrl = (url: string) => first(url) ?? ''

export function useRemoteImage(url: string) {
  const version = useCompanion(s => s.version)
  const begin = () => ({ url, version, src: first(url), failed: false })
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
    const u = original(url), host = u.match(HOSTS)?.[1]
    if (!host || now.src !== u || !(onServer() || version)) return set({ ...now, src: undefined, failed: true })
    refused.add(host)
    set({ url, version, src: second(u), failed: false })
  }
  return { src: now.src, failed: now.failed, onError }
}
