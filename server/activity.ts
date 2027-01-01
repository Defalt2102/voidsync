/** What people let their friends see of what they do. Nothing is kept for those who haven't turned it on. */
import { Router } from 'express'
import { z } from 'zod'
import { sharedArt } from './board.ts'
import type { DB } from './db.ts'
import { parse, rateLimiter } from './http.ts'
import { audience } from './circles.ts'
import { friendIds, type Hub } from './hub.ts'
import { findUser, toMe, toUser } from './users.ts'
import type { Activity, Share } from '../shared/types.ts'

const KEEP = 100, SHOW = 150
/** The same thing isn't told twice within this time. */
export const AGAIN = 12 * 3600_000
const kinds = z.array(z.enum(['saved', 'watched', 'finished', 'anime'])).max(4).transform(k => [...new Set(k)])

const entryIn = (db: DB) => (x: any): Activity => ({ id: x.id, user: toUser(findUser(db, x.user_id)), kind: x.kind, at: x.created, ...JSON.parse(x.data) })
/** What someone did, newest first. */
export const entriesOf = (db: DB) => (user: number) => (db.prepare('SELECT * FROM activity WHERE user_id = ? ORDER BY id DESC').all(user) as any[]).map(entryIn(db))
export function activity(db: DB, hub: Hub) {
  const toEntry = entryIn(db)
  const r = Router()
  const limit = rateLimiter(60, 60_000, 'That’s a lot at once. Wait a moment and try again.')
  const shares = (user: number) => String(findUser(db, user)?.shares ?? '').split(',')

  hub.did = (user, kind, key, what) => {
    if (!shares(user).includes(kind)) return
    // Pictures only from the sites the blocks show, as everywhere others see them.
    if (what.art) { const ok = sharedArt.safeParse(what.art); if (!ok.success) return; what = { art: ok.data } }
    const old = db.prepare('SELECT id, data FROM activity WHERE user_id = ? AND kind = ? AND key = ? AND created > ? ORDER BY id DESC').get(user, kind, key, Date.now() - AGAIN) as any
    if (old) {
      if (old.data === JSON.stringify(what)) return
      // The next episode takes the place of the one before, at the top.
      if (kind === 'anime') {
        db.prepare('DELETE FROM activity WHERE id = ?').run(old.id)
        hub.send(friendIds(db, user), { t: 'activity-gone', ids: [old.id] })
      }
      // Its name may only be known now.
      else if (kind !== 'watched') return
      else return hub.send(audience(db, user), { t: 'activity', entry: toEntry(db.prepare('UPDATE activity SET data = ? WHERE id = ? RETURNING *').get(JSON.stringify(what), old.id)) })
    }
    const row = db.prepare('INSERT INTO activity (user_id, kind, key, data, created) VALUES (?, ?, ?, ?, ?) RETURNING *').get(user, kind, key, JSON.stringify(what), Date.now())
    db.prepare('DELETE FROM activity WHERE user_id = ?1 AND id NOT IN (SELECT id FROM activity WHERE user_id = ?1 ORDER BY id DESC LIMIT ?2)').run(user, KEEP)
    hub.send(audience(db, user), { t: 'activity', entry: toEntry(row) })
  }
  hub.undid = (user, kind, key, since = 0) => {
    const gone = db.prepare('DELETE FROM activity WHERE user_id = ? AND kind = ? AND key = ? AND created > ? RETURNING id').all(user, kind, key, since) as any[]
    if (gone.length) hub.send(friendIds(db, user), { t: 'activity-gone', ids: gone.map(g => g.id) })
  }

  r.get('/activity', (req, res) => {
    const from = friendIds(db, req.user.id).filter(f => !findUser(db, f).shares_to || audience(db, f).includes(req.user.id))
    res.json((db.prepare('SELECT * FROM activity WHERE user_id IN (SELECT value FROM json_each(?)) ORDER BY id DESC LIMIT ?').all(JSON.stringify(from), SHOW) as any[]).map(toEntry))
  })
  // What isn't shared any longer is also taken back.
  r.put('/activity/shares', (req, res) => {
    const me = req.user.id, on = parse(z.object({ shares: kinds }), req.body).shares
    const row = db.prepare('UPDATE users SET shares = ? WHERE id = ? RETURNING *').get(on.join(), me)
    const gone = db.prepare('DELETE FROM activity WHERE user_id = ? AND kind NOT IN (SELECT value FROM json_each(?)) RETURNING id').all(me, JSON.stringify(on)) as any[]
    if (gone.length) hub.send(friendIds(db, me), { t: 'activity-gone', ids: gone.map(g => g.id) })
    hub.send([me], { t: 'me', me: toMe(row) })
    res.json(toMe(row))
  })
  // Only the browser knows what's on. It says so after a minute.
  r.post('/activity/watched', (req, res) => {
    const p = parse(z.object({ url: z.string().max(1000).regex(/^https?:\/\/\S+$/i), title: z.string().trim().max(200) }), req.body)
    limit(String(req.user.id))
    hub.did(req.user.id, 'watched' satisfies Share, p.url, p)
    res.status(204).end()
  })
  return r
}
