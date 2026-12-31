/** What's between two people: profile cards, private names and notes, blocking. */
import { Router } from 'express'
import { z } from 'zod'
import type { DB } from './db.ts'
import { HttpError, parse } from './http.ts'
import type { Hub } from './hub.ts'
import { idOf } from './joint.ts'
import { contactIds, dayOfYear, findUser, toUser, watcherIds } from './users.ts'
import type { Birthday, Card } from '../shared/types.ts'

const MOST_BIRTHDAYS = 300
/** Someone this person has to do with. Others look like they don't exist. */
export function knownTo(db: DB, me: number, id: number) {
  const row = findUser(db, id)
  if (!row || (id !== me && !contactIds(db, me).includes(id) && !db.prepare('SELECT 1 FROM discord_pals WHERE (user_id = ?1 AND other = ?2) OR (user_id = ?2 AND other = ?1)').get(me, id) && !db.prepare('SELECT 1 FROM barred WHERE user_id = ? AND other = ?').get(me, id))) throw new HttpError(404, 'That person isn’t here anymore.')
  return row
}

export function people(db: DB, hub: Hub) {
  const r = Router()
  /** Those who watch a stream together see each other's names, so they can also look at a card, or block. */
  const known = (me: number, id: number) => (hub.together(me, id) && findUser(db, id)) || knownTo(db, me, id)
  r.get('/users/:id/card', (req, res) => {
    const u = known(req.user.id, idOf(req.params.id))
    res.json({ ...toUser(u), bio: u.bio, pronouns: u.pronouns, since: u.created, birthday: watcherIds(db, req.user.id).includes(u.id) || u.id === req.user.id ? u.birthday : null } satisfies Card)
  })
  // Entered by hand, for people who aren't here. Only for whoever entered them.
  const entry = z.object({ name: z.string().trim().min(1, 'Whose birthday is it?').max(40, 'Keep the name under 40 characters.'), day: dayOfYear })
  const own = (me: number) => (db.prepare('SELECT * FROM own_birthdays WHERE user_id = ?').all(me) as any[]).map((b): Birthday => ({ own: b.id, day: b.day, user: { id: -b.id, username: '', displayName: b.name, hue: (b.id * 67) % 360, avatar: null, banner: null, mode: 'on', status: '', flair: '' } }))
  const changed = (me: number) => hub.send([me], { t: 'birthdays' })
  r.post('/birthdays', (req, res) => {
    const me = req.user.id, { name, day } = parse(entry, req.body)
    if ((db.prepare('SELECT count(*) n FROM own_birthdays WHERE user_id = ?').get(me) as any).n >= MOST_BIRTHDAYS) throw new HttpError(400, `You can enter up to ${MOST_BIRTHDAYS} birthdays.`)
    db.prepare('INSERT INTO own_birthdays (user_id, name, day) VALUES (?, ?, ?)').run(me, name, day)
    changed(me); res.status(201).end()
  })
  r.put('/birthdays/:id', (req, res) => {
    const { name, day } = parse(entry, req.body)
    if (!db.prepare('UPDATE own_birthdays SET name = ?, day = ? WHERE id = ? AND user_id = ?').run(name, day, idOf(req.params.id), req.user.id).changes) throw new HttpError(404, 'That birthday is gone.')
    changed(req.user.id); res.status(204).end()
  })
  r.delete('/birthdays/:id', (req, res) => {
    db.prepare('DELETE FROM own_birthdays WHERE id = ? AND user_id = ?').run(idOf(req.params.id), req.user.id)
    changed(req.user.id); res.status(204).end()
  })
  // Yours, those of friends and people in your group chats, and what you entered.
  r.get('/birthdays', (req, res) => {
    const ids = [req.user.id, ...watcherIds(db, req.user.id)]
    res.json([...(db.prepare(`SELECT * FROM users WHERE birthday IS NOT NULL AND locked = 0 AND id IN (${ids.map(() => '?').join()})`).all(...ids) as any[]).map((u): Birthday => ({ user: toUser(u), day: u.birthday })), ...own(req.user.id)])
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
