/** Watchlists: which shows someone plans, watches and has finished. Friends only learn how far someone is, and only with `progress` on. */
import { Router } from 'express'
import { z } from 'zod'
import { tx, type DB } from './db.ts'
import { HttpError, parse, rateLimiter } from './http.ts'
import { AGAIN } from './activity.ts'
import { friendIds, type Hub } from './hub.ts'
import { idOf } from './joint.ts'
import type { FriendWatched, Watched } from '../shared/types.ts'

const MAX = 2000
const one = z.object({
  title: z.string().trim().min(1).max(200), cover: z.string().max(300).regex(/^(https:\/\/s4\.anilist\.co\/[^\s"'\\]*|\/api\/demo\/art\/[^\s"'\\]*)?$/),
  total: z.number().int().min(1).max(10_000).nullable(), state: z.enum(['watching', 'planned', 'finished']), episode: z.number().int().min(0).max(10_000),
})
export function watchlist(db: DB, hub: Hub) {
  const r = Router(), limit = rateLimiter(300, 60_000, 'That’s a lot of changes at once. Wait a moment and try again.')
  const limitMany = rateLimiter(60, 3600_000, 'That’s a lot of imports at once. Try again in an hour.')
  const toItem = (w: any): Watched => ({ id: w.id, title: w.title, cover: w.cover, total: w.total, state: w.state, episode: w.episode, at: w.at })
  const tell = (me: { id: number; progress: boolean }, id: number, item: Watched | null) => {
    hub.send([me.id], { t: 'watched', id, item })
    // Friends without that show aren't told that it's on this person's list.
    const friends = me.progress ? friendIds(db, me.id) : []
    if (friends.length) hub.send((db.prepare(`SELECT user_id id FROM watched WHERE id = ? AND user_id IN (${friends.map(() => '?').join()})`).all(id, ...friends) as any[]).map(w => w.id as number), { t: 'friend-watched', user: me.id, show: id, at: item && { user: me.id, show: id, episode: item.episode, state: item.state } })
  }
  /** For friend activity. Only what's changed by hand: an import from MyAnimeList would bury everything else. */
  const did = (me: number, old: Pick<Watched, 'state' | 'episode'> | undefined, w: Watched) => {
    const done = w.state === 'finished' && old?.state !== 'finished', started = w.state === 'watching' && !w.episode && old?.state !== 'watching'
    if (done || started || w.episode > (old?.episode ?? 0)) hub.did(me, 'anime', String(w.id), { title: w.title, cover: w.cover, total: w.total, state: w.state, episode: w.episode })
    // Taken back, as after a slip: what was just told about it no longer holds.
    else if (old && (w.episode < old.episode || (old.state === 'finished' && w.state !== 'finished'))) hub.undid(me, 'anime', String(w.id), Date.now() - AGAIN)
  }
  r.get('/watchlist', (req, res) => {
    const me = req.user.id, friends = friendIds(db, me)
    res.json({
      items: (db.prepare('SELECT * FROM watched WHERE user_id = ? ORDER BY at DESC').all(me) as any[]).map(toItem),
      // Only shows that are on both lists.
      friends: friends.length ? (db.prepare(`SELECT w.user_id user, w.id show, w.episode, w.state FROM watched w JOIN users u ON u.id = w.user_id AND u.progress = 1 WHERE w.user_id IN (${friends.map(() => '?').join()}) AND w.id IN (SELECT id FROM watched WHERE user_id = ?)`).all(...friends, me) as unknown as FriendWatched[]) : [],
    })
  })
  /** Many at once, from another site. Tabs load the list once instead of hearing about each. */
  r.post('/watchlist/import', (req, res) => {
    const me = req.user.id, { items } = parse(z.object({ items: z.array(one.extend({ id: z.number().int().positive(), at: z.number().int().min(0) })).min(1).max(200) }), req.body)
    limitMany(String(me))
    const put = db.prepare('INSERT INTO watched VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET title = excluded.title, cover = excluded.cover, total = excluded.total, state = excluded.state, episode = excluded.episode, at = excluded.at')
    tx(db, () => {
      for (const w of items) put.run(me, w.id, w.title, w.cover, w.total, w.state, w.total ? Math.min(w.episode, w.total) : w.episode, Math.min(w.at, Date.now()))
      if ((db.prepare('SELECT count(*) n FROM watched WHERE user_id = ?').get(me) as any).n > MAX) throw new HttpError(400, `A watchlist holds up to ${MAX} shows.`)
    })
    hub.send([me], { t: 'watchlist' })
    const friends = req.user.progress ? friendIds(db, me) : []
    if (friends.length) for (const f of db.prepare(`SELECT o.user_id, w.id, w.episode, w.state FROM watched o JOIN watched w ON w.id = o.id AND w.user_id = ? WHERE o.user_id IN (${friends.map(() => '?').join()}) AND o.id IN (SELECT value FROM json_each(?))`).all(me, ...friends, JSON.stringify(items.map(i => i.id))) as any[])
      hub.send([f.user_id], { t: 'friend-watched', user: me, show: f.id, at: { user: me, show: f.id, episode: f.episode, state: f.state } })
    res.status(204).end()
  })
  r.put('/watchlist/:id', (req, res) => {
    const id = idOf(req.params.id), me = req.user.id, w = parse(one, req.body)
    limit(String(me))
    const old = db.prepare('SELECT state, episode FROM watched WHERE user_id = ? AND id = ?').get(me, id) as Pick<Watched, 'state' | 'episode'> | undefined
    if (!old && (db.prepare('SELECT count(*) n FROM watched WHERE user_id = ?').get(me) as any).n >= MAX) throw new HttpError(400, `A watchlist holds up to ${MAX} shows.`)
    const item = toItem(db.prepare(`INSERT INTO watched VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET title = excluded.title, cover = excluded.cover, total = excluded.total, state = excluded.state, episode = excluded.episode, at = excluded.at RETURNING *`)
      .get(me, id, w.title, w.cover, w.total, w.state, w.total ? Math.min(w.episode, w.total) : w.episode, Date.now()))
    tell(req.user, id, item)
    did(me, old, item)
    res.json(item)
  })
  r.delete('/watchlist/:id', (req, res) => {
    const id = idOf(req.params.id)
    db.prepare('DELETE FROM watched WHERE user_id = ? AND id = ?').run(req.user.id, id)
    tell(req.user, id, null)
    hub.undid(req.user.id, 'anime', String(id))
    res.status(204).end()
  })
  return r
}
