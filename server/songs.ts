/**
 * Finding songs by name for people without the companion, with a YouTube key an admin entered. Nobody else sees the key.
 * YouTube allows about 100 searches a day with one, so answers are kept for a week and everyone gets a fair share.
 */
import { Router } from 'express'
import { z } from 'zod'
import type { DB } from './db.ts'
import { HttpError, parse, rateLimiter } from './http.ts'
import type { Song } from '../shared/types.ts'

const KEPT = 7 * 864e5, MOST = 2000
/** What YouTube calls a length: PT1H2M3S. */
const seconds = (s: unknown) => { const m = /^P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(String(s)); return m ? (+(m[1] ?? 0) * 24 + +(m[2] ?? 0)) * 3600 + +(m[3] ?? 0) * 60 + +(m[4] ?? 0) : 0 }
const plain = (s: unknown) => String(s ?? '').replace(/&(amp|quot|#39|lt|gt);/g, (_, e) => ({ amp: '&', quot: '"', '#39': '’', lt: '<', gt: '>' })[e as string]!)

export function songs(db: DB, key: () => string | null, home = 'https://www.googleapis.com/youtube/v3') {
  const r = Router(), perHour = rateLimiter(20, 3600_000, 'That’s a lot of searches. Try again in an hour, or paste links.')
  /** Until when YouTube has had enough of us. */
  let spent = 0
  const known = new Map<string, { at: number; songs: Song[] }>()
  async function ask(path: string, q: Record<string, string>) {
    const res = await fetch(`${home}/${path}?${new URLSearchParams({ ...q, key: key()! })}`, { signal: AbortSignal.timeout(10_000), redirect: 'error' }).catch(() => { throw new HttpError(502, 'YouTube can’t be reached right now.') })
    const b = await res.json().catch(() => null) as any
    if (res.ok) return b
    const why = b?.error?.errors?.[0]?.reason ?? ''
    if (/quota|rateLimit/i.test(why)) { spent = Date.now() + 3600_000; throw new HttpError(429, 'Today’s searches are used up. Paste a link instead.') }
    throw new HttpError(502, res.status === 400 || res.status === 403 ? 'YouTube doesn’t accept this server’s key.' : 'YouTube didn’t answer as expected.')
  }
  async function find(q: string): Promise<Song[]> {
    const list = (await ask('search', { part: 'snippet', type: 'video', videoEmbeddable: 'true', maxResults: '15', q }))?.items ?? []
    const ids = list.map((i: any) => i.id?.videoId).filter((id: unknown) => /^[\w-]{11}$/.test(String(id)))
    if (!ids.length) return []
    const more = new Map((((await ask('videos', { part: 'contentDetails', id: ids.join() }))?.items ?? []) as any[]).map(v => [v.id, seconds(v.contentDetails?.duration)]))
    return list.filter((i: any) => ids.includes(i.id?.videoId)).map((i: any) => ({ id: i.id.videoId, title: plain(i.snippet?.title).slice(0, 200), by: plain(i.snippet?.channelTitle).slice(0, 100), s: more.get(i.id.videoId) ?? 0 }))
  }
  r.get('/songs', async (req, res) => {
    const q = parse(z.string().trim().min(2).max(200), req.query.q), k = q.toLowerCase().replace(/\s+/g, ' '), old = known.get(k)
    if (!key()) throw new HttpError(404, 'Searching isn’t set up on this server.')
    if (old && Date.now() - old.at < KEPT) return void res.json(old.songs)
    if (Date.now() < spent) throw new HttpError(429, 'Today’s searches are used up. Paste a link instead.')
    perHour(String(req.user.id))
    const songs = await find(q)
    if (known.size >= MOST) known.delete(known.keys().next().value!)
    known.set(k, { at: Date.now(), songs })
    res.json(songs)
  })
  /** Costs the least there is to ask for. */
  const works = async (k: string) => { const r = await fetch(`${home}/videos?${new URLSearchParams({ part: 'id', id: 'dQw4w9WgXcQ', key: k })}`, { signal: AbortSignal.timeout(10_000), redirect: 'error' }).catch(() => null); return r === null ? null : r.ok }
  return { router: r, works }
}
