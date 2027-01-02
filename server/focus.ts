/** Focusing: until a time someone picks, every notification is held back, and friends see it on their picture. Also takes statuses away once their time is over. */
import { randomInt } from 'node:crypto'
import { Router } from 'express'
import { z } from 'zod'
import type { DB } from './db.ts'
import { HttpError, parse } from './http.ts'
import { friendIds, type Hub } from './hub.ts'
import { findUser, toMe } from './users.ts'
import type { Me } from '../shared/types.ts'

const MINUTE = 60_000, MOST = 12 * 60 * MINUTE

export function focus(db: DB, hub: Hub, changed: (me: Me) => void) {
  const r = Router(), tell = (id: number) => changed(toMe(findUser(db, id))), key = (id: number) => `focus:${id}`
  const set = db.prepare('UPDATE users SET focus_until = ?, focus_text = ?, focus_group = ?, focus_since = ? WHERE id = ?')
  /** Whoever was asked along and didn't answer can't join any more. */
  const callOff = (id: number) => { for (const n of db.prepare('SELECT user_id FROM notices WHERE key = ?').all(key(id)) as any[]) hub.unnotify(n.user_id, key(id)) }
  const end = (id: number) => { set.run(null, '', null, null, id); callOff(id); tell(id) }
  const text = z.string().trim().max(80, 'Keep it under 80 characters.')

  /** Starts, or changes what's going on. `ask`: friends who are asked to focus along. */
  r.put('/focus', (req, res) => {
    const b = parse(z.object({ until: z.number().int(), text: text.default(''), ask: z.array(z.number().int()).max(50).default([]) }), req.body), me = req.user.id, now = Date.now()
    if (b.until <= now) throw new HttpError(400, 'That time is already over.')
    if (b.until > now + MOST + MINUTE) throw new HttpError(400, 'Focus for 12 hours at most.')
    const friends = new Set(friendIds(db, me)), before = findUser(db, me), on = before.focus_until > now
    if (b.ask.some(id => !friends.has(id))) throw new HttpError(403, 'You can only ask friends.')
    set.run(b.until, b.text, on ? before.focus_group : randomInt(2 ** 40), on ? before.focus_since : now, me)
    tell(me)
    const minutes = Math.max(1, Math.round((b.until - now) / MINUTE))
    hub.notify(b.ask, { key: key(me), kind: 'focus', by: me, text: `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}${b.text ? `: ${b.text}` : ''}`, go: 'focus', say: true })
    res.status(204).end()
  })
  /** Along with a friend, for as long as they do. */
  r.post('/focus/with/:id', (req, res) => {
    const me = req.user.id, id = Number(req.params.id), host = friendIds(db, me).includes(id) ? findUser(db, id) : null, now = Date.now()
    if (!(host?.focus_until > now)) throw new HttpError(404, 'They aren’t focusing any more.')
    const mine = findUser(db, me), on = mine.focus_until > now
    set.run(host.focus_until, on ? mine.focus_text : '', host.focus_group, on ? mine.focus_since : now, me)
    hub.unnotify(me, key(id))
    tell(me)
    res.status(204).end()
  })
  r.delete('/focus', (req, res) => { end(req.user.id); res.status(204).end() })

  function due() {
    const now = Date.now()
    for (const u of db.prepare('SELECT * FROM users WHERE focus_until <= ?').all(now) as any[]) {
      const missed = (db.prepare('SELECT count(*) n FROM notices WHERE user_id = ? AND seen = 0 AND created >= ?').get(u.id, u.focus_since) as any).n
      end(u.id)
      // After the server was off for long, nobody needs to hear of it.
      if (now - u.focus_until > 10 * MINUTE) continue
      hub.send([u.id], { t: 'focus-over', missed })
      hub.push([u.id], { title: 'Your focus time is over', body: missed ? `${missed} new under your bell.` : 'Time for a break.', tag: 'focus-over', go: missed ? 'bell' : 'focus' })
    }
    for (const u of db.prepare('UPDATE users SET status = \'\', status_until = NULL WHERE status_until <= ? RETURNING id').all(now) as any[]) tell(u.id)
  }
  const timer = setInterval(due, 1000)
  timer.unref()
  return { router: r, due, stop: () => clearInterval(timer) }
}
