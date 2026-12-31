/** What several people own together, such as checklists and watchrooms. A code lets others join, everyone sees changes at once. */
import { randomInt } from 'node:crypto'
import { Router } from 'express'
import { z } from 'zod'
import { tx, type DB } from './db.ts'
import { HttpError, parse, rateLimiter } from './http.ts'
import type { Hub } from './hub.ts'
import { toUser, type JOINTS } from './users.ts'
import type { Joint, ServerEvent } from '../shared/types.ts'

const MAX_MINE = 50, MAX_PEOPLE = 100
/** Without characters that look alike. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export const newCode = () => Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('').replace(/^.{4}/, '$&-')
export const idOf = (v: string) => parse(z.coerce.number().int().positive(), v)

export type JointKind = (typeof JOINTS)[number]
export const NOUN: Record<JointKind, string> = { list: 'checklist', room: 'watchroom', album: 'shared folder', drawing: 'drawing board', countdown: 'countdown', game: 'guessing game', desk: 'shared board', gallery: 'gallery', tier: 'tier list' }
export interface JointRow { id: number; name: string; code: string; owner_id: number | null; [column: string]: any }

/** The one with this id, if this person is on it. */
export function jointFor(db: DB, kind: JointKind, id: number, userId: number) {
  const row = db.prepare(`SELECT t.* FROM ${kind}s t JOIN ${kind}_members m ON m.${kind}_id = t.id WHERE t.id = ? AND m.user_id = ?`).get(id, userId)
  if (!row) throw new HttpError(404, `That ${NOUN[kind]} doesn’t exist, or you’re not part of it.`)
  return row as unknown as JointRow
}
export const jointPeople = (db: DB, kind: JointKind, id: number) => (db.prepare(`SELECT user_id FROM ${kind}_members WHERE ${kind}_id = ? ORDER BY rowid`).all(id) as any[]).map(m => m.user_id as number)

export function joint<T extends Joint>(db: DB, hub: Hub, kind: JointKind, o: {
  /** Adds what only this kind has. `personal` ones look different for each person. */
  full: (base: Joint, row: JointRow, me: number) => T; personal?: boolean
  /** Something new was just made. */
  made?: (id: number, body: any) => void
  event: (whole: T) => ServerEvent; gone: (id: number) => ServerEvent
  /** It belongs to something else, which decides who's on it and what it's called. */
  bound?: (row: JointRow) => boolean
  /** How many people fit. */
  max?: number
  /** Someone came to it with a code or an invitation. */
  joined?: (id: number, userId: number) => void
  /** Its name, code, people or contents changed. */
  changed?: (id: number) => void
  /** Someone isn't on it anymore. */
  left?: (id: number, userId: number) => void
}) {
  const r = Router(), noun = NOUN[kind], path = `/${kind}s`, most = o.max ?? MAX_PEOPLE
  const limitCodes = rateLimiter(20, 10 * 60_000, 'That’s a lot of codes. Wait a few minutes and try again.')
  const people = (id: number) => jointPeople(db, kind, id)
  const full = (row: any, me = 0): T => o.full({
    id: row.id, name: row.name, code: row.code, ownerId: row.owner_id,
    members: (db.prepare(`SELECT u.* FROM ${kind}_members m JOIN users u ON u.id = m.user_id WHERE m.${kind}_id = ? ORDER BY m.rowid`).all(row.id) as any[]).map(toUser),
  }, row, me)
  /** Sends the whole thing to everyone on it. */
  function changed(id: number) {
    const row = db.prepare(`SELECT * FROM ${kind}s WHERE id = ?`).get(id), whole = full(row)
    if (o.personal) for (const user of people(id)) hub.send([user], o.event(full(row, user)))
    else hub.send(people(id), o.event(whole))
    o.changed?.(id)
    return whole
  }
  const free = (row: JointRow) => { if (o.bound?.(row)) throw new HttpError(400, `This ${noun} belongs to ${kind === 'desk' ? 'a group chat, which decides who’s on it' : 'a shared board'}.`); return row }
  function room(userId: number) {
    if ((db.prepare(`SELECT count(*) n FROM ${kind}_members${kind === 'desk' ? ' JOIN desks ON id = desk_id AND chat_id IS NULL' : ''} WHERE user_id = ?`).get(userId) as any).n >= MAX_MINE) throw new HttpError(400, `You have ${MAX_MINE} ${noun}s. Leave one first.`)
  }
  const enter = (id: number, userId: number) => db.prepare(`INSERT INTO ${kind}_members VALUES (?, ?)`).run(id, userId)
  /** Puts someone on it, if they aren't already. */
  function add(id: number, userId: number) {
    const on = people(id)
    if (on.includes(userId)) return full(db.prepare(`SELECT * FROM ${kind}s WHERE id = ?`).get(id), userId)
    free(db.prepare(`SELECT * FROM ${kind}s WHERE id = ?`).get(id) as any)
    room(userId)
    if (on.length >= most) throw new HttpError(400, o.max ? `This ${noun} is full. There’s room for ${most} players.` : `${noun[0].toUpperCase()}${noun.slice(1)}s hold up to ${most} people.`)
    enter(id, userId)
    o.joined?.(id, userId)
    return changed(id)
  }
  hub.adders[kind] = add
  const name = z.string().trim().min(1, `Give the ${noun} a name.`).max(60, 'Keep the name under 60 characters.')

  r.get(path, (req, res) => {
    res.json((db.prepare(`SELECT t.* FROM ${kind}s t JOIN ${kind}_members m ON m.${kind}_id = t.id WHERE m.user_id = ? ORDER BY t.id`).all(req.user.id) as any[]).map(row => full(row, req.user.id)))
  })
  r.post(path, (req, res) => {
    const body = parse(z.object({ name }), req.body), me = req.user.id
    room(me)
    const id = tx(db, () => {
      const made = db.prepare(`INSERT INTO ${kind}s (name, code, owner_id, created) VALUES (?, ?, ?, ?) RETURNING id`).get(body.name, newCode(), me, Date.now()) as any
      enter(made.id, me)
      o.made?.(made.id, req.body)
      return made.id as number
    })
    res.status(201).json(changed(id))
  })
  r.post(`${path}/join`, (req, res) => {
    const me = req.user.id
    const raw = parse(z.object({ code: z.string().max(40) }), req.body).code.toUpperCase().replace(/[^A-Z0-9]/g, '')
    limitCodes(String(me))
    const row = db.prepare(`SELECT * FROM ${kind}s WHERE code = ?`).get(`${raw.slice(0, 4)}-${raw.slice(4)}`) as any
    if (!row) throw new HttpError(404, `No ${noun} has this code. Check it, or ask for a new one.`)
    res.json(add(row.id, me))
  })
  r.patch(`${path}/:id`, (req, res) => {
    const row = free(jointFor(db, kind, idOf(req.params.id), req.user.id))
    db.prepare(`UPDATE ${kind}s SET name = ? WHERE id = ?`).run(parse(z.object({ name }), req.body).name, row.id)
    changed(row.id)
    res.status(204).end()
  })
  // The old code stops working. Whoever joined with it stays.
  r.post(`${path}/:id/code`, (req, res) => {
    const row = jointFor(db, kind, idOf(req.params.id), req.user.id)
    if (row.owner_id !== req.user.id) throw new HttpError(403, `Only the ${noun}’s owner can change the code.`)
    db.prepare(`UPDATE ${kind}s SET code = ? WHERE id = ?`).run(newCode(), row.id)
    changed(row.id)
    res.status(204).end()
  })
  // Leaving, or being removed by the owner. The last one out deletes it.
  r.delete(`${path}/:id/members/:user`, (req, res) => {
    const row = free(jointFor(db, kind, idOf(req.params.id), req.user.id)), who = idOf(req.params.user)
    if (who !== req.user.id && row.owner_id !== req.user.id) throw new HttpError(403, `Only the ${noun}’s owner can remove people.`)
    const left = tx(db, () => {
      db.prepare(`DELETE FROM ${kind}_members WHERE ${kind}_id = ? AND user_id = ?`).run(row.id, who)
      const heir = people(row.id)[0]
      if (heir === undefined) db.prepare(`DELETE FROM ${kind}s WHERE id = ?`).run(row.id)
      else if (row.owner_id === who) db.prepare(`UPDATE ${kind}s SET owner_id = ? WHERE id = ?`).run(heir, row.id)
      return heir !== undefined
    })
    o.left?.(row.id, who)
    hub.send([who], o.gone(row.id))
    if (left) changed(row.id)
    res.status(204).end()
  })
  return { router: r, people, changed, add }
}
