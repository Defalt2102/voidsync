/** What's between two people: profile cards, private names and notes, blocking. */
import { Router } from 'express'
import { z } from 'zod'
import type { DB } from './db.ts'
import { HttpError, parse } from './http.ts'
import type { Hub } from './hub.ts'
import { idOf } from './joint.ts'
import { contactIds, findUser, toUser, watcherIds } from './users.ts'
import type { Birthday, Card } from '../shared/types.ts'

/** Someone this person has to do with. Others look like they don't exist. */
export function knownTo(db: DB, me: number, id: number) {
  const row = findUser(db, id)
  if (!row || (id !== me && !contactIds(db, me).includes(id) && !db.prepare('SELECT 1 FROM discord_pals WHERE (user_id = ?1 AND other = ?2) OR (user_id = ?2 AND other = ?1)').get(me, id) && !db.prepare('SELECT 1 FROM barred WHERE user_id = ? AND other = ?').get(me, id))) throw new HttpError(404, 'That person isn’t here anymore.')
  return row
}

export function people(db: DB, hub: Hub) {
  const r = Router(), known = (me: number, id: number) => knownTo(db, me, id)
  r.get('/users/:id/card', (req, res) => {
    const u = known(req.user.id, idOf(req.params.id))
    res.json({ ...toUser(u), bio: u.bio, pronouns: u.pronouns, since: u.created, birthday: watcherIds(db, req.user.id).includes(u.id) || u.id === req.user.id ? u.birthday : null } satisfies Card)
  })
  // Yours, and those of friends and people in your group chats.
  r.get('/birthdays', (req, res) => {
    const ids = [req.user.id, ...watcherIds(db, req.user.id)]
    res.json((db.prepare(`SELECT * FROM users WHERE birthday IS NOT NULL AND locked = 0 AND id IN (${ids.map(() => '?').join()})`).all(...ids) as any[]).map((u): Birthday => ({ user: toUser(u), day: u.birthday })))
  })
  // Only for your own eyes. Both empty removes them.
  r.put('/users/:id/note', (req, res) => {
    const me = req.user.id, { id } = known(me, idOf(req.params.id))
    const { nick, note } = parse(z.object({ nick: z.string().trim().max(32, 'Keep the nickname under 32 characters.'), note: z.string().trim().max(1000, 'Keep the note under 1,000 characters.') }), req.body)
    if (nick || note) db.prepare('INSERT INTO notes VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET nick = excluded.nick, note = excluded.note').run(me, id, nick, note)
    else db.prepare('DELETE FROM notes WHERE user_id = ? AND other = ?').run(me, id)
    hub.send([me], { t: 'social', only: 'chats' })
    res.status(204).end()
  })
  // Ends the friendship too. The other person isn't told.
  r.put('/users/:id/block', (req, res) => {
    const me = req.user.id, { id } = known(me, idOf(req.params.id))
    if (id === me) throw new HttpError(400, 'You can’t block yourself.')
    db.prepare('INSERT OR IGNORE INTO barred VALUES (?, ?)').run(me, id)
    for (const n of db.prepare('SELECT key FROM notices WHERE user_id = ? AND by_id = ?').all(me, id) as any[]) hub.unnotify(me, n.key)
    hub.unnotify(id, `friend:${me}`)
    db.prepare('DELETE FROM friendships WHERE (requester = ?1 AND addressee = ?2) OR (requester = ?2 AND addressee = ?1)').run(me, id)
    hub.send([me, id], { t: 'social' })
    hub.circlesChanged()
    res.status(204).end()
  })
  r.delete('/users/:id/block', (req, res) => {
    const me = req.user.id, id = idOf(req.params.id)
    db.prepare('DELETE FROM barred WHERE user_id = ? AND other = ?').run(me, id)
    hub.send([me, id], { t: 'social' })
    hub.circlesChanged()
    res.status(204).end()
  })
  return r
}
