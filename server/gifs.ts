/** Favourite GIFs. Searching happens in the browser: KLIPY's terms rule out going through a server. */
import { Router } from 'express'
import { z } from 'zod'
import type { DB } from './db.ts'
import { HttpError, parse } from './http.ts'
import type { Hub } from './hub.ts'

/** Only KLIPY's own addresses, so a "GIF" can't be used to track whoever sees it. */
const media = z.string().max(500).regex(/^(https:\/\/([\w-]+\.)*klipy\.com\/|\/api\/demo\/art\/)[^\s"'\\]*$/, 'That isn’t a KLIPY GIF.')
const side = z.number().int().min(1).max(20_000)
export const gif = z.object({ id: z.string().min(1).max(200), title: z.string().max(300), src: media, thumb: media, w: side, h: side })

export function gifs(db: DB, hub: Hub) {
  const r = Router()
  r.get('/gifs', (req, res) => {
    res.json((db.prepare('SELECT data FROM gifs WHERE user_id = ? ORDER BY created DESC').all(req.user.id) as any[]).map(x => JSON.parse(x.data)))
  })
  r.put('/gifs', (req, res) => {
    const g = parse(gif, req.body)
    const { n } = db.prepare('SELECT count(*) n FROM gifs WHERE user_id = ?').get(req.user.id) as any
    if (n >= 1000) throw new HttpError(400, 'You have 1,000 favourite GIFs. Remove some first.')
    db.prepare('INSERT OR IGNORE INTO gifs VALUES (?, ?, ?, ?)').run(req.user.id, g.id, JSON.stringify(g), Date.now())
    hub.send([req.user.id], { t: 'gif', id: g.id, gif: g })
    res.status(204).end()
  })
  r.delete('/gifs/:id', (req, res) => {
    db.prepare('DELETE FROM gifs WHERE user_id = ? AND id = ?').run(req.user.id, req.params.id)
    hub.send([req.user.id], { t: 'gif', id: req.params.id, gif: null })
    res.status(204).end()
  })
  return r
}
