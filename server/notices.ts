/** What someone missed: pings, friend requests, invitations, reminders. Shown under the bell, and sent to their browsers while they're away. */
import { Router } from 'express'
import { z } from 'zod'
import type { DB } from './db.ts'
import { parse } from './http.ts'
import type { Hub } from './hub.ts'
import type { push } from './push.ts'
import { findUser, toUser } from './users.ts'
import { headline } from '../shared/notices.ts'
import type { Notice, NoticeKind } from '../shared/types.ts'

export interface News { key: string; kind: NoticeKind; by?: number; what?: string; text?: string; go: string; /** Worth a few words on the page for those who are here. */ say?: boolean }
const KEEP = 100, DAYS = 30 * 86_400_000

export function notices(db: DB, hub: Hub, out: ReturnType<typeof push>) {
  const r = Router()
  const toNotice = (n: any): Notice => ({ key: n.key, kind: n.kind, what: n.what, text: n.text, go: n.go, count: n.count, at: n.created, seen: !!n.seen, ...(n.by_id && { user: toUser(findUser(db, n.by_id)) }) })
  /** Several of the same become one line that counts, until it was seen. */
  const put = db.prepare(`INSERT INTO notices (user_id, key, kind, by_id, what, text, go, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (user_id, key) DO UPDATE SET kind = excluded.kind, by_id = excluded.by_id, what = excluded.what, text = excluded.text, go = excluded.go, created = excluded.created, seen = 0, count = CASE WHEN seen THEN 1 ELSE count + 1 END RETURNING *`)
  const trim = db.prepare('DELETE FROM notices WHERE user_id = ?1 AND (created < ?2 OR key NOT IN (SELECT key FROM notices WHERE user_id = ?1 ORDER BY created DESC LIMIT ?3))')

  const focusing = (id: number) => (db.prepare('SELECT focus_until FROM users WHERE id = ?').get(id) as any)?.focus_until > Date.now()
  const open = (id: number) => !focusing(id) && (db.prepare('SELECT mode FROM users WHERE id = ?').get(id) as any)?.mode !== 'dnd'
  hub.away = id => !hub.attending(id) && open(id)
  hub.push = (ids, m) => { for (const id of ids) if (hub.away(id)) out.to(id, m) }
  function add(id: number, n: News, say = false) {
    const now = Date.now(), row = put.get(id, n.key, n.kind, n.by ?? null, n.what ?? '', n.text ?? '', n.go, now)
    trim.run(id, now - DAYS, KEEP)
    const notice = toNotice(row)
    hub.send([id], { t: 'notice', notice, ...(say && { say }) })
    return notice
  }
  const asPush = (n: Notice) => ({ title: headline(n, n.user?.displayName ?? ''), body: n.text, tag: n.key, go: n.go, ...(n.user?.avatar && { icon: n.user.avatar }) })
  hub.notify = (ids, n, tell = true) => { for (const id of new Set(ids)) { const notice = add(id, n, !!n.say && open(id)); if (tell) hub.push([id], asPush(notice)) } }
  hub.unnotify = (id, key) => { if (db.prepare('DELETE FROM notices WHERE user_id = ? AND key = ?').run(id, key).changes) hub.send([id], { t: 'notice-gone', key }) }
  hub.noticed = (id, key) => { if (db.prepare('UPDATE notices SET seen = 1 WHERE user_id = ? AND key = ? AND seen = 0').run(id, key).changes) hub.send([id], { t: 'notices-seen', key }) }

  r.get('/notices', (req, res) => { res.json((db.prepare('SELECT * FROM notices WHERE user_id = ? ORDER BY created DESC').all(req.user.id) as any[]).map(toNotice)) })
  r.post('/notices/seen', (req, res) => {
    if (db.prepare('UPDATE notices SET seen = 1 WHERE user_id = ? AND seen = 0').run(req.user.id).changes) hub.send([req.user.id], { t: 'notices-seen' })
    res.status(204).end()
  })
  r.delete('/notices', (req, res) => {
    const { key } = parse(z.object({ key: z.string().max(1200).optional() }), req.query)
    if (key !== undefined) hub.unnotify(req.user.id, key)
    else if (db.prepare('DELETE FROM notices WHERE user_id = ?').run(req.user.id).changes) hub.send([req.user.id], { t: 'notice-gone', key: null })
    res.status(204).end()
  })

  /* Reminders live in the blocks' settings. A page works them out (web/src/lib/reminders.ts) and leaves them here, so they come true without it. */
  const one = z.object({ id: z.string().max(1000), at: z.number().int(), title: z.string().max(200), text: z.string().max(200), url: z.string().max(1000).regex(/^https:\/\//).optional() })
  r.put('/reminders', (req, res) => {
    const { list, episodes } = parse(z.object({ list: z.array(one).max(200), /** Of shows they follow without asking to be reminded: only for the bell. Left out when the page doesn't know. */ episodes: z.array(one).max(200).optional() }), req.body)
    const me = req.user.id, now = Date.now(), add = db.prepare('INSERT OR IGNORE INTO reminders VALUES (?, ?, ?, ?, ?, ?, ?)')
    for (const [quiet, all] of [[0, list], [1, episodes]] as const) if (all) {
      db.prepare('DELETE FROM reminders WHERE user_id = ? AND quiet = ?').run(me, quiet)
      for (const x of all) if (x.at > now) add.run(me, x.id, x.at, x.title, x.text, x.url ?? null, quiet)
    }
    res.status(204).end()
  })
  const PLACE: Record<string, string> = { episode: 'watchlist', countdown: 'countdown', birthday: 'birthdays', bill: 'finance', gacha: 'gacha', cal: 'cal', /* Set before 1.85. */ gcal: 'cal', applecal: 'cal', outlookcal: 'cal' }
  function due() {
    const now = Date.now()
    for (const x of db.prepare('DELETE FROM reminders WHERE at <= ? RETURNING *').all(now) as any[]) {
      const place = PLACE[x.id.match(/^(\w+)-/)?.[1] ?? '']
      const n = add(x.user_id, { kind: 'remind', key: `remind:${x.id.replace(/^(episode-\d+)-\d+$/, '$1')}`, what: x.title, text: x.text, go: x.url ? `watch:${x.url}` : place ? `block:${place}` : 'bell' }, !x.quiet && hub.attending(x.user_id) && !focusing(x.user_id))
      // Asked for, so "do not disturb" doesn't hold it back, only focusing does. An hour late, because the server was off, it's only worth a line.
      if (!x.quiet && now - x.at < 3_600_000 && !hub.attending(x.user_id) && !focusing(x.user_id)) out.to(x.user_id, asPush(n), true)
    }
  }
  const timer = setInterval(due, 5000)
  timer.unref()
  return { router: r, due, stop: () => clearInterval(timer) }
}
