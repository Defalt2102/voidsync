/** Checklists. What they share with watchrooms (codes, members, names) is in joint.ts. */
import { z } from 'zod'
import type { DB } from './db.ts'
import { HttpError, parse, rateLimiter } from './http.ts'
import type { Hub } from './hub.ts'
import { idOf, joint, jointFor } from './joint.ts'
import type { Checklist, ListItem } from '../shared/types.ts'

const MAX_ITEMS = 500
const toItem = (r: any): ListItem => ({ id: r.id, text: r.text, done: !!r.done, by: r.done_by, pos: r.pos, rev: r.rev })

export function lists(db: DB, hub: Hub) {
  const { router: r, people, changed } = joint<Checklist>(db, hub, 'list', {
    full: (base, l) => ({ ...base, items: (db.prepare('SELECT * FROM list_items WHERE list_id = ? ORDER BY pos, id').all(l.id) as any[]).map(toItem) }),
    event: list => ({ t: 'list', list }), gone: id => ({ t: 'list-gone', id }),
  })
  const limitEdits = rateLimiter(400, 60_000, 'That’s a lot of changes at once. Wait a moment and try again.')
  const text = z.string().trim().min(1, 'Write something first.').max(300, 'Keep it under 300 characters.')
  const pos = z.number().finite().min(-1e9).max(1e9)
  const itemId = z.string().regex(/^[\w-]{8,40}$/)
  const send = (list: number, id: string, item: ListItem | null) => hub.send(people(list), { t: 'list-item', list, id, item })
  /** From an arrow. The same one only gets there once. */
  hub.addEntry = (list, id, said) => {
    const { n, last } = db.prepare('SELECT count(*) n, coalesce(max(pos), 0) last FROM list_items WHERE list_id = ?').get(list) as any
    if (n >= MAX_ITEMS || !db.prepare('INSERT OR IGNORE INTO list_items (list_id, id, text, pos) VALUES (?, ?, ?, ?)').run(list, id, said.length > 300 ? `${said.slice(0, 299)}…` : said, Math.floor(last) + 1).changes) return
    send(list, id, toItem(db.prepare('SELECT * FROM list_items WHERE list_id = ? AND id = ?').get(list, id)))
  }
  r.post('/lists/:id/items', (req, res) => {
    const l = jointFor(db, 'list', idOf(req.params.id), req.user.id)
    const i = parse(z.object({ id: itemId, text, pos }), req.body)
    limitEdits(String(req.user.id))
    if ((db.prepare('SELECT count(*) n FROM list_items WHERE list_id = ?').get(l.id) as any).n >= MAX_ITEMS) throw new HttpError(400, `A checklist holds up to ${MAX_ITEMS} entries. Clear the finished ones first.`)
    db.prepare('INSERT OR IGNORE INTO list_items (list_id, id, text, pos) VALUES (?, ?, ?, ?)').run(l.id, i.id, i.text, i.pos)
    const item = toItem(db.prepare('SELECT * FROM list_items WHERE list_id = ? AND id = ?').get(l.id, i.id))
    send(l.id, item.id, item)
    res.status(201).json(item)
  })
  r.patch('/lists/:id/items/:item', (req, res) => {
    const l = jointFor(db, 'list', idOf(req.params.id), req.user.id)
    const p = parse(z.object({ text, done: z.boolean(), pos }).partial(), req.body)
    limitEdits(String(req.user.id))
    const old = db.prepare('SELECT * FROM list_items WHERE list_id = ? AND id = ?').get(l.id, req.params.item) as any
    if (!old) throw new HttpError(404, 'Someone removed this entry.')
    const done = p.done ?? !!old.done
    const by = !done ? null : old.done ? old.done_by : req.user.id
    const item = toItem(db.prepare('UPDATE list_items SET text = ?, done = ?, done_by = ?, pos = ?, rev = rev + 1 WHERE list_id = ? AND id = ? RETURNING *')
      .get(p.text ?? old.text, +done, by, p.pos ?? old.pos, l.id, old.id))
    send(l.id, item.id, item)
    // Only from their own checklists: what others wrote elsewhere isn't theirs to show.
    if (l.owner_id === req.user.id && done !== !!old.done) { if (done) hub.did(req.user.id, 'finished', `${l.id}/${item.id}`, { title: item.text, place: l.name }); else hub.undid(req.user.id, 'finished', `${l.id}/${item.id}`) }
    res.json(item)
  })
  r.delete('/lists/:id/items/:item', (req, res) => {
    const l = jointFor(db, 'list', idOf(req.params.id), req.user.id)
    db.prepare('DELETE FROM list_items WHERE list_id = ? AND id = ?').run(l.id, req.params.item)
    send(l.id, req.params.item, null)
    res.status(204).end()
  })
  r.delete('/lists/:id/done', (req, res) => {
    const l = jointFor(db, 'list', idOf(req.params.id), req.user.id)
    db.prepare('DELETE FROM list_items WHERE list_id = ? AND done = 1').run(l.id)
    changed(l.id)
    res.status(204).end()
  })
  return r
}
