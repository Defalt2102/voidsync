import type { NextFunction, Request, Response } from 'express'
import { HttpError, parse } from '../shared/error.ts'
import type { Me } from '../shared/types.ts'

declare global {
  namespace Express {
    interface Request { user: Me; sessionHash: string }
  }
}

export { HttpError, parse }

export function rateLimiter(max: number, windowMs: number, message: string) {
  const hits = new Map<string, { n: number; reset: number }>()
  return (key: string) => {
    const now = Date.now()
    if (hits.size > 5000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k)
    let h = hits.get(key)
    if (!h || h.reset < now) hits.set(key, (h = { n: 0, reset: now + windowMs }))
    if (++h.n > max) throw new HttpError(429, message)
  }
}

/** True when a browser request comes from our own pages. Non-browser clients send no Origin. */
export function sameOrigin(origin: string | undefined, host: string | undefined) {
  if (!origin) return true
  try { return new URL(origin).host === host } catch { return false }
}

/** Where VoidSync's page lives while it's open inside Discord, see discordroom.ts: Discord's proxy, at an address only this application has. */
export const insideDiscord = (origin: string | undefined) => !!process.env.DISCORD_CLIENT_ID && origin === `https://${process.env.DISCORD_CLIENT_ID}.discordsays.com`
/** One of our own pages, on this server or inside Discord. */
export const ownPage = (origin: string | undefined, host: string | undefined) => sameOrigin(origin, host) || insideDiscord(origin)

export function csrfGuard(req: Request, _res: Response, next: NextFunction) {
  const safe = req.method === 'GET' || req.method === 'HEAD'
  if (!safe && !ownPage(req.headers.origin, req.headers.host)) throw new HttpError(403, 'Cross-site request refused.')
  next()
}
