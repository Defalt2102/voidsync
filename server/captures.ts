/** Notes someone wrote down in passing. They wait in the Note Delivery block until they're dragged away. */
import { Router } from 'express'
import { z } from 'zod'
import type { DB } from './db.ts'
import { HttpError, parse } from './http.ts'
import type { Hub } from './hub.ts'
import { idOf } from './joint.ts'
import type { Capture } from '../shared/types.ts'

const MAX_EACH = 500
const text = z.string().trim().min(1, 'Write something first.').max(4000, 'Keep it under 4,000 characters.')
export function jot(db: DB, hub: Hub, me: number, text: string, then?: number) {
  const at = Math.min(then ?? Infinity, Date.now())
  if ((db.prepare('SELECT count(*) n FROM captures WHERE user_id = ?').get(me) as any).n >= MAX_EACH) throw new HttpError(400, `${MAX_EACH} notes are waiting already. Drag some away first.`)
  const capture: Capture = { id: Number(db.prepare('INSERT INTO captures (user_id, text, at) VALUES (?, ?, ?)').run(me, text, at).lastInsertRowid), text, at }
  hub.send([me], { t: 'capture', capture })
  return capture
}
export function captures(db: DB, hub: Hub) {
  const r = Router()
  r.get('/captures', (req, res) => { res.json(db.prepare('SELECT id, text, at FROM captures WHERE user_id = ? ORDER BY at DESC, id DESC').all(req.user.id)) })
  r.post('/captures', (req, res) => {
    // `at` is for putting one back.
    const p = parse(z.object({ text, at: z.number().int().positive().optional() }), req.body)
    res.status(201).json(jot(db, hub, req.user.id, p.text, p.at))
  })
  r.put('/captures/:id', (req, res) => {
    const p = parse(z.object({ text }), req.body), id = idOf(req.params.id), me = req.user.id
    if (!db.prepare('UPDATE captures SET text = ? WHERE id = ? AND user_id = ?').run(p.text, id, me).changes) throw new HttpError(404, 'That note is gone.')
    hub.send([me], { t: 'capture', capture: db.prepare('SELECT id, text, at FROM captures WHERE id = ?').get(id) as any })
    res.status(204).end()
  })
  r.delete('/captures/:id', (req, res) => {
    const id = idOf(req.params.id)
    if (db.prepare('DELETE FROM captures WHERE id = ? AND user_id = ?').run(id, req.user.id).changes) hub.send([req.user.id], { t: 'capture-gone', id })
    res.status(204).end()
  })
  return r
}
