import { HttpError } from '../shared/error.ts'

export const UA = 'VoidSync/1.0 (self-hosted dashboard)'

/** At most a few parallel requests per site, so long follow lists stay polite. */
const PARALLEL = 5
const lanes = new Map<string, { active: number; queue: (() => void)[] }>()
async function polite<T>(name: string, run: () => Promise<T>): Promise<T> {
  let lane = lanes.get(name)
  if (!lane) lanes.set(name, (lane = { active: 0, queue: [] }))
  if (lane.active >= PARALLEL) await new Promise<void>(r => lane.queue.push(r))
  else lane.active++
  // A finished request hands its slot straight to the next in line.
  try { return await run() } finally { const next = lane.queue.shift(); if (next) next(); else lane.active-- }
}

type Transport = (url: URL, headers: Record<string, string>) => Promise<Response>
let transport: Transport = (url, headers) => fetch(url, { headers: { 'User-Agent': UA, ...headers }, signal: AbortSignal.timeout(12_000) })
/** The browser has its own way to reach other sites. */
export const setTransport = (t: Transport) => { transport = t }

export async function request(name: string, url: string | URL, headers: Record<string, string> = {}) {
  let res: Response
  try {
    res = await polite(name, () => transport(new URL(url), headers))
  } catch (e: any) {
    if (e instanceof HttpError) throw e
    console.warn(`[${name}] ${new URL(url).host}: ${e?.cause?.message ?? e?.message}`)
    throw new HttpError(502, `Can’t reach ${name} right now.`)
  }
  if (res.ok) return res
  // Some sites say why.
  const said = [401, 403, 422].includes(res.status) ? await res.json().then(r => (typeof r?.message === 'string' ? r.message.slice(0, 120) : ''), () => undefined) : void await res.body?.cancel()
  console.warn(`[${name}] HTTP ${res.status} from ${new URL(url).host}`)
  if (res.status === 429) throw new HttpError(503, `${name} is limiting requests right now. It will recover on its own.`)
  if (res.status === 404) throw new HttpError(404, `${name} couldn’t find that.`)
  throw Object.assign(new HttpError(502, `${name} refused the request (HTTP ${res.status}).`), { upstream: res.status, said })
}
export const getJson = async (name: string, url: string | URL, headers?: Record<string, string>): Promise<any> => {
  const res = await request(name, url, { Accept: 'application/json', ...headers })
  try { return await res.json() } catch { throw new HttpError(502, `${name} sent an answer VoidSync can’t read.`) }
}
export const getText = async (name: string, url: string | URL, headers?: Record<string, string>) =>
  (await request(name, url, headers)).text()

interface Entry { at: number; value?: unknown; pending?: Promise<unknown> }
const store = new Map<string, Entry>()
/** A browser asks for itself only, and doesn't need as much. */
const MOST = 'document' in globalThis ? 200 : 600
const STALE_OK = 6 * 3600_000
/** Remembers answers across page loads, for sites that count every request. */
interface Keeper { get: (key: string) => Entry | null; set: (key: string, e: Entry) => void }
let keeper: Keeper | null = null
export const setKeeper = (k: Keeper) => { keeper = k }
export const forget = () => store.clear()

/**
 * Shares one upstream call between everyone asking for the same thing, and
 * serves the last good answer when the upstream is down.
 */
export function cached<T>(key: string, ttlMs: number, load: () => Promise<T>, keep = false): Promise<T> {
  const hit = store.get(key) ?? (keep ? keeper?.get(key) ?? undefined : undefined)
  if (hit?.pending) return hit.pending as Promise<T>
  if (hit && Date.now() - hit.at < ttlMs) return Promise.resolve(hit.value as T)
  const pending = load().then(
    value => {
      store.delete(key)
      store.set(key, { at: Date.now(), value })
      if (keep) keeper?.set(key, { at: Date.now(), value })
      if (store.size > MOST) store.delete(store.keys().next().value!)
      return value
    },
    error => {
      if (hit && Date.now() - hit.at < STALE_OK) {
        store.set(key, hit)
        return hit.value as T
      }
      store.delete(key)
      throw error
    },
  )
  store.set(key, { at: hit?.at ?? 0, value: hit?.value, pending })
  return pending
}

/** Runs one loader per key and keeps what worked. Fails only if everything failed. */
export async function gather<K, T>(keys: K[], load: (key: K) => Promise<T>): Promise<{ results: T[]; failed: K[] }> {
  const settled = await Promise.allSettled(keys.map(load))
  const results = settled.flatMap(s => (s.status === 'fulfilled' ? [s.value] : []))
  if (!results.length && settled.length) throw (settled[0] as PromiseRejectedResult).reason
  return { results, failed: keys.filter((_, i) => settled[i].status === 'rejected') }
}

export const byDate = <T extends { createdAt: string }>(a: T, b: T) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
export const uniqueBy = <T>(items: T[], key: (t: T) => string) => [...new Map(items.map(i => [key(i), i])).values()]
