/** Links the Pinterest app shares are short ones, and browsers don't let a page see where those lead. This only looks that up, at one fixed address, and never goes there. */
import { Router } from 'express'
import { z } from 'zod'
import { UA } from '../sources/upstream.ts'
import { HttpError, parse, rateLimiter } from './http.ts'

export function pinterest() {
  const r = Router(), limit = rateLimiter(30, 60_000, 'That’s a lot at once. It goes on in a minute.')
  r.get('/pinterest/link/:code', async (req, res) => {
    const code = parse(z.string().regex(/^\w{4,20}$/, 'That isn’t a link from Pinterest.'), req.params.code)
    limit(String(req.user.id))
    const answer = await fetch(`https://api.pinterest.com/url_shortener/${code}/redirect/`, { redirect: 'manual', headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(12_000) }).catch(() => { throw new HttpError(502, 'Can’t reach Pinterest right now.') })
    await answer.body?.cancel()
    const to = answer.headers.get('location') ?? '', url = URL.canParse(to) ? new URL(to) : null
    if (!url || !/^(www\.)?pinterest\.com$/.test(url.hostname) || url.pathname.length < 2) throw new HttpError(404, 'This link doesn’t lead anywhere anymore.')
    // Without who shared it.
    res.json({ url: `https://www.pinterest.com${url.pathname}` })
  })
  return r
}
