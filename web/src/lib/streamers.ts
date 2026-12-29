/**
 * The banner and picture of a channel on Twitch, for what friends watched there. Asked from the browser: api.ivr.fi, a public
 * directory of Twitch's channels, gets the channel's name and nothing else. Where that fails, the companion reads the picture off Twitch's own page.
 */
import { useEffect, useState } from 'react'
import { shades, toLch, vivid } from './colour.ts'
import { useCompanion, viaCompanion } from './companion.ts'

export interface Streamer { banner: string | null; avatar: string | null }
const KEY = 'voidsync-streamers', KEEP = 3 * 86_400_000, MOST = 200, NOT_CHANNELS = new Set(['directory', 'videos', 'search', 'settings', 'downloads', 'p', 'jobs', 'turbo', 'store'])
/** Only pictures Twitch itself hosts. */
const ours = (u: unknown) => (typeof u === 'string' && /^https:\/\/static-cdn\.jtvnw\.net\/[\w./-]+$/.test(u) ? u : null)

/** Whose channel an address is. Nothing for clips and past streams, which don't say. */
export function streamerIn(url?: string): string | null {
  const name = url?.match(/^https?:\/\/(?:(?:www|m)\.)?twitch\.tv\/(\w{2,25})\/?(?:[?#].*)?$/i)?.[1].toLowerCase()
  return name && !NOT_CHANNELS.has(name) ? name : null
}
/** What the directory says about several of them. Those it doesn't know are left out. */
export const readStreamers = (raw: unknown): Record<string, Streamer> => Object.fromEntries((Array.isArray(raw) ? raw : []).filter(x => typeof x?.login === 'string').map(x => [x.login.toLowerCase(), { banner: ours(x.banner), avatar: ours(x.logo) }]))

type Kept = Record<string, Streamer & { at: number }>
let kept: Kept | null = null
const load = () => { if (!kept) { try { kept = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Kept } catch { kept = {} } } return kept }
function keep(name: string, s: Streamer) {
  const all = load(); all[name] = { ...s, at: Date.now() }
  kept = Object.fromEntries(Object.entries(all).sort((a, b) => b[1].at - a[1].at).slice(0, MOST))
  try { localStorage.setItem(KEY, JSON.stringify(kept)) } catch { /* private mode */ }
}

async function fromTwitch(name: string): Promise<Streamer | null> {
  if (!useCompanion.getState().version) return null
  const page = await (await viaCompanion(`https://www.twitch.tv/${name}`)).text(), tag = page.match(/<meta[^>]+property="og:image"[^>]*>/)?.[0]
  const avatar = ours(tag?.match(/content="([^"]+)"/)?.[1])
  // While someone's live, it's a picture of the stream, which is old in a minute.
  return avatar && /jtv_user_pictures/.test(avatar) ? { banner: null, avatar } : null
}
/** Everyone who's asked for in the same moment goes into one request. */
let batch: Map<string, ((s: Streamer | null) => void)[]> | null = null
function ask(name: string): Promise<Streamer | null> {
  return new Promise(done => {
    if (!batch) { batch = new Map(); setTimeout(() => { const b = batch!; batch = null; void run(b) }, 80) }
    batch.set(name, [...(batch.get(name) ?? []), done])
  })
}
async function run(b: NonNullable<typeof batch>) {
  const names = [...b.keys()]
  for (let i = 0; i < names.length; i += 40) {
    const some = names.slice(i, i + 40)
    const found = await fetch(`https://api.ivr.fi/v2/twitch/user?login=${some.join(',')}`, { referrerPolicy: 'no-referrer', credentials: 'omit' }).then(async r => (r.ok ? readStreamers(await r.json()) : {}), () => ({} as Record<string, Streamer>)).catch(() => ({} as Record<string, Streamer>))
    await Promise.all(some.map(async n => {
      const s = found[n] ?? await fromTwitch(n).catch(() => null)
      if (s) keep(n, s)
      for (const done of b.get(n)!) done(s)
    }))
  }
}
const asking = new Map<string, Promise<Streamer | null>>()
export function useStreamer(name: string | null): Streamer | null {
  const [s, set] = useState<Streamer | null>(() => (name && load()[name]) || null)
  useEffect(() => {
    if (!name) return set(null)
    const had = load()[name]
    set(had ?? null)
    if (had && Date.now() - had.at < KEEP) return
    let here = true
    // Nobody is asked about twice while the page is open.
    if (!asking.has(name)) asking.set(name, ask(name))
    void asking.get(name)!.then(x => { if (here && x) set(x) })
    return () => { here = false }
  }, [name])
  return s
}

const blends = new Map<string, Promise<string | null>>()
/** A gradient out of a picture's own colours. Null if its site doesn't let it be read. */
export function blendOf(src: string): Promise<string | null> {
  if (!blends.has(src)) blends.set(src, new Promise(done => {
    const img = new Image()
    img.crossOrigin = 'anonymous'; img.referrerPolicy = 'no-referrer'
    img.onerror = () => done(null)
    img.onload = () => {
      try {
        const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!
        c.width = c.height = 64; g.drawImage(img, 0, 0, 64, 64)
        const all = shades(g.getImageData(0, 0, 64, 64).data, 4), main = vivid(all)
        if (!all.length) return done(null)
        // The strongest colour first, then what else there's most of.
        const rest = all.map(s => toLch(s.hex)).filter(l => !main || Math.abs(l.h - main.h) > 1 || Math.abs(l.l - main.l) > 0.02), list = [...(main ? [main] : []), ...rest].slice(0, 3)
        done(`linear-gradient(120deg, ${[...list, ...(list.length < 2 ? [{ ...list[0], l: list[0].l * 0.6 }] : [])].map(l => `oklch(${l.l.toFixed(3)} ${l.c.toFixed(3)} ${Math.round(l.h)})`).join(', ')})`)
      } catch { done(null) }
    }
    img.src = src
  }))
  return blends.get(src)!
}
