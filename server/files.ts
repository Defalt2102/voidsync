/** Uploaded avatars, and images and videos shared in chats. The files sit next to the database. */
import { randomBytes } from 'node:crypto'
import { createWriteStream, mkdirSync } from 'node:fs'
import { readdir, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { Router, type Request } from 'express'
import { z } from 'zod'
import type { DB } from './db.ts'
import { HttpError, parse, rateLimiter } from './http.ts'
import { memberIds } from './hub.ts'
import { findUser, toMe } from './users.ts'
import type { Attachment, Me } from '../shared/types.ts'

const MB = 1024 * 1024
export const maxUpload = () => (Number(process.env.MAX_UPLOAD_MB) || 50) * MB
const QUOTA = 2048 * MB
const DAY = 24 * 3600_000
/** Earlier avatars a person can go back to. */
const MAX_PAST = 10

/** Reads the type from the content itself. What the browser claims doesn't count. */
export function sniff(b: Buffer): string | null {
  const s = b.toString('latin1')
  if (s.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png'
  if (s.startsWith('\xff\xd8\xff')) return 'image/jpeg'
  if (/^GIF8[79]a/.test(s)) return 'image/gif'
  if (s.startsWith('RIFF') && s.slice(8, 12) === 'WEBP') return 'image/webp'
  if (s.startsWith('\x1a\x45\xdf\xa3')) return 'video/webm'
  if (s.slice(4, 8) !== 'ftyp') return null
  const brand = s.slice(8, 12)
  if (/^avi[fs]$/.test(brand)) return 'image/avif'
  return /^(isom|iso\d|mp4\d|avc1|M4V |dash|MSNV|qt  )$/.test(brand) ? 'video/mp4' : null
}

export function files(db: DB, dir: string, changed: (me: Me) => void) {
  mkdirSync(dir, { recursive: true })
  const r = Router()
  const limit = rateLimiter(60, 10 * 60_000, 'That’s a lot of uploads. Wait a few minutes and try again.')
  const drop = async (id: string) => { db.prepare('DELETE FROM files WHERE id = ?').run(id); await rm(join(dir, id), { force: true }) }

  /** Streams the request body to disk, so big videos never sit in memory. */
  async function save(req: Request, o: { conversation: number | null; max: number; type: RegExp; w: number; h: number; wrong: string }) {
    limit(String(req.user.id))
    const tooBig = () => new HttpError(413, `That file is too big. The limit is ${Math.floor(o.max / MB)} MB.`)
    if (Number(req.headers['content-length']) > o.max) throw tooBig()
    const { used } = db.prepare('SELECT coalesce(sum(size), 0) used FROM files WHERE user_id = ?').get(req.user.id) as any
    if (used + (Number(req.headers['content-length']) || 0) > QUOTA) throw new HttpError(413, 'You’ve used up your 2 GB of uploads on this server.')
    const id = randomBytes(16).toString('hex'), path = join(dir, id)
    let size = 0, head = Buffer.alloc(0)
    try {
      await pipeline(req, new Transform({
        transform(chunk: Buffer, _enc, done) {
          size += chunk.length
          if (head.length < 32) head = Buffer.concat([head, chunk.subarray(0, 32)])
          done(size > o.max ? tooBig() : null, chunk)
        },
      }), createWriteStream(path, { flags: 'wx' }))
      const type = sniff(head)
      if (!type || !o.type.test(type)) throw new HttpError(415, o.wrong)
      db.prepare('INSERT INTO files (id, user_id, conversation_id, type, size, w, h, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(id, req.user.id, o.conversation, type, size, o.w, o.h, Date.now())
      return id
    } catch (e) {
      await rm(path, { force: true })
      if (e instanceof HttpError) throw e
      console.error(e)
      throw new HttpError(400, 'The upload was cut off. Try again.')
    }
  }

  r.post('/conversations/:id/files', async (req, res) => {
    const id = parse(z.coerce.number().int().positive(), req.params.id)
    if (!memberIds(db, id).includes(req.user.id)) throw new HttpError(404, 'That chat doesn’t exist, or you’re not in it.')
    const side = z.coerce.number().int().min(1).max(20_000)
    const { w, h } = parse(z.object({ w: side, h: side }), req.query)
    res.status(201).json({ id: await save(req, { conversation: id, max: maxUpload(), type: /./, w, h, wrong: 'Share a PNG, JPG, GIF, WebP or AVIF image, or an MP4, MOV or WebM video.' }) })
  })

  r.get('/files/:id', (req, res) => {
    const id = parse(z.string().regex(/^[0-9a-f]{32}$/), req.params.id)
    const f = db.prepare('SELECT * FROM files WHERE id = ?').get(id) as any
    // Avatars are for everyone signed in, shared files only for people in that chat.
    // Earlier avatars only for the person they show.
    const allowed = f && (f.conversation_id ? memberIds(db, f.conversation_id).includes(req.user.id) : f.user_id === req.user.id || findUser(db, f.user_id).avatar === id)
    if (!allowed) throw new HttpError(404, 'That file isn’t available.')
    res.set({ 'Content-Type': f.type, 'Cache-Control': 'private, max-age=31536000, immutable' })
    res.sendFile(id, { root: dir, cacheControl: false }, () => {})
  })

  const past = (userId: number) => (db.prepare('SELECT f.id FROM files f JOIN users u ON u.id = f.user_id WHERE f.user_id = ? AND f.conversation_id IS NULL AND f.used = 1 AND f.id IS NOT u.avatar ORDER BY f.created DESC').all(userId) as any[]).map(f => f.id as string)
  function earlier(req: Request) {
    const id = String(req.params.id)
    if (!past(req.user.id).includes(id)) throw new HttpError(404, 'That picture is gone.')
    return id
  }
  async function setAvatar(userId: number, id: string | null) {
    const old = findUser(db, userId).avatar, now = Date.now()
    db.prepare('UPDATE users SET avatar = ? WHERE id = ?').run(id, userId)
    // Ordered by when each was last worn.
    const worn = db.prepare('UPDATE files SET used = 1, created = ? WHERE id = ?')
    if (old) worn.run(now - 1, old)
    if (id) worn.run(now, id)
    for (const f of past(userId).slice(MAX_PAST)) await drop(f)
    const me = toMe(findUser(db, userId))
    changed(me)
    return me
  }
  r.put('/me/avatar', async (req, res) => {
    const id = await save(req, { conversation: null, max: 4 * MB, type: /^image\//, w: 1, h: 1, wrong: 'Pick a PNG, JPG, GIF, WebP or AVIF image.' })
    res.json(await setAvatar(req.user.id, id))
  })
  r.get('/me/avatars', (req, res) => { res.json(past(req.user.id).slice(0, MAX_PAST).map(id => `/api/files/${id}`)) })
  r.put('/me/avatar/:id', async (req, res) => { res.json(await setAvatar(req.user.id, earlier(req))) })
  r.delete('/me/avatars/:id', async (req, res) => {
    await drop(earlier(req))
    changed(toMe(findUser(db, req.user.id)))
    res.status(204).end()
  })
  r.delete('/me/avatar', async (req, res) => { res.json(await setAvatar(req.user.id, null)) })

  /** Removes uploads that were never sent, and files whose chat is gone. */
  async function clean() {
    db.prepare('DELETE FROM files WHERE used = 0 AND created < ?').run(Date.now() - DAY)
    const keep = new Set((db.prepare('SELECT id FROM files').all() as any[]).map(f => f.id))
    for (const name of await readdir(dir)) {
      if (keep.has(name) || !/^[0-9a-f]{32}$/.test(name)) continue
      // An upload in progress has no row yet.
      const s = await stat(join(dir, name)).catch(() => null)
      if (s && s.mtimeMs < Date.now() - DAY) await rm(join(dir, name), { force: true })
    }
  }
  const tidy = () => void clean().catch(e => console.error('Cleaning up uploads failed:', e))
  tidy()
  setInterval(tidy, DAY).unref()

  /** Turns an upload into a message attachment. Each upload can be sent once, by its owner, in its chat. */
  function claim(id: string, userId: number, conversationId: number): Attachment {
    const f = db.prepare('UPDATE files SET used = 1 WHERE id = ? AND user_id = ? AND conversation_id = ? AND used = 0 RETURNING *').get(id, userId, conversationId) as any
    if (!f) throw new HttpError(400, 'That upload has expired. Add the file again.')
    return { kind: f.type.startsWith('video/') ? 'video' : 'image', src: `/api/files/${id}`, w: f.w, h: f.h, title: '' }
  }
  /** Deletes what was attached to a message. */
  const release = (src: string) => void drop(src.split('/').at(-1)!).catch(e => console.error('Deleting a file failed:', e))
  return { router: r, claim, release }
}
