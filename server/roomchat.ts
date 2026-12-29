/** What people in a watchroom write to each other. It's gone after a day, pictures included. */
import { Router } from 'express'
import { z } from 'zod'
import { tx, type DB } from './db.ts'
import { gif } from './gifs.ts'
import { asArt, asAway, filesOf, oneArt, oneAway, oneFile, stack, stacked } from './stack.ts'
import { HttpError, parse, rateLimiter } from './http.ts'
import type { Hub } from './hub.ts'
import { idOf, jointFor, jointPeople } from './joint.ts'
import { findUser, toUser } from './users.ts'
import type { Attachment, Quote, RoomNote } from '../shared/types.ts'

export const NOTES_LAST = 24 * 3600_000
const MOST = 300
const outgoing = z.object({
  body: z.string().trim().max(1000, 'Keep it under 500 characters.').default(''),
  attachment: z.union([oneFile, stack, z.object({ gif }), oneArt, oneAway, z.object({ sticker: z.string().max(40) })]).optional(),
  replyTo: z.number().int().positive().optional(),
}).refine(m => m.body || m.attachment, 'Write something first.')

export function roomChat(db: DB, hub: Hub, files: { claimForRoom: (file: string, userId: number, room: number, thumb?: string) => Attachment; release: (a: { src: string; thumb?: string }) => void }) {
  const r = Router()
  const limit = rateLimiter(15, 10_000, 'You’re sending messages very fast. Take a breath and try again.')
  /** Shortened, and gone once the message it answers is. */
  const quoted = (room: number, id: number | null): Quote | null => {
    const q = id && db.prepare('SELECT id, user_id, body, attachment FROM room_notes WHERE room_id = ? AND id = ?').get(room, id) as any
    return q ? { id: q.id, userId: q.user_id, body: q.body.slice(0, 200), kind: q.attachment ? JSON.parse(q.attachment).kind : null } : null
  }
  const toNote = (row: any): RoomNote => ({ id: row.id, userId: row.user_id, body: row.body, attachment: row.attachment ? JSON.parse(row.attachment) : null, createdAt: row.created, ...(row.reply_to && { reply: quoted(row.room_id, row.reply_to) }) })
  /** The file goes with its message. */
  const drop = (row: any) => { for (const f of filesOf(row.attachment && JSON.parse(row.attachment))) files.release(f) }

  r.get('/rooms/:id/notes', (req, res) => {
    const room = jointFor(db, 'room', idOf(req.params.id), req.user.id)
    const rows = db.prepare('SELECT * FROM room_notes WHERE room_id = ? AND created > ? ORDER BY id DESC LIMIT ?').all(room.id, Date.now() - NOTES_LAST, MOST) as any[]
    // Some of them may have left since.
    res.json({ notes: rows.reverse().map(toNote), people: [...new Set(rows.map(n => n.user_id as number))].map(id => toUser(findUser(db, id))) })
  })
  r.post('/rooms/:id/notes', (req, res) => {
    const room = jointFor(db, 'room', idOf(req.params.id), req.user.id), me = req.user.id, { body, attachment: a, replyTo } = parse(outgoing, req.body)
    limit(String(me))
    const attachment: Attachment | null = !a ? null : 'stack' in a ? tx(db, () => stacked(a.stack, (file, thumb) => files.claimForRoom(file, me, room.id, thumb))) : 'file' in a ? { ...files.claimForRoom(a.file, me, room.id, a.thumb), ...(a.explicit && { explicit: true }) } : 'away' in a ? asAway(a) : 'gif' in a ? { kind: 'gif', ...a.gif } : 'sticker' in a ? hub.sticker(a.sticker, me)
      : asArt(a.art)
    const note = toNote(db.prepare('INSERT INTO room_notes (room_id, user_id, body, attachment, created, reply_to) VALUES (?, ?, ?, ?, ?, ?) RETURNING *').get(room.id, me, body, attachment && JSON.stringify(attachment), Date.now(), quoted(room.id, replyTo ?? null)?.id ?? null))
    hub.send(jointPeople(db, 'room', room.id), { t: 'room-note', room: room.id, note, from: toUser(findUser(db, me)) })
    res.status(201).json(note)
  })
  r.delete('/rooms/:id/notes/:note', (req, res) => {
    const room = jointFor(db, 'room', idOf(req.params.id), req.user.id), row = db.prepare('SELECT * FROM room_notes WHERE room_id = ? AND id = ?').get(room.id, idOf(req.params.note)) as any
    if (!row) return void res.status(204).end()
    if (row.user_id !== req.user.id && room.owner_id !== req.user.id) throw new HttpError(403, 'You can only delete your own messages.')
    db.prepare('DELETE FROM room_notes WHERE id = ?').run(row.id)
    drop(row)
    hub.send(jointPeople(db, 'room', room.id), { t: 'room-note-gone', room: room.id, id: row.id })
    res.status(204).end()
  })

  function forget() {
    try { for (const row of db.prepare('DELETE FROM room_notes WHERE created < ? RETURNING *').all(Date.now() - NOTES_LAST) as any[]) drop(row) } catch (e) { console.error('Clearing old room messages failed:', e) }
  }
  forget()
  setInterval(forget, 3600_000).unref()
  return r
}
