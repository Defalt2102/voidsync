/** Checklists. Everyone on a list sees changes at once. A code lets others join. */
import { randomInt } from 'node:crypto'
import { Router } from 'express'
import { z } from 'zod'
import { tx, type DB } from './db.ts'
import { HttpError, parse, rateLimiter } from './http.ts'
import type { Hub } from './hub.ts'
import { toUser } from './users.ts'
import type { Checklist, ListItem } from '../shared/types.ts'

const MAX_LISTS = 50, MAX_ITEMS = 500, MAX_PEOPLE = 50
/** Without characters that look alike. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const newCode = () => Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('').replace(/^.{4}/, '$&-')
const toItem = (r: any): ListItem => ({ id: r.id, text: r.text, done: !!r.done, by: r.done_by, pos: r.pos, rev: r.rev })

export const listFor = (db: DB, id: number, userId: number) => {
  const l = db.prepare('SELECT l.* FROM lists l JOIN list_members m ON m.list_id = l.id WHERE l.id = ? AND m.user_id = ?').get(id, userId) as any
  if (!l) throw new HttpError(404, 'That checklist doesn’t exist, or you’re not on it.')
  return l as { id: number; name: string; code: string; owner_id: number | null }
}

export function lists(db: DB, hub: Hub) {
  const r = Router()
  const limitCodes = rateLimiter(20, 10 * 60_000, 'That’s a lot of codes. Wait a few minutes and try again.')
  const limitEdits = rateLimiter(400, 60_000, 'That’s a lot of changes at once. Wait a moment and try again.')
  const idOf = (v: string) => parse(z.coerce.number().int().positive(), v)
  const people = (id: number) => (db.prepare('SELECT user_id FROM list_members WHERE list_id = ? ORDER BY rowid').all(id) as any[]).map(m => m.user_id as number)
  const full = (l: any): Checklist => ({
    id: l.id, name: l.name, code: l.code, ownerId: l.owner_id,
    members: (db.prepare('SELECT u.* FROM list_members m JOIN users u ON u.id = m.user_id WHERE m.list_id = ? ORDER BY m.rowid').all(l.id) as any[]).map(toUser),
    items: (db.prepare('SELECT * FROM list_items WHERE list_id = ? ORDER BY pos, id').all(l.id) as any[]).map(toItem),
  })
  /** Sends the whole list to everyone on it. */
  function changed(id: number) {
    const list = full(db.prepare('SELECT * FROM lists WHERE id = ?').get(id))
    hub.send(people(id), { t: 'list', list })
    return list
  }
  function room(userId: number) {
    if ((db.prepare('SELECT count(*) n FROM list_members WHERE user_id = ?').get(userId) as any).n >= MAX_LISTS) throw new HttpError(400, `You’re on ${MAX_LISTS} checklists. Leave one first.`)
  }
  const name = z.string().trim().min(1, 'Give the checklist a name.').max(60, 'Keep the name under 60 characters.')
  const text = z.string().trim().min(1, 'Write something first.').max(300, 'Keep it under 300 characters.')
  const pos = z.number().finite().min(-1e9).max(1e9)

  r.get('/lists', (req, res) => {
    res.json((db.prepare('SELECT l.* FROM lists l JOIN list_members m ON m.list_id = l.id WHERE m.user_id = ? ORDER BY l.id').all(req.user.id) as any[]).map(full))
  })
  r.post('/lists', (req, res) => {
    const body = parse(z.object({ name }), req.body), me = req.user.id
    room(me)
    const id = tx(db, () => {
      const l = db.prepare('INSERT INTO lists (name, code, owner_id, created) VALUES (?, ?, ?, ?) RETURNING id').get(body.name, newCode(), me, Date.now()) as any
      db.prepare('INSERT INTO list_members VALUES (?, ?)').run(l.id, me)
      return l.id as number
    })
    res.status(201).json(changed(id))
  })
  r.post('/lists/join', (req, res) => {
    const me = req.user.id
    const raw = parse(z.object({ code: z.string().max(40) }), req.body).code.toUpperCase().replace(/[^A-Z0-9]/g, '')
    limitCodes(String(me))
    const l = db.prepare('SELECT * FROM lists WHERE code = ?').get(`${raw.slice(0, 4)}-${raw.slice(4)}`) as any
    if (!l) throw new HttpError(404, 'No checklist has this code. Check it, or ask for a new one.')
    const on = people(l.id)
    if (on.includes(me)) return void res.json(full(l))
    room(me)
    if (on.length >= MAX_PEOPLE) throw new HttpError(400, `Checklists hold up to ${MAX_PEOPLE} people.`)
    db.prepare('INSERT INTO list_members VALUES (?, ?)').run(l.id, me)
    res.json(changed(l.id))
  })
  r.patch('/lists/:id', (req, res) => {
    const l = listFor(db, idOf(req.params.id), req.user.id)
    db.prepare('UPDATE lists SET name = ? WHERE id = ?').run(parse(z.object({ name }), req.body).name, l.id)
    changed(l.id)
    res.status(204).end()
  })
  // The old code stops working. Whoever joined with it stays.
  r.post('/lists/:id/code', (req, res) => {
    const l = listFor(db, idOf(req.params.id), req.user.id)
    if (l.owner_id !== req.user.id) throw new HttpError(403, 'Only the checklist’s owner can change the code.')
    db.prepare('UPDATE lists SET code = ? WHERE id = ?').run(newCode(), l.id)
    changed(l.id)
    res.status(204).end()
  })
  // Leaving, or being removed by the owner. The last one out deletes the list.
  r.delete('/lists/:id/members/:user', (req, res) => {
    const l = listFor(db, idOf(req.params.id), req.user.id), who = idOf(req.params.user)
    if (who !== req.user.id && l.owner_id !== req.user.id) throw new HttpError(403, 'Only the checklist’s owner can remove people.')
    const left = tx(db, () => {
      db.prepare('DELETE FROM list_members WHERE list_id = ? AND user_id = ?').run(l.id, who)
      const heir = people(l.id)[0]
      if (heir === undefined) db.prepare('DELETE FROM lists WHERE id = ?').run(l.id)
      else if (l.owner_id === who) db.prepare('UPDATE lists SET owner_id = ? WHERE id = ?').run(heir, l.id)
      return heir !== undefined
    })
    hub.send([who], { t: 'list-gone', id: l.id })
    if (left) changed(l.id)
    res.status(204).end()
  })

  const itemId = z.string().regex(/^[\w-]{8,40}$/)
  const send = (list: number, id: string, item: ListItem | null) => hub.send(people(list), { t: 'list-item', list, id, item })
  r.post('/lists/:id/items', (req, res) => {
    const l = listFor(db, idOf(req.params.id), req.user.id)
    const i = parse(z.object({ id: itemId, text, pos }), req.body)
    limitEdits(String(req.user.id))
    if ((db.prepare('SELECT count(*) n FROM list_items WHERE list_id = ?').get(l.id) as any).n >= MAX_ITEMS) throw new HttpError(400, `A checklist holds up to ${MAX_ITEMS} entries. Clear the finished ones first.`)
    db.prepare('INSERT OR IGNORE INTO list_items (list_id, id, text, pos) VALUES (?, ?, ?, ?)').run(l.id, i.id, i.text, i.pos)
    const item = toItem(db.prepare('SELECT * FROM list_items WHERE list_id = ? AND id = ?').get(l.id, i.id))
    send(l.id, item.id, item)
    res.status(201).json(item)
  })
  r.patch('/lists/:id/items/:item', (req, res) => {
    const l = listFor(db, idOf(req.params.id), req.user.id)
    const p = parse(z.object({ text, done: z.boolean(), pos }).partial(), req.body)
    limitEdits(String(req.user.id))
    const old = db.prepare('SELECT * FROM list_items WHERE list_id = ? AND id = ?').get(l.id, req.params.item) as any
    if (!old) throw new HttpError(404, 'Someone removed this entry.')
    const done = p.done ?? !!old.done
    const by = !done ? null : old.done ? old.done_by : req.user.id
    const item = toItem(db.prepare('UPDATE list_items SET text = ?, done = ?, done_by = ?, pos = ?, rev = rev + 1 WHERE list_id = ? AND id = ? RETURNING *')
      .get(p.text ?? old.text, +done, by, p.pos ?? old.pos, l.id, old.id))
    send(l.id, item.id, item)
    res.json(item)
  })
  r.delete('/lists/:id/items/:item', (req, res) => {
    const l = listFor(db, idOf(req.params.id), req.user.id)
    db.prepare('DELETE FROM list_items WHERE list_id = ? AND id = ?').run(l.id, req.params.item)
    send(l.id, req.params.item, null)
    res.status(204).end()
  })
  r.delete('/lists/:id/done', (req, res) => {
    const l = listFor(db, idOf(req.params.id), req.user.id)
    db.prepare('DELETE FROM list_items WHERE list_id = ? AND done = 1').run(l.id)
    changed(l.id)
    res.status(204).end()
  })
  return r
}
