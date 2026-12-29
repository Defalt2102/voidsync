/** Uploaded avatars, images and videos shared in chats, and pictures in galleries. The files sit next to the database. */
import { randomBytes } from 'node:crypto'
import { copyFileSync, createWriteStream, linkSync, mkdirSync } from 'node:fs'
import { open, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { Router, type Request, type Response } from 'express'
import { z } from 'zod'
import type { DB } from './db.ts'
import { HttpError, parse, rateLimiter } from './http.ts'
import { idOf, jointFor, jointPeople } from './joint.ts'
import { memberIds } from './hub.ts'
import { dropPreviews, preview, SIDES } from './previews.ts'
import { findUser, toMe } from './users.ts'
import { called, ending, HEAD, PIECE, shareable, sniff, sniffSound } from '../shared/media.ts'
import type { Attachment, Me } from '../shared/types.ts'

const MB = 1024 * 1024
export const maxUpload = () => (Number(process.env.MAX_UPLOAD_MB) || 50) * MB
const QUOTA = 2048 * MB
const DAY = 24 * 3600_000
/** Earlier avatars a person can go back to. */
const MAX_PAST = 10

export function files(db: DB, dir: string, changed: (me: Me) => void) {
  mkdirSync(dir, { recursive: true })
  const r = Router()
  /** Set by forge.ts: whether someone may see a picture that was made there. */
  const more: { made: (id: string, me: number) => boolean } = { made: () => false }
  const limit = rateLimiter(60, 10 * 60_000, 'That’s a lot of uploads. Wait a few minutes and try again.')
  /** People drop whole folders into a gallery. */
  const limitPics = rateLimiter(1200, 10 * 60_000, 'That’s a lot of pictures. Wait a few minutes and try again.')
  const drop = async (id: string) => { db.prepare('DELETE FROM files WHERE id = ?').run(id); await rm(join(dir, id), { force: true }); await dropPreviews(join(dir, id)) }

  /** Files arriving in pieces, in any order. Forgotten after an hour without news. */
  const arriving = new Map<string, { user: number; size: number; got: Set<number>; seen: number }>()
  const pathOf = (id: string) => join(dir, id)
  const used = (user: number) => (db.prepare('SELECT coalesce(sum(size), 0) used FROM files WHERE user_id = ?').get(user) as any).used + [...arriving.values()].reduce((n, a) => n + (a.user === user ? a.size : 0), 0)
  const tooBig = (max: number) => new HttpError(413, `That file is too big. The limit is ${Math.floor(max / MB)} MB.`)
  const forget = async (id: string) => { arriving.delete(id); await rm(pathOf(id), { force: true }) }
  const lost = () => new HttpError(404, 'The upload was cut off. Try again.')
  function mine(req: Request) {
    const id = String(req.params.id), a = arriving.get(id)
    if (!a || a.user !== req.user.id) throw lost()
    a.seen = Date.now()
    return { id, a }
  }
  r.post('/uploads', async (req, res) => {
    const { size } = parse(z.object({ size: z.number().int().positive() }), req.body), id = randomBytes(16).toString('hex')
    for (const [id, a] of arriving) if (a.seen < Date.now() - 3600_000) await forget(id)
    if (size > maxUpload()) throw tooBig(maxUpload())
    if (used(req.user.id) + size > QUOTA) throw new HttpError(413, 'You’ve used up your 2 GB of uploads on this server.')
    if ([...arriving.values()].filter(a => a.user === req.user.id).length >= 30) throw new HttpError(429, 'That’s a lot of uploads at once. Wait until some are done.')
    arriving.set(id, { user: req.user.id, size, got: new Set(), seen: Date.now() })
    try { await (await open(pathOf(id), 'wx')).close() } catch (e) { arriving.delete(id); throw e }
    res.status(201).json({ id })
  })
  r.put('/uploads/:id/:n', async (req, res) => {
    const { id, a } = mine(req), n = parse(z.coerce.number().int().min(0).max(Math.ceil(a.size / PIECE) - 1), req.params.n), want = Math.min(PIECE, a.size - n * PIECE), parts: Buffer[] = []
    let size = 0
    try { for await (const c of req) { size += c.length; if (size > want) break; parts.push(c) } } catch { throw lost() }
    if (size !== want) throw new HttpError(400, 'The upload was cut off. Try again.')
    const f = await open(pathOf(id), 'r+').catch(() => { throw lost() })
    try { await f.writev(parts, n * PIECE) } finally { await f.close() }
    a.got.add(n)
    res.status(204).end()
  })
  r.delete('/uploads/:id', async (req, res) => { await forget(mine(req).id); res.status(204).end() })
  /** One that arrived in pieces, now that it's all here. */
  async function whole(req: Request, o: { max: number; type: RegExp; wrong: string; sound?: boolean }) {
    const from = String(req.query.from), a = arriving.get(from)
    if (!a || a.user !== req.user.id || a.got.size !== Math.ceil(a.size / PIECE)) throw lost()
    // From here on it's this request's.
    arriving.delete(from)
    try {
      if (a.size > o.max) throw tooBig(o.max)
      const f = await open(pathOf(from)), head = Buffer.alloc(HEAD)
      try { await f.read(head, 0, HEAD, 0) } finally { await f.close() }
      const type = (o.sound ? sniffSound : sniff)(head)
      if (!shareable(type) || !o.type.test(type)) throw new HttpError(415, o.wrong)
      // A name nobody has seen before.
      const id = randomBytes(16).toString('hex')
      await rename(pathOf(from), pathOf(id))
      return { id, type, size: a.size }
    } catch (e) { await forget(from); throw e }
  }

  /** Streams the request body to disk, so big videos never sit in memory. With `from`, takes one that came in pieces. */
  async function save(req: Request, o: { conversation: number | null; gallery?: number; room?: number; role?: 'back' | 'sticker' | 'cover' | 'group' | 'made'; max: number; type: RegExp; w: number; h: number; wrong: string; sound?: boolean }) {
    ;(o.gallery || o.role === 'sticker' ? limitPics : limit)(String(req.user.id))
    const add = (id: string, type: string, size: number) => db.prepare('INSERT INTO files (id, user_id, conversation_id, gallery_id, room_id, role, used, type, size, w, h, created, name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, req.user.id, o.conversation, o.gallery ?? null, o.room ?? null, o.role ?? null, o.role ? 1 : 0, type, size, o.w, o.h, Date.now(), typeof req.query.name === 'string' ? called(req.query.name) || null : null)
    if (req.query.from) { const f = await whole(req, o); add(f.id, f.type, f.size); return f.id }
    if (Number(req.headers['content-length']) > o.max) throw tooBig(o.max)
    if (used(req.user.id) + (Number(req.headers['content-length']) || 0) > QUOTA) throw new HttpError(413, 'You’ve used up your 2 GB of uploads on this server.')
    const id = randomBytes(16).toString('hex'), path = join(dir, id)
    let size = 0, head = Buffer.alloc(0)
    try {
      await pipeline(req, new Transform({
        transform(chunk: Buffer, _enc, done) {
          size += chunk.length
          if (head.length < HEAD) head = Buffer.concat([head, chunk.subarray(0, HEAD)])
          done(size > o.max ? tooBig(o.max) : null, chunk)
        },
      }), createWriteStream(path, { flags: 'wx' }))
      const type = (o.sound ? sniffSound : sniff)(head)
      if (!shareable(type) || !o.type.test(type)) throw new HttpError(415, o.wrong)
      add(id, type, size)
      return id
    } catch (e) {
      await rm(path, { force: true })
      if (e instanceof HttpError) throw e
      console.error(e)
      throw new HttpError(400, 'The upload was cut off. Try again.')
    }
  }

  /** Keeps something Discord sent, for someone's chat or collection. Null if it isn't a picture or video, or too much. */
  async function bring(body: ReadableStream<Uint8Array>, o: { user: number; conversation: number | null; role?: 'saved'; w: number; h: number; name?: string }): Promise<{ id: string; type: string } | null> {
    const id = randomBytes(16).toString('hex'), path = join(dir, id), max = Math.min(maxUpload(), QUOTA - used(o.user))
    let size = 0, head = Buffer.alloc(0)
    try {
      await pipeline(Readable.fromWeb(body as any), new Transform({
        transform(chunk: Buffer, _enc, done) {
          size += chunk.length
          if (head.length < HEAD) head = Buffer.concat([head, chunk.subarray(0, HEAD)])
          done(size > max ? tooBig(max) : null, chunk)
        },
      }), createWriteStream(path, { flags: 'wx' }))
      const type = sniff(head)
      if (!shareable(type) || !/^(image|video)\//.test(type)) throw new HttpError(415, 'Not a picture or video.')
      db.prepare('INSERT INTO files (id, user_id, conversation_id, role, used, type, size, w, h, created, name) VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)').run(id, o.user, o.conversation, o.role ?? null, type, size, o.w, o.h, Date.now(), called(o.name ?? '') || null)
      return { id, type }
    } catch { await rm(path, { force: true }); return null }
  }

  r.post('/conversations/:id/files', async (req, res) => {
    const id = parse(z.coerce.number().int().positive(), req.params.id)
    if (!memberIds(db, id).includes(req.user.id)) throw new HttpError(404, 'That chat doesn’t exist, or you’re not in it.')
    const side = z.coerce.number().int().min(1).max(20_000)
    const { w, h } = parse(z.object({ w: side, h: side }), req.query)
    res.status(201).json({ id: await save(req, { conversation: id, max: maxUpload(), type: /./, w, h, wrong: 'Share a PNG, JPG, GIF, WebP or AVIF image, or a video such as MP4, MOV, WebM or MKV.' }) })
  })

  r.post('/gallerys/:id/files', async (req, res) => {
    const g = jointFor(db, 'gallery', idOf(req.params.id), req.user.id), side = z.coerce.number().int().min(1).max(20_000)
    const { w, h } = parse(z.object({ w: side, h: side }), req.query)
    res.status(201).json({ id: await save(req, { conversation: null, gallery: g.id, max: maxUpload(), type: /^(image|video)\//, w, h, wrong: 'That isn’t a picture or video VoidSync can keep.' }) })
  })

  r.post('/rooms/:id/files', async (req, res) => {
    const room = jointFor(db, 'room', idOf(req.params.id), req.user.id), side = z.coerce.number().int().min(1).max(20_000)
    const { w, h } = parse(z.object({ w: side, h: side }), req.query)
    res.status(201).json({ id: await save(req, { conversation: null, room: room.id, max: maxUpload(), type: /^(image|video)\//, w, h, wrong: 'Share a PNG, JPG, GIF, WebP or AVIF image, or a video such as MP4, MOV, WebM or MKV.' }) })
  })

  r.post('/rooms/:id/sound-files', async (req, res) => {
    const room = jointFor(db, 'room', idOf(req.params.id), req.user.id)
    res.status(201).json({ id: await save(req, { conversation: null, room: room.id, max: maxUpload(), type: /^audio\//, sound: true, w: 1, h: 1, wrong: 'That isn’t a sound file VoidSync knows. MP3, M4A, FLAC, WAV, OGG and WebM work.' }) })
  })

  /** A background others get to see, as it's part of a theme someone hands around. */
  const inTheme = (id: string) => !!db.prepare('SELECT 1 FROM themes WHERE instr(data, ?)').get(id)
  /** Whoever calls this has checked that it's allowed. */
  function give(id: string, res: Response) {
    const f = db.prepare('SELECT type, name FROM files WHERE id = ?').get(id) as any
    if (!f) throw new HttpError(404, 'That file isn’t available.')
    // Read when it's saved, here (`nameIn` in web/src/lib/save.ts) and by the browser's own menu.
    if (f.name) res.set('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(`${f.name}.${ending(f.type)}`).replace(/['()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`)
    res.set({ 'Content-Type': f.type, 'Cache-Control': 'private, max-age=31536000, immutable' })
    res.sendFile(id, { root: dir, cacheControl: false }, () => {})
  }
  /** Whether someone may load a file. */
  function sees(id: string, me: number): boolean {
    const f = db.prepare('SELECT * FROM files WHERE id = ?').get(id) as any
    // Avatars are for everyone signed in, shared files only for people in that chat.
    // Earlier avatars only for the person they show.
    return !!f && !!(f.gallery_id ? jointPeople(db, 'gallery', f.gallery_id).includes(me) : f.room_id ? jointPeople(db, 'room', f.room_id).includes(me) : f.conversation_id ? memberIds(db, f.conversation_id).includes(me) : f.role === 'sticker' || (f.role === 'made' && more.made(id, me)) || f.user_id === me || (f.role === 'back' ? inTheme(id) : f.role === 'cover' ? findUser(db, f.user_id).cover === id : findUser(db, f.user_id).avatar === id))
  }
  r.get('/files/:id', (req, res) => {
    const id = parse(z.string().regex(/^[0-9a-f]{32}$/), req.params.id)
    if (!sees(id, req.user.id)) throw new HttpError(404, 'That file isn’t available.')
    give(id, res)
  })

  /** The same, no larger than it's shown. */
  r.get('/files/:id/small/:side', async (req, res) => {
    const id = parse(z.string().regex(/^[0-9a-f]{32}$/), req.params.id), side = Number(req.params.side)
    if (!SIDES.includes(side) || !sees(id, req.user.id)) throw new HttpError(404, 'That file isn’t available.')
    const { type } = db.prepare('SELECT type FROM files WHERE id = ?').get(id) as any, path = await preview(join(dir, id), type, side)
    if (path === join(dir, id)) return give(id, res)
    res.set({ 'Content-Type': 'image/webp', 'Cache-Control': 'private, max-age=31536000, immutable' })
    res.sendFile(path, { cacheControl: false, dotfiles: 'allow' }, () => {})
  })

  /** A picture the server got itself, for a Stable Diffusion block. It goes with `drop`. */
  async function put(buf: Buffer, o: { user: number; w: number; h: number; name: string }): Promise<string> {
    const type = sniff(buf.subarray(0, HEAD)), id = randomBytes(16).toString('hex')
    if (!type?.startsWith('image/') || !shareable(type)) throw new Error('That isn’t a picture.')
    await writeFile(join(dir, id), buf, { flag: 'wx' })
    db.prepare("INSERT INTO files (id, user_id, role, used, type, size, w, h, created, name) VALUES (?, ?, 'made', 1, ?, ?, ?, ?, ?, ?)").run(id, o.user, type, buf.length, o.w, o.h, Date.now(), called(o.name) || null)
    return id
  }

  const past = (userId: number) => (db.prepare('SELECT f.id FROM files f JOIN users u ON u.id = f.user_id WHERE f.user_id = ? AND f.conversation_id IS NULL AND f.gallery_id IS NULL AND f.room_id IS NULL AND f.role IS NULL AND f.used = 1 AND f.id IS NOT u.avatar ORDER BY f.created DESC').all(userId) as any[]).map(f => f.id as string)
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

  // The banner on top of a profile. Only the one that's worn is kept.
  async function setCover(userId: number, id: string | null) {
    const old = findUser(db, userId).cover
    db.prepare('UPDATE users SET cover = ? WHERE id = ?').run(id, userId)
    if (old) await drop(old)
    const me = toMe(findUser(db, userId))
    changed(me)
    return me
  }
  r.put('/me/cover', async (req, res) => { res.json(await setCover(req.user.id, await save(req, { conversation: null, role: 'cover', max: 8 * MB, type: /^image\//, w: 1, h: 1, wrong: 'Pick a PNG, JPG, GIF, WebP or AVIF image.' }))) })
  r.delete('/me/cover', async (req, res) => { res.json(await setCover(req.user.id, null)) })

  r.post('/me/backgrounds', async (req, res) => {
    res.status(201).json({ id: await save(req, { conversation: null, role: 'back', max: 12 * MB, type: /^image\//, w: 1, h: 1, wrong: 'Pick a PNG, JPG, GIF, WebP or AVIF image.' }) })
  })
  /** The background of someone's theme, for good. Theirs may go. */
  r.post('/me/backgrounds/copy', (req, res) => {
    const { file } = parse(z.object({ file: z.string().regex(/^[0-9a-f]{32}$/) }), req.body), f = db.prepare("SELECT user_id FROM files WHERE id = ? AND role = 'back'").get(file) as any
    if (f?.user_id === req.user.id) return void res.json({ id: file })
    const id = f && inTheme(file) ? again(file, null, req.user.id, 'back') : null
    if (!id) throw new HttpError(404, 'That background is gone.')
    limit(String(req.user.id))
    res.status(201).json({ id })
  })

  /** Removes uploads that were never sent, and files whose chat is gone. */
  async function clean() {
    db.prepare('DELETE FROM files WHERE used = 0 AND created < ?').run(Date.now() - DAY)
    // Backgrounds nobody wears or handed around, and stickers that are in no pack and no message.
    db.prepare("DELETE FROM files WHERE role = 'back' AND created < ? AND NOT EXISTS (SELECT 1 FROM users WHERE instr(look, files.id)) AND NOT EXISTS (SELECT 1 FROM themes WHERE instr(data, files.id))").run(Date.now() - DAY)
    db.prepare("DELETE FROM files WHERE role = 'sticker' AND created < ? AND NOT EXISTS (SELECT 1 FROM stickers WHERE id = files.id AND gone = 0) AND NOT EXISTS (SELECT 1 FROM messages WHERE attachment LIKE '{\"kind\":\"sticker\"%' AND instr(attachment, files.id)) AND NOT EXISTS (SELECT 1 FROM room_notes WHERE attachment LIKE '{\"kind\":\"sticker\"%' AND instr(attachment, files.id))").run(Date.now() - DAY)
    db.prepare("DELETE FROM files WHERE role = 'cover' AND created < ? AND id NOT IN (SELECT cover FROM users WHERE cover IS NOT NULL)").run(Date.now() - DAY)
    // Films nobody has on their list anymore. An hour, so that emptying a list can be undone. And none stays for longer than a week.
    db.prepare("DELETE FROM files WHERE role = 'film' AND (created < ? OR created < ? AND NOT EXISTS (SELECT 1 FROM rooms WHERE id = files.room_id AND (instr(coalesce(state, ''), files.id) OR instr(queue, files.id))))").run(Date.now() - 7 * DAY, Date.now() - DAY / 24)
    const keep = new Set((db.prepare('SELECT id FROM files').all() as any[]).map(f => f.id))
    for (const name of await readdir(dir)) {
      if (keep.has(name.slice(0, 32)) || !/^[0-9a-f]{32}(\.\d+(\.part)?)?$/.test(name)) continue
      // An upload in progress has no row yet.
      const s = await stat(join(dir, name)).catch(() => null)
      if (s && s.mtimeMs < Date.now() - DAY) await rm(join(dir, name), { force: true })
    }
  }
  const tidy = () => void clean().catch(e => console.error('Cleaning up uploads failed:', e))
  tidy()
  setInterval(tidy, DAY).unref()

  /** Turns an upload into a message attachment. Each upload can be sent once, by its owner, in its chat. */
  function claimIn(where: 'conversation_id' | 'room_id', id: string, userId: number, place: number, thumb?: string): Attachment {
    const f = db.prepare(`UPDATE files SET used = 1 WHERE id = ? AND user_id = ? AND ${where} = ? AND used = 0 RETURNING *`).get(id, userId, place) as any
    if (!f) throw new HttpError(400, 'That upload has expired. Add the file again.')
    const small = thumb && f.type.startsWith('image/') && db.prepare(`UPDATE files SET used = 1 WHERE id = ? AND user_id = ? AND ${where} = ? AND used = 0 AND type LIKE 'image/%' RETURNING id`).get(thumb, userId, place)
    return { kind: f.type.startsWith('video/') ? 'video' : 'image', src: `/api/files/${id}`, ...(small && { thumb: `/api/files/${thumb}` }), w: f.w, h: f.h, title: '' }
  }
  const claim = (id: string, userId: number, conversation: number, thumb?: string) => claimIn('conversation_id', id, userId, conversation, thumb)
  const claimForRoom = (id: string, userId: number, room: number, thumb?: string) => claimIn('room_id', id, userId, room, thumb)
  /** A song someone brought to a radio. It stays until it's taken off the playlist. */
  function keepSound(id: string, userId: number, room: number) {
    if (!db.prepare("UPDATE files SET used = 1 WHERE id = ? AND user_id = ? AND room_id = ? AND used = 0 AND type LIKE 'audio/%' RETURNING id").get(id, userId, room)) throw new HttpError(400, 'That upload has expired. Add the file again.')
  }
  /** A video or song someone put on in a watchroom. It goes once nothing plays it anymore, see `clean`. */
  function keepFilm(id: string, userId: number, room: number): { url: string } {
    const f = db.prepare("UPDATE files SET used = 1, role = 'film' WHERE id = ? AND user_id = ? AND room_id = ? AND used = 0 AND (type LIKE 'video/%' OR type LIKE 'audio/%') RETURNING type").get(id, userId, room) as any
    if (!f) throw new HttpError(400, 'That upload has expired. Add the file again.')
    return { url: `/api/files/${id}${f.type.startsWith('audio/') ? '#audio' : ''}` }
  }
  const isFilm = (url: string, room: number) => !!db.prepare("SELECT 1 FROM files WHERE id = ? AND room_id = ? AND role = 'film'").get(url.slice(11, 43), room)
  /** Deletes what was attached to a message. */
  const release = (a: { src: string; thumb?: string }) => { for (const src of [a.src, a.thumb]) if (src) void drop(src.split('/').at(-1)!).catch(e => console.error('Deleting a file failed:', e)) }
  /** Keeps an upload in its gallery, and tells its type. Works again for a day after the picture was removed, for undoing that. */
  function keep(id: string, gallery: number): string {
    const f = db.prepare('UPDATE files SET used = 1 WHERE id = ? AND gallery_id = ? AND used = 0 RETURNING type').get(id, gallery) as any
    if (!f) throw new HttpError(400, 'That upload has expired. Add the picture again.')
    return f.type
  }
  const letGo = (id: string) => void db.prepare('UPDATE files SET used = 0, created = ? WHERE id = ?').run(Date.now(), id)
  /** The same file once more, for a copied gallery. Null if it's gone. */
  function again(id: string, gallery: number | null, userId: number, role: string | null = null): string | null {
    const f = db.prepare('SELECT * FROM files WHERE id = ?').get(id) as any, copy = randomBytes(16).toString('hex')
    if (!f) return null
    const { used } = db.prepare('SELECT coalesce(sum(size), 0) used FROM files WHERE user_id = ?').get(userId) as any
    if (used + f.size > QUOTA) throw new HttpError(413, 'You’ve used up your 2 GB of uploads on this server, so these pictures can’t be copied.')
    // Two names for the same file take no more room, where the disk can do that.
    try { linkSync(join(dir, id), join(dir, copy)) } catch { try { copyFileSync(join(dir, id), join(dir, copy)) } catch { return null } }
    db.prepare('INSERT INTO files (id, user_id, gallery_id, role, type, size, w, h, used, created, name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)').run(copy, userId, gallery, role, f.type, f.size, f.w, f.h, Date.now(), f.name)
    return copy
  }
  /** A picture for someone's collection: a copy of their own, so it stays when it leaves the gallery. One that's a copy already is kept on. Null if it's gone. */
  function collect(id: string, me: number): string | null {
    const f = db.prepare("SELECT user_id, role, type FROM files WHERE id = ? AND type LIKE 'image/%'").get(id) as any
    if (!f || !sees(id, me)) return null
    if (f.role !== 'saved') return again(id, null, me, 'saved')
    db.prepare('UPDATE files SET used = 1 WHERE id = ?').run(id)
    return id
  }
  return { router: r, more, put, give, save, bring, pathOf, drop, claim, claimForRoom, keepSound, keepFilm, isFilm, release, keep, letGo, again, collect }
}
