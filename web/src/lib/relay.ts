/**
 * Some countries and providers block sites such as Danbooru. When the companion can't get through but
 * the VoidSync server can, the site is loaded through the server for a while. Everyone else stays direct.
 */
import { create } from 'zustand'
import { useSession } from '../state/session.ts'
import { toast } from '../state/ui.ts'
import { useCompanion, viaCompanion } from './companion.ts'

export type Site = 'Danbooru' | 'Pixiv'
const HOSTS: Record<string, Site> = { 'danbooru.donmai.us': 'Danbooru', 'cdn.donmai.us': 'Danbooru', 'www.pixiv.net': 'Pixiv', 'i.pximg.net': 'Pixiv' }
/** After this, the direct way gets another chance. People travel, and blocks end. */
const FOR = 12 * 3600_000
/** A blocked connection often says nothing at all. Then the server is asked as well. */
const PATIENCE = 6000
const KEY = 'voidsync-blocked'

type Blocked = Partial<Record<Site, number>>
const saved = (): Blocked => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') } catch { return {} } }
/** Blocked sites, and until when that's assumed. */
export const useBlocked = create<Blocked>(saved)
useBlocked.subscribe(s => { try { localStorage.setItem(KEY, JSON.stringify(s)) } catch { /* private mode */ } })
const siteOf = (url: string): Site | undefined => HOSTS[new URL(url).host]
export const relayed = (url: string) => {
  const site = url.startsWith('https:') ? siteOf(url) : undefined
  return !!site && useSession.getState().features.relay && !!useCompanion.getState().version && (useBlocked.getState()[site] ?? 0) > Date.now()
}
/** Pictures the server passes on, see `imageOf` in server/relay.ts. */
export const relaysPicture = (url: string) => useSession.getState().features.relay && /^https:\/\/(cdn\.donmai\.us|i\.pximg\.net|i\.pinimg\.com|img\d\.gelbooru\.com)\/.+\.(jpe?g|png|gif|webp|avif)$/i.test(url)
/** Pinterest shows its pictures everywhere, but a page only gets one as a file through the server. No companion knows it. */
export const onlyRelayed = (url: string) => relaysPicture(url) && url.startsWith('https://i.pinimg.com/')
export function relayUrl(url: string) {
  const u = new URL(url)
  // Your key is for the site alone.
  for (const k of ['login', 'api_key']) u.searchParams.delete(k)
  return `/api/relay?u=${encodeURIComponent(u.href)}`
}
const viaServer = (url: string) => fetch(relayUrl(url), { signal: AbortSignal.timeout(25_000) })
export const tryDirect = (site: Site) => useBlocked.setState({ [site]: 0 })

const misses = new Map<string, number>()
function missed(url: string) {
  const { host } = new URL(url), n = (misses.get(host) ?? 0) + 1, site = HOSTS[host]
  misses.set(host, n)
  // Twice in a row, and the server got through both times: that's no hiccup.
  if (n < 2 || relayed(url)) return
  misses.delete(host)
  useBlocked.setState({ [site]: Date.now() + FOR })
  toast(`${site} seems to be blocked from your connection. It now loads through your VoidSync server.`)
}
/** Answers that come from a block rather than from the site: refused, "unavailable for legal reasons", or a page instead of data. */
const blockPage = (res: Response) => [403, 415, 451].includes(res.status) || (res.ok && (res.headers.get('content-type') ?? '').startsWith('text/html'))
const noConnection = (e: Error) => /fetch|network|timed? ?out|answer/i.test(e.message)

/** Loads from a site through the companion, or through the server where the site is blocked. */
export async function reach(url: string, headers?: Record<string, string>): Promise<Response> {
  if (relayed(url)) return viaServer(url)
  const direct = viaCompanion(url, headers)
  if (!siteOf(url) || !useSession.getState().features.relay) return direct
  const { host } = new URL(url)
  const outcome = direct.then(res => ({ res, bad: blockPage(res) }), (error: Error) => ({ error, bad: noConnection(error) }))
  const first = await Promise.race([outcome, new Promise<null>(r => setTimeout(r, PATIENCE, null))])
  if (first && !first.bad) { misses.delete(host); return direct }
  if (!navigator.onLine) return direct
  const other = viaServer(url).catch(() => null)
  // Still silent: whoever answers first.
  const res = first ? await other : await Promise.race([other, outcome.then(o => (o.bad ? other : null))])
  if (!res?.ok) return direct
  missed(url)
  return res
}
