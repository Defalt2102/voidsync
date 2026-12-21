import type { NextFunction, Request, Response } from 'express'
import type { ZodType } from 'zod'
import type { Me } from '../shared/types.ts'

declare global {
  namespace Express {
    interface Request { user: Me; sessionHash: string }
  }
}

/** An error whose message is safe and useful to show to the user. */
export class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export function parse<T>(schema: ZodType<T>, input: unknown): T {
  const r = schema.safeParse(input)
  if (r.success) return r.data
  throw new HttpError(400, r.error.issues[0]?.message ?? 'That request is not valid.')
}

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

export function csrfGuard(req: Request, _res: Response, next: NextFunction) {
  const safe = req.method === 'GET' || req.method === 'HEAD'
  if (!safe && !sameOrigin(req.headers.origin, req.headers.host)) throw new HttpError(403, 'Cross-site request refused.')
  next()
}
