/** Watchlists: which shows someone plans, watches and has finished. Friends only learn how far someone is, and only with `progress` on. */
import { Router } from 'express'
import { z } from 'zod'
import type { DB } from './db.ts'
import { HttpError, parse, rateLimiter } from './http.ts'
import { friendIds, type Hub } from './hub.ts'
import { idOf } from './joint.ts'
import type { FriendWatched, Watched } from '../shared/types.ts'

const MAX = 2000
export function watchlist(db: DB, hub: Hub) {
  const r = Router(), limit = rateLimiter(300, 60_000, 'That’s a lot of changes at once. Wait a moment and try again.')
  const toItem = (w: any): Watched => ({ id: w.id, title: w.title, cover: w.cover, total: w.total, state: w.state, episode: w.episode, at: w.at })
  const tell = (me: { id: number; progress: boolean }, id: number, item: Watched | null) => {
    hub.send([me.id], { t: 'watched', id, item })
    // Friends without that show aren't told that it's on this person's list.
    const friends = me.progress ? friendIds(db, me.id) : []
    if (friends.length) hub.send((db.prepare(`SELECT user_id id FROM watched WHERE id = ? AND user_id IN (${friends.map(() => '?').join()})`).all(id, ...friends) as any[]).map(w => w.id as number), { t: 'friend-watched', user: me.id, show: id, at: item && { user: me.id, show: id, episode: item.episode, state: item.state } })
  }
  r.get('/watchlist', (req, res) => {
    const me = req.user.id, friends = friendIds(db, me)
    res.json({
      items: (db.prepare('SELECT * FROM watched WHERE user_id = ? ORDER BY at DESC').all(me) as any[]).map(toItem),
      // Only shows that are on both lists.
      friends: friends.length ? (db.prepare(`SELECT w.user_id user, w.id show, w.episode, w.state FROM watched w JOIN users u ON u.id = w.user_id AND u.progress = 1 WHERE w.user_id IN (${friends.map(() => '?').join()}) AND w.id IN (SELECT id FROM watched WHERE user_id = ?)`).all(...friends, me) as unknown as FriendWatched[]) : [],
    })
  })
  r.put('/watchlist/:id', (req, res) => {
    const id = idOf(req.params.id), me = req.user.id, w = parse(z.object({
      title: z.string().trim().min(1).max(200), cover: z.string().max(300).regex(/^(https:\/\/s4\.anilist\.co\/[^\s"'\\]*|\/api\/demo\/art\/[^\s"'\\]*)?$/),
      total: z.number().int().min(1).max(10_000).nullable(), state: z.enum(['watching', 'planned', 'finished']), episode: z.number().int().min(0).max(10_000),
    }), req.body)
    limit(String(me))
    if (!db.prepare('SELECT 1 FROM watched WHERE user_id = ? AND id = ?').get(me, id) && (db.prepare('SELECT count(*) n FROM watched WHERE user_id = ?').get(me) as any).n >= MAX) throw new HttpError(400, `A watchlist holds up to ${MAX} shows.`)
    const item = toItem(db.prepare(`INSERT INTO watched VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET title = excluded.title, cover = excluded.cover, total = excluded.total, state = excluded.state, episode = excluded.episode, at = excluded.at RETURNING *`)
      .get(me, id, w.title, w.cover, w.total, w.state, w.total ? Math.min(w.episode, w.total) : w.episode, Date.now()))
    tell(req.user, id, item)
    res.json(item)
  })
  r.delete('/watchlist/:id', (req, res) => {
    const id = idOf(req.params.id)
    db.prepare('DELETE FROM watched WHERE user_id = ? AND id = ?').run(req.user.id, id)
    tell(req.user, id, null)
    res.status(204).end()
  })
  return r
}
