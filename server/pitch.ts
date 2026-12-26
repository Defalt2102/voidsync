/** An admin shows everyone on the canvas what Application mode is. Once each, also those who come by later. */
import { Router } from 'express'
import type { DB } from './db.ts'
import type { Hub } from './hub.ts'
import { ELSEWHERE } from './users.ts'
import type { PitchView } from '../shared/types.ts'

/** Whoever comes back after a month isn't asked about it any more. */
const LASTS = 30 * 864e5
export function pitch(db: DB, hub: Hub) {
  const r = Router()
  const at = (): number => { const t = Number((db.prepare("SELECT value FROM settings WHERE key = 'pitch'").get() as any)?.value ?? 0); return Date.now() - t < LASTS ? t : 0 }
  /** New accounts just chose between both. */
  const WAITS = "view = 'canvas' AND pitched < ?1 AND created < ?1"
  hub.onHello = (tell, id) => { const t = at(); if (t && db.prepare(`SELECT 1 FROM users WHERE id = ?2 AND ${WAITS}`).get(t, id)) tell({ t: 'pitch', at: t }) }
  // Only admins get to addresses under /admin, see admin.ts.
  r.get('/admin/pitch', (_req, res) => {
    const t = at(), n = (sql: string, ...v: number[]) => (db.prepare(`SELECT count(*) n FROM users WHERE username != '${ELSEWHERE}' AND ${sql}`).get(...v) as any).n as number
    res.json({ at: t, app: n("view = 'app'"), people: n('1'), waiting: t ? n(WAITS, t) : 0 } satisfies PitchView)
  })
  r.post('/admin/pitch', (req, res) => {
    const t = Date.now()
    db.prepare("INSERT OR REPLACE INTO settings VALUES ('pitch', ?)").run(String(t))
    db.prepare('UPDATE users SET pitched = ? WHERE id = ?').run(t, req.user.id)
    hub.send((db.prepare("SELECT id FROM users WHERE view = 'canvas' AND id != ?").all(req.user.id) as any[]).map(u => u.id), { t: 'pitch', at: t })
    res.status(204).end()
  })
  r.post('/pitch/seen', (req, res) => { db.prepare('UPDATE users SET pitched = ? WHERE id = ?').run(Date.now(), req.user.id); hub.send([req.user.id], { t: 'pitch', at: 0 }); res.status(204).end() })
  return r
}
