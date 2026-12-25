/** What people in a watchroom write to each other. It's gone after a day, pictures included. */
import { Router } from 'express'
import { z } from 'zod'
import { sharedArt } from './board.ts'
import type { DB } from './db.ts'
import { gif } from './gifs.ts'
import { HttpError, parse, rateLimiter } from './http.ts'
import type { Hub } from './hub.ts'
import { idOf, jointFor, jointPeople } from './joint.ts'
import { findUser, toUser } from './users.ts'
import type { Attachment, RoomNote } from '../shared/types.ts'

export const NOTES_LAST = 24 * 3600_000
const MOST = 300
const outgoing = z.object({
  body: z.string().trim().max(1000, 'Keep it under 500 characters.').default(''),
  attachment: z.union([z.object({ file: z.string().max(40), thumb: z.string().max(40).optional(), explicit: z.boolean().optional() }), z.object({ gif }), z.object({ art: sharedArt }), z.object({ sticker: z.string().max(40) })]).optional(),
}).refine(m => m.body || m.attachment, 'Write something first.')

export function roomChat(db: DB, hub: Hub, files: { claimForRoom: (file: string, userId: number, room: number, thumb?: string) => Attachment; release: (a: { src: string; thumb?: string }) => void }) {
  const r = Router()
  const limit = rateLimiter(15, 10_000, 'You’re sending messages very fast. Take a breath and try again.')
  const toNote = (row: any): RoomNote => ({ id: row.id, userId: row.user_id, body: row.body, attachment: row.attachment ? JSON.parse(row.attachment) : null, createdAt: row.created })
  /** The file goes with its message. */
  const drop = (row: any) => { const a = row.attachment && JSON.parse(row.attachment) as Attachment; if (a?.kind === 'image' || a?.kind === 'video') files.release(a) }

  r.get('/rooms/:id/notes', (req, res) => {
    const room = jointFor(db, 'room', idOf(req.params.id), req.user.id)
    const rows = db.prepare('SELECT * FROM room_notes WHERE room_id = ? AND created > ? ORDER BY id DESC LIMIT ?').all(room.id, Date.now() - NOTES_LAST, MOST) as any[]
    // Some of them may have left since.
    res.json({ notes: rows.reverse().map(toNote), people: [...new Set(rows.map(n => n.user_id as number))].map(id => toUser(findUser(db, id))) })
  })
  r.post('/rooms/:id/notes', (req, res) => {
    const room = jointFor(db, 'room', idOf(req.params.id), req.user.id), me = req.user.id, { body, attachment: a } = parse(outgoing, req.body)
    limit(String(me))
    const attachment: Attachment | null = !a ? null : 'file' in a ? { ...files.claimForRoom(a.file, me, room.id, a.thumb), ...(a.explicit && { explicit: true }) } : 'gif' in a ? { kind: 'gif', ...a.gif } : 'sticker' in a ? hub.sticker(a.sticker, me)
      : { kind: 'art', src: a.art.thumb, w: a.art.w, h: a.art.h, title: `${a.art.title} by ${a.art.artist}`.slice(0, 300), link: a.art.url, art: a.art, ...(a.art.explicit && { explicit: true }) }
    const note = toNote(db.prepare('INSERT INTO room_notes (room_id, user_id, body, attachment, created) VALUES (?, ?, ?, ?, ?) RETURNING *').get(room.id, me, body, attachment && JSON.stringify(attachment), Date.now()))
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
