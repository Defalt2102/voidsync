/**
 * Galleries: the pictures of a gallery block, or the single one of a frame. On a person's own boards they're theirs alone, on a shared board they belong
 * to everyone there. So each is tied to one block in one place, and becomes another one when the block is copied or taken elsewhere.
 * The files are in files.ts. Tables and addresses are called `gallerys`, like the others in joint.ts.
 */
import { Router } from 'express'
import { z } from 'zod'
import { tx, type DB } from './db.ts'
import { sharedArt } from './board.ts'
import type { files } from './files.ts'
import { HttpError, parse, rateLimiter } from './http.ts'
import type { Hub } from './hub.ts'
import { idOf, jointFor, jointPeople, newCode, type JointRow } from './joint.ts'
import { toUser } from './users.ts'
import type { Gallery, Pic, Place } from '../shared/types.ts'

const MAX_PICS = 500, MAX_MINE = 1000, DAY = 24 * 3600_000
/** How long pictures stay after their block was removed. */
const KEPT = 30 * DAY
const toPic = (r: any): Pic => ({ ...JSON.parse(r.data), id: r.id, by: r.by, pos: r.pos })
const fileOf = (src?: string) => src?.match(/^\/api\/files\/([0-9a-f]{32})$/)?.[1]

export function galleries(db: DB, hub: Hub, uploads: Pick<ReturnType<typeof files>, 'keep' | 'letGo' | 'again'>) {
  const r = Router()
  const people = (id: number) => jointPeople(db, 'gallery', id)
  const rowOf = (id: number) => db.prepare('SELECT * FROM gallerys WHERE id = ?').get(id) as JointRow | undefined
  const picsOf = (id: number) => db.prepare('SELECT * FROM gallery_pics WHERE gallery_id = ? ORDER BY pos, id').all(id) as any[]
  const full = (g: JointRow): Gallery => ({
    id: g.id, name: g.name, code: g.code, ownerId: g.owner_id, block: g.block, desk: g.desk_id, pics: picsOf(g.id).map(toPic),
    members: (db.prepare('SELECT u.* FROM gallery_members m JOIN users u ON u.id = m.user_id WHERE m.gallery_id = ? ORDER BY m.rowid').all(g.id) as any[]).map(toUser),
  })
  /** Exactly these people have it from now on. */
  function belong(id: number, who: number[]) {
    const before = people(id)
    for (const u of before) if (!who.includes(u)) db.prepare('DELETE FROM gallery_members WHERE gallery_id = ? AND user_id = ?').run(id, u)
    for (const u of who) db.prepare('INSERT OR IGNORE INTO gallery_members VALUES (?, ?)').run(id, u)
    return before.filter(u => !who.includes(u))
  }
  const tell = (id: number, out: number[]) => { hub.send(out, { t: 'gallery-gone', id }); hub.send(people(id), { t: 'gallery', gallery: full(rowOf(id)!) }) }
  /** Whether the block it belongs to is still there. */
  const alive = (g: JointRow) => !!g.block && !!(g.desk_id ? db.prepare('SELECT 1 FROM desk_blocks WHERE desk_id = ? AND id = ?').get(g.desk_id, g.block) : db.prepare('SELECT 1 FROM blocks WHERE user_id = ? AND id = ?').get(g.owner_id, g.block))
  const at = (me: number, block: string, desk: number | null) => (desk ? db.prepare('SELECT * FROM gallerys WHERE desk_id = ? AND block = ?').get(desk, block) : db.prepare('SELECT * FROM gallerys WHERE desk_id IS NULL AND owner_id = ? AND block = ?').get(me, block)) as JointRow | undefined

  /** The gallery of a block where it is now. `from` is the one it had elsewhere, or had been copied from: that one comes along, or a copy of it if it's still needed there. */
  function bind(me: number, block: string, desk: number | null, from: number | null, frame = false): Gallery {
    const src = from ? rowOf(from) : undefined, had = at(me, block, desk), who = desk ? jointPeople(db, 'desk', desk) : [me]
    // Back from another place, it brings what it has now.
    if (had && !(src && src.id !== had.id && src.block === block && src.desk_id !== desk && people(src.id).includes(me))) return full(had)
    if (from && (!src || !people(src.id).includes(me))) throw new HttpError(404, 'The pictures of this gallery aren’t yours to see.')
    const now = src && people(src.id), free = src && (src.block === block || !alive(src))
    const move = !!src && (src.desk_id ? src.desk_id === desk && free : now!.length === 1 ? free : !src.block && !!desk && now!.every(u => who.includes(u)))
    const made: string[] = []
    try {
      const [id, out] = tx(db, () => {
        if (had) db.prepare('UPDATE gallerys SET block = NULL, gone = ? WHERE id = ?').run(Date.now(), had.id)
        if (move) {
          db.prepare('UPDATE gallerys SET block = ?, desk_id = ?, gone = NULL WHERE id = ?').run(block, desk, src!.id)
          return [src!.id, belong(src!.id, who)] as const
        }
        if ((db.prepare('SELECT count(*) n FROM gallerys WHERE owner_id = ?').get(me) as any).n >= MAX_MINE) throw new HttpError(400, `You have ${MAX_MINE} galleries. That’s as many as fit.`)
        const { id } = db.prepare('INSERT INTO gallerys (name, code, owner_id, block, desk_id, created) VALUES (?, ?, ?, ?, ?, ?) RETURNING id').get(src?.name ?? (frame ? 'Frame' : 'Gallery'), newCode(), me, block, desk, Date.now()) as any
        belong(id, who)
        for (const p of src ? picsOf(src.id) : []) {
          const data = JSON.parse(p.data), copy = (url?: string) => { const f = fileOf(url); if (!f) return url; const n = uploads.again(f, id, me); if (n) made.push(n); return n && `/api/files/${n}` }
          const src = copy(data.src)
          if (src) db.prepare('INSERT INTO gallery_pics (gallery_id, id, data, by, pos) VALUES (?, ?, ?, ?, ?)').run(id, p.id, JSON.stringify({ ...data, src, thumb: copy(data.thumb) }), p.by, p.pos)
        }
        return [id as number, [] as number[]] as const
      })
      tell(id, out)
      return full(rowOf(id)!)
    } catch (e) { made.forEach(uploads.letGo); throw e }
  }
  hub.gallery = bind
  // Whoever joins a shared board gets its galleries, whoever leaves it doesn't keep them.
  hub.deskPeople = desk => { const who = jointPeople(db, 'desk', desk); for (const g of db.prepare('SELECT id FROM gallerys WHERE desk_id = ?').all(desk) as any[]) tell(g.id, belong(g.id, who)) }

  function tidy() {
    const now = Date.now()
    for (const g of db.prepare('SELECT * FROM gallerys WHERE block IS NOT NULL OR gone IS NOT NULL').all() as unknown as JointRow[]) {
      if (alive(g)) { if (g.gone) db.prepare('UPDATE gallerys SET gone = NULL WHERE id = ?').run(g.id) }
      else if (!g.gone) db.prepare('UPDATE gallerys SET gone = ? WHERE id = ?').run(now, g.id)
      else if (g.gone < now - KEPT) { const who = people(g.id); db.prepare('DELETE FROM gallerys WHERE id = ?').run(g.id); hub.send(who, { t: 'gallery-gone', id: g.id }) }
    }
  }
  tidy()
  setInterval(tidy, DAY).unref()

  r.get('/gallerys', (req, res) => { res.json((db.prepare('SELECT t.* FROM gallerys t JOIN gallery_members m ON m.gallery_id = t.id WHERE m.user_id = ? ORDER BY t.id').all(req.user.id) as unknown as JointRow[]).map(full)) })
  r.post('/gallerys', (req, res) => {
    const n = z.number().int().positive().nullable().default(null), { block, desk, from, frame } = parse(z.object({ block: z.string().min(1).max(40), desk: n, from: n, frame: z.boolean().default(false) }), req.body)
    limit(String(req.user.id))
    if (desk) jointFor(db, 'desk', desk, req.user.id)
    res.json(bind(req.user.id, block, desk, from, frame))
  })
  const limit = rateLimiter(600, 60_000, 'That’s a lot of changes at once. Wait a moment and try again.')
  const pos = z.number().finite().min(-1e9).max(1e9), side = z.number().int().min(1).max(20_000)
  const link = z.string().max(2000).regex(/^https:\/\/[^\s"'\\<>]+$/, 'Only links that start with https work here.')
  const file = z.string().regex(/^\/api\/files\/[0-9a-f]{32}$/)
  const far = z.number().finite().min(-1e6).max(1e6), place = z.object({ x: far, y: far, w: z.number().min(8).max(20_000), r: z.number().min(-360).max(360), z: z.number().int().min(-1e9).max(1e9) })
  const pic = z.object({
    id: z.string().regex(/^[\w-]{8,40}$/), pos, src: z.union([file, link]), thumb: file.optional(), w: side, h: side,
    title: z.string().trim().max(300).default(''), link: link.optional(), explicit: z.boolean().optional(), art: sharedArt.optional(), at: place.optional(),
  })
  const find = (gallery: number, id: unknown) => db.prepare('SELECT * FROM gallery_pics WHERE gallery_id = ? AND id = ?').get(gallery, String(id)) as any
  const send = (gallery: number, id: string, pic: Pic | null) => hub.send(people(gallery), { t: 'gallery-pic', gallery, id, pic })

  r.post('/gallerys/:id/pics', (req, res) => {
    const g = jointFor(db, 'gallery', idOf(req.params.id), req.user.id), { id, pos, ...data } = parse(pic, req.body)
    limit(String(req.user.id))
    const added = tx(db, () => {
      if (find(g.id, id)) return false
      if ((db.prepare('SELECT count(*) n FROM gallery_pics WHERE gallery_id = ?').get(g.id) as any).n >= MAX_PICS) throw new HttpError(400, `A gallery holds up to ${MAX_PICS} pictures. Remove some first.`)
      const [type] = [fileOf(data.src), fileOf(data.thumb)].map(f => f && uploads.keep(f, g.id))
      db.prepare('INSERT INTO gallery_pics (gallery_id, id, data, by, pos) VALUES (?, ?, ?, ?, ?)').run(g.id, id, JSON.stringify({ ...data, ...(type?.startsWith('video/') && { video: true }) }), req.user.id, pos)
      return true
    })
    const it = toPic(find(g.id, id))
    if (added) send(g.id, id, it)
    res.status(201).json(it)
  })
  /** From an arrow, such as what's sent in a chat. Pictures are copied, so they stay when the message goes. */
  hub.addPicture = (owner, block, desk, id, by, a) => {
    const g = at(owner, block.id, desk) ?? bind(owner, block.id, desk, Number(block.config.id) || null)
    const { n, last } = db.prepare('SELECT count(*) n, coalesce(max(pos), 0) last FROM gallery_pics WHERE gallery_id = ?').get(g.id) as any
    if (n >= MAX_PICS || find(g.id, id)) return
    const file = fileOf(a.src), copy = file && uploads.again(file, g.id, owner)
    if (file ? !copy : a.kind !== 'art' && !/^https:/.test(a.src)) return
    const data = { src: copy ? `/api/files/${copy}` : a.kind === 'art' ? a.art?.full ?? a.src : a.src, w: a.w, h: a.h, title: a.title.slice(0, 300), ...(a.explicit && { explicit: true }), ...(a.kind === 'art' && { link: a.link, ...(a.art && { art: a.art, explicit: a.art.explicit ?? a.explicit }) }) }
    db.prepare('INSERT INTO gallery_pics (gallery_id, id, data, by, pos) VALUES (?, ?, ?, ?, ?)').run(g.id, id, JSON.stringify(data), by, Math.floor(last) + 1)
    send(g.id, id, toPic(find(g.id, id)))
  }
  r.patch('/gallerys/:id/pics/:pic', (req, res) => {
    const g = jointFor(db, 'gallery', idOf(req.params.id), req.user.id), p = parse(z.object({ pos, explicit: z.boolean() }).partial(), req.body)
    limit(String(req.user.id))
    const old = find(g.id, req.params.pic)
    if (!old) throw new HttpError(404, 'Someone removed this picture.')
    const data = { ...JSON.parse(old.data), ...(p.explicit !== undefined && { explicit: p.explicit }) }
    db.prepare('UPDATE gallery_pics SET data = ?, pos = ? WHERE gallery_id = ? AND id = ?').run(JSON.stringify(data), p.pos ?? old.pos, g.id, old.id)
    const it = toPic(find(g.id, old.id))
    send(g.id, old.id, it)
    res.json(it)
  })
  // Moving, resizing and turning in the free layout, one or many at once.
  r.put('/gallerys/:id/places', (req, res) => {
    const g = jointFor(db, 'gallery', idOf(req.params.id), req.user.id), all = parse(z.record(z.string().max(40), place.nullable()), req.body)
    limit(String(req.user.id))
    if (Object.keys(all).length > MAX_PICS) throw new HttpError(400, 'That’s more pictures than a gallery holds.')
    const places: Record<string, Place | null> = {}
    tx(db, () => {
      for (const [id, at] of Object.entries(all)) {
        const old = find(g.id, id)
        // Someone removed it in the meantime.
        if (!old) continue
        const { at: _, ...data } = JSON.parse(old.data)
        db.prepare('UPDATE gallery_pics SET data = ? WHERE gallery_id = ? AND id = ?').run(JSON.stringify(at ? { ...data, at } : data), g.id, id)
        places[id] = at
      }
    })
    if (Object.keys(places).length) hub.send(people(g.id), { t: 'gallery-places', gallery: g.id, places })
    res.status(204).end()
  })
  const shift = z.object({ gallery: z.number().int().positive(), places: z.record(z.string().max(40), place) })
  hub.onShift = (user, m) => {
    const p = shift.safeParse(m)
    if (!p.success || Object.keys(p.data.places).length > 20) return
    const on = people(p.data.gallery)
    if (on.length > 1 && on.includes(user)) hub.send(on.filter(id => id !== user), { t: 'gallery-shift', by: user, ...p.data })
  }
  r.delete('/gallerys/:id/pics/:pic', (req, res) => {
    const g = jointFor(db, 'gallery', idOf(req.params.id), req.user.id), old = find(g.id, req.params.pic)
    if (old) {
      db.prepare('DELETE FROM gallery_pics WHERE gallery_id = ? AND id = ?').run(g.id, old.id)
      const { src, thumb } = JSON.parse(old.data)
      for (const f of [fileOf(src), fileOf(thumb)]) if (f) uploads.letGo(f)
      send(g.id, old.id, null)
    }
    res.status(204).end()
  })
  return r
}
