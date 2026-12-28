/** Popups that show people something new, once each, also those who come by later: Application mode, which an admin sends, and importing from MyAnimeList, which also comes by itself after the update. */
import { Router } from 'express'
import type { DB } from './db.ts'
import { HttpError } from './http.ts'
import type { Hub } from './hub.ts'
import { ELSEWHERE } from './users.ts'
import type { PitchView } from '../shared/types.ts'

interface Topic { t: 'pitch' | 'mal-news'; /** The column that says when someone last put it away. */ seen: 'pitched' | 'mal_told'; /** Whom it's for. */ who: string; /** How long people who come back still get it. */ lasts: number; /** Whether it can be used here. */ ready: () => boolean; /** Comes without an admin, as soon as it can be used. */ alone: boolean }

export function pitch(db: DB, hub: Hub, mal: () => boolean) {
  const r = Router()
  const topics: Topic[] = [
    // Whoever comes back after a month isn't asked about it any more.
    { t: 'pitch', seen: 'pitched', who: "view = 'canvas'", lasts: 30 * 864e5, ready: () => true, alone: false },
    { t: 'mal-news', seen: 'mal_told', who: '1', lasts: Infinity, ready: mal, alone: true },
  ]
  const hellos = topics.map(({ t, seen, who, lasts, ready, alone }) => {
    const say = (at: number) => db.prepare('INSERT OR REPLACE INTO settings VALUES (?, ?)').run(t, String(at))
    const at = (): number => {
      if (!ready()) return 0
      const said = Number((db.prepare('SELECT value FROM settings WHERE key = ?').get(t) as any)?.value ?? 0)
      if (!said && alone) { const now = Date.now(); say(now); return now }
      return Date.now() - said < lasts ? said : 0
    }
    /** New accounts have just been shown around. */
    const waits = `${who} AND ${seen} < ?1 AND created < ?1`
    // Only admins get to addresses under /admin, see admin.ts.
    r.get(`/admin/${t}`, (_req, res) => {
      const now = at(), n = (sql: string, ...v: number[]) => (db.prepare(`SELECT count(*) n FROM users WHERE username != '${ELSEWHERE}' AND ${sql}`).get(...v) as any).n as number
      res.json({ at: now, app: n("view = 'app'"), people: n('1'), waiting: now ? n(waits, now) : 0 } satisfies PitchView)
    })
    r.post(`/admin/${t}`, (req, res) => {
      if (!ready()) throw new HttpError(409, 'Set up MyAnimeList first, or its button wouldn’t work.')
      const now = Date.now()
      say(now)
      db.prepare(`UPDATE users SET ${seen} = ? WHERE id = ?`).run(now, req.user.id)
      hub.send((db.prepare(`SELECT id FROM users WHERE ${who} AND id != ?`).all(req.user.id) as any[]).map(u => u.id), { t, at: now })
      res.status(204).end()
    })
    r.post(`/${t}/seen`, (req, res) => { db.prepare(`UPDATE users SET ${seen} = ? WHERE id = ?`).run(Date.now(), req.user.id); hub.send([req.user.id], { t, at: 0 }); res.status(204).end() })
    return (tell: Parameters<Hub['onHello']>[0], id: number) => { const now = at(); if (now && db.prepare(`SELECT 1 FROM users WHERE id = ?2 AND ${waits}`).get(now, id)) tell({ t, at: now }) }
  })
  hub.onHello = (tell, id) => { for (const h of hellos) h(tell, id) }
  return r
}
