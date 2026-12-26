/** Circles: friends sorted into lists only their owner knows, and which of those see their activity. */
import { Router } from 'express'
import { z } from 'zod'
import { tx, type DB } from './db.ts'
import { HttpError, parse } from './http.ts'
import { friendIds, type Hub } from './hub.ts'
import { idOf } from './joint.ts'
import { findUser, toMe } from './users.ts'
import type { Activity, Circle } from '../shared/types.ts'

const MAX = 20
/** The friends who see what someone does: all of them, or those in the circles they chose. */
export function audience(db: DB, user: number): number[] {
  const to = findUser(db, user)?.shares_to, friends = friendIds(db, user)
  if (!to) return friends
  const on = new Set((db.prepare('SELECT p.other FROM circle_people p JOIN circles c ON c.id = p.circle_id WHERE c.user_id = ? AND c.id IN (SELECT value FROM json_each(?))').all(user, to) as any[]).map(p => p.other as number))
  return friends.filter(f => on.has(f))
}

export function circles(db: DB, hub: Hub, entries: (user: number) => Activity[]) {
  const r = Router()
  const list = (me: number): Circle[] => (db.prepare('SELECT id, name FROM circles WHERE user_id = ? ORDER BY id').all(me) as any[]).map(c => ({ id: c.id, name: c.name, people: (db.prepare('SELECT other FROM circle_people WHERE circle_id = ?').all(c.id) as any[]).map(p => p.other) }))
  /** Whoever sees less now loses it at once, and whoever sees more gets the latest. */
  function change(me: number, run: () => void) {
    const before = audience(db, me)
    tx(db, run)
    const now = audience(db, me), gone = before.filter(id => !now.includes(id)), come = now.filter(id => !before.includes(id)), all = gone.length + come.length ? entries(me) : []
    if (gone.length && all.length) hub.send(gone, { t: 'activity-gone', ids: all.map(a => a.id) })
    if (come.length) for (const entry of all.slice(0, 20)) hub.send(come, { t: 'activity', entry })
    const circles = list(me)
    hub.send([me], { t: 'circles', circles })
    return circles
  }
  const own = (me: number, id: number) => { if (!db.prepare('SELECT 1 FROM circles WHERE id = ? AND user_id = ?').get(id, me)) throw new HttpError(404, 'That circle is gone.'); return id }
  const name = z.string().trim().min(1, 'Give the circle a name.').max(30, 'Keep the name under 30 characters.')

  r.get('/circles', (req, res) => { res.json(list(req.user.id)) })
  r.post('/circles', (req, res) => {
    const me = req.user.id, p = parse(z.object({ name }), req.body)
    if (list(me).length >= MAX) throw new HttpError(400, `You can have up to ${MAX} circles.`)
    res.status(201).json(change(me, () => { db.prepare('INSERT INTO circles (user_id, name) VALUES (?, ?)').run(me, p.name) }))
  })
  r.patch('/circles/:id', (req, res) => {
    const me = req.user.id, id = own(me, idOf(req.params.id)), p = parse(z.object({ name: name.optional(), people: z.array(z.number().int().positive()).max(1000).optional() }), req.body), friends = new Set(friendIds(db, me))
    res.json(change(me, () => {
      if (p.name) db.prepare('UPDATE circles SET name = ? WHERE id = ?').run(p.name, id)
      if (!p.people) return
      db.prepare('DELETE FROM circle_people WHERE circle_id = ?').run(id)
      for (const other of new Set(p.people)) if (friends.has(other)) db.prepare('INSERT INTO circle_people VALUES (?, ?)').run(id, other)
    }))
  })
  r.delete('/circles/:id', (req, res) => {
    const me = req.user.id, id = own(me, idOf(req.params.id)), to = toMe(findUser(db, me)).sharesTo
    res.json(change(me, () => {
      db.prepare('DELETE FROM circles WHERE id = ?').run(id)
      // Without it, what was meant for a few never goes to everyone.
      if (to?.includes(id)) db.prepare('UPDATE users SET shares_to = ? WHERE id = ?').run(JSON.stringify(to.filter(x => x !== id)), me)
    }))
    hub.send([me], { t: 'me', me: toMe(findUser(db, me)) })
  })
  r.put('/activity/to', (req, res) => {
    const me = req.user.id, { to } = parse(z.object({ to: z.array(z.number().int().positive()).max(MAX).nullable() }), req.body)
    to?.forEach(id => own(me, id))
    change(me, () => { db.prepare('UPDATE users SET shares_to = ? WHERE id = ?').run(to && JSON.stringify([...new Set(to)]), me) })
    const now = toMe(findUser(db, me))
    hub.send([me], { t: 'me', me: now })
    res.json(now)
  })
  return r
}
