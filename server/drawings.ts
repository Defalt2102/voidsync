/** Drawing boards. Finished strokes are stored one by one, what's being drawn right now is only passed on. Codes and members are in joint.ts. */
import { z } from 'zod'
import type { DB } from './db.ts'
import { HttpError, parse, rateLimiter } from './http.ts'
import type { Hub } from './hub.ts'
import { idOf, joint, jointFor, jointPeople } from './joint.ts'
import type { Drawing, Stroke } from '../shared/types.ts'

const MAX_STROKES = 5000
const stroke = z.object({
  id: z.string().regex(/^[\w-]{8,40}$/), color: z.string().regex(/^#[0-9a-f]{6}$/i), size: z.number().min(1).max(120), erase: z.boolean(),
  /** x, y and pressure in percent, over and over. */
  points: z.array(z.number().int().min(-500).max(2500)).min(3).max(9000).refine(p => p.length % 3 === 0),
})

export function drawings(db: DB, hub: Hub) {
  const { router: r, people } = joint<Drawing>(db, hub, 'drawing', {
    full: base => base, event: drawing => ({ t: 'drawing', drawing }), gone: id => ({ t: 'drawing-gone', id }),
  })
  const limit = rateLimiter(600, 60_000, 'That’s a lot of strokes at once. Wait a moment and try again.')
  const count = (id: number) => (db.prepare('SELECT count(*) n FROM strokes WHERE drawing_id = ?').get(id) as any).n as number

  hub.onInk = (user, m) => {
    const p = stroke.safeParse(m.stroke)
    if (!p.success || !Number.isInteger(m.drawing)) return
    const on = jointPeople(db, 'drawing', m.drawing)
    if (on.includes(user)) hub.send(on.filter(id => id !== user), { t: 'ink', drawing: m.drawing, stroke: { ...p.data, by: user } })
  }
  r.get('/drawings/:id/strokes', (req, res) => {
    const d = jointFor(db, 'drawing', idOf(req.params.id), req.user.id)
    res.json((db.prepare('SELECT data, by FROM strokes WHERE drawing_id = ? ORDER BY n').all(d.id) as any[]).map((s): Stroke => ({ ...JSON.parse(s.data), by: s.by })))
  })
  r.post('/drawings/:id/strokes', (req, res) => {
    const d = jointFor(db, 'drawing', idOf(req.params.id), req.user.id), s = parse(stroke, req.body)
    limit(String(req.user.id))
    if (count(d.id) >= MAX_STROKES) throw new HttpError(400, 'This drawing is full. Save it as a picture, then clear it or start a new one.')
    if (db.prepare('INSERT OR IGNORE INTO strokes (drawing_id, id, by, data) VALUES (?, ?, ?, ?)').run(d.id, s.id, req.user.id, JSON.stringify(s)).changes)
      hub.send(people(d.id), { t: 'stroke', drawing: d.id, id: s.id, stroke: { ...s, by: req.user.id } })
    res.status(204).end()
  })
  // Everyone takes back only what they drew themselves.
  r.delete('/drawings/:id/strokes/:stroke', (req, res) => {
    const d = jointFor(db, 'drawing', idOf(req.params.id), req.user.id)
    if (db.prepare('DELETE FROM strokes WHERE drawing_id = ? AND id = ? AND by = ?').run(d.id, req.params.stroke, req.user.id).changes) hub.send(people(d.id), { t: 'stroke', drawing: d.id, id: req.params.stroke, stroke: null })
    res.status(204).end()
  })
  r.delete('/drawings/:id/strokes', (req, res) => {
    const d = jointFor(db, 'drawing', idOf(req.params.id), req.user.id)
    if (d.owner_id && d.owner_id !== req.user.id) throw new HttpError(403, 'Only the one who made this drawing board can clear it.')
    db.prepare('DELETE FROM strokes WHERE drawing_id = ?').run(d.id)
    hub.send(people(d.id), { t: 'stroke', drawing: d.id, id: null, stroke: null })
    res.status(204).end()
  })
  return r
}
