/** Videos from Danbooru and Gelbooru: every way to one, best first. */
import { useCompanion } from './companion.ts'
import { onServer } from './feeds.ts'
import { relayed, relayUrl } from './relay.ts'
import { worker } from './worker.ts'
import { copyOnServer } from './remoteImage.ts'

let helper: Promise<boolean> | undefined
/** Needs public/sw.js. Browsers offer that on https and localhost only, and Firefox plays nothing that comes this way. */
const helped = () => (helper ??= (async () => {
  const sw = navigator.serviceWorker
  if (!sw || /Firefox\//.test(navigator.userAgent)) return false
  const mine = await worker()
  if (!mine) return false
  if (!sw.controller) await Promise.race([new Promise(ok => { sw.addEventListener('controllerchange', ok, { once: true }); mine.active?.postMessage('claim') }), new Promise(ok => setTimeout(ok, 4000))])
  return !!sw.controller
})().catch(() => false).then(on => { if (!on) helper = undefined; return on }))

/** Danbooru lets the page load the whole file. It only starts once it's all there. */
export async function wholeClip(url: string, signal?: AbortSignal): Promise<Blob> {
  const res = await fetch(url, { signal, referrerPolicy: 'no-referrer' })
  if (!res.ok || !/^video\//.test(res.headers.get('content-type') ?? '')) throw new Error('This video couldn’t be loaded.')
  return res.blob()
}
export const readable = (url: string) => !url.startsWith('https:') || onServer() || relayed(url) || (!!useCompanion.getState().version && url.startsWith('https://cdn.donmai.us/'))

/** An address to play, or null when that way isn't open. */
export type Way = (signal: AbortSignal) => Promise<string | null>
export function waysTo(url: string): Way[] {
  if (!url.startsWith('https:')) return [async () => url]
  const companion = !!useCompanion.getState().version
  return [
    ...(relayed(url) ? [async () => relayUrl(url)] : []),
    ...(companion ? [async () => ((await helped()) ? url : null)] : []),
    ...(onServer() ? [async () => copyOnServer(url)!] : []),
    ...(companion && url.startsWith('https://cdn.donmai.us/') ? [async (s: AbortSignal) => URL.createObjectURL(await wholeClip(url, s))] : []),
  ]
}
/** The file itself, to save it. */
export const clip = async (url: string) => {
  if (!url.startsWith('https:') || onServer() || relayed(url)) return wholeClip(!url.startsWith('https:') ? url : relayed(url) ? relayUrl(url) : copyOnServer(url)!)
  return wholeClip(url)
}
