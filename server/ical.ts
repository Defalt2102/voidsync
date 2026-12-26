/**
 * Calendars from Google, Apple and Outlook. None of them lets a web page read its files, so this fetches them for whoever has the address.
 * Such an address is as good as a password: it's sent in the body, never logged, and only its fingerprint is kept with the copy in memory.
 */
import { createHash } from 'node:crypto'
import { Router } from 'express'
import { z } from 'zod'
import { calendarAt } from '../shared/calendars.ts'
import { HttpError, parse, rateLimiter } from './http.ts'

const FRESH = 4 * 60_000, MOST = 200, BIG = 6_000_000
const NAME = { gcal: 'Google', applecal: 'iCloud', outlookcal: 'Outlook' }

async function load(url: string, name: string, go: typeof fetch): Promise<string> {
  let res: Response
  // Never led on to anywhere else.
  try { res = await go(url, { redirect: 'manual', headers: { Accept: 'text/calendar', 'User-Agent': 'VoidSync/1.0 (self-hosted dashboard)' }, signal: AbortSignal.timeout(20_000) }) } catch { throw new HttpError(502, `Can’t reach ${name} right now.`) }
  if (!res.ok) { void res.body?.cancel(); throw new HttpError(res.status === 429 || res.status >= 500 ? 502 : 404, res.status === 429 || res.status >= 500 ? `${name} doesn’t answer right now. It goes on by itself.` : `${name} doesn’t know this address anymore. Copy it again from your calendar’s settings.`) }
  let size = 0
  const parts: Uint8Array[] = []
  try { for await (const p of res.body as any as AsyncIterable<Uint8Array>) { if ((size += p.length) > BIG) throw new HttpError(400, 'This calendar is too large.'); parts.push(p) } } catch (e) { throw e instanceof HttpError ? e : new HttpError(502, `Can’t reach ${name} right now.`) }
  const text = Buffer.concat(parts).toString('utf8')
  if (!/^\uFEFF?\s*BEGIN:VCALENDAR/i.test(text)) throw new HttpError(404, `${name} doesn’t show a calendar at this address.`)
  return text
}
export function calendars(go: typeof fetch = fetch) {
  const r = Router(), recent = new Map<string, { at: number; text: Promise<string> }>(), limit = rateLimiter(90, 60_000, 'That’s a lot of calendars at once. It goes on in a minute.')
  r.post('/ical', async (req, res) => {
    const place = calendarAt(parse(z.object({ url: z.string().max(1000) }), req.body).url)
    if (!place) throw new HttpError(400, 'This isn’t the address of a Google, Apple or Outlook calendar.')
    limit(String(req.user.id))
    const key = createHash('sha256').update(place.url).digest('base64url')
    let hit = recent.get(key)
    if (!hit || Date.now() - hit.at > FRESH) {
      const mine = hit = { at: Date.now(), text: load(place.url, NAME[place.kind], go) }
      recent.delete(key); recent.set(key, mine)
      mine.text.catch(() => { if (recent.get(key) === mine) recent.delete(key) })
      if (recent.size > MOST) recent.delete(recent.keys().next().value!)
    }
    res.set({ 'Content-Type': 'text/calendar; charset=utf-8', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' }).end(await hit.text)
  })
  return r
}
