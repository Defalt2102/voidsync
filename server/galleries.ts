/** Galleries: pictures several people keep together. The files are in files.ts, codes and members in joint.ts. Tables and addresses are called `gallerys`, as those are made from the kind. */
import { z } from 'zod'
import type { DB } from './db.ts'
import { sharedArt } from './board.ts'
import type { files } from './files.ts'
import { HttpError, parse, rateLimiter } from './http.ts'
import type { Hub } from './hub.ts'
import { idOf, joint, jointFor } from './joint.ts'
import { tx } from './db.ts'
import type { Gallery, Pic } from '../shared/types.ts'

const MAX_PICS = 500
const toPic = (r: any): Pic => ({ ...JSON.parse(r.data), id: r.id, by: r.by, pos: r.pos })
const fileOf = (src?: string) => src?.match(/^\/api\/files\/([0-9a-f]{32})$/)?.[1]

export function galleries(db: DB, hub: Hub, uploads: Pick<ReturnType<typeof files>, 'keep' | 'letGo'>) {
  const { router: r, people } = joint<Gallery>(db, hub, 'gallery', {
    full: (base, g) => ({ ...base, pics: (db.prepare('SELECT * FROM gallery_pics WHERE gallery_id = ? ORDER BY pos, id').all(g.id) as any[]).map(toPic) }),
    event: gallery => ({ t: 'gallery', gallery }), gone: id => ({ t: 'gallery-gone', id }),
  })
  const limit = rateLimiter(600, 60_000, 'That’s a lot of changes at once. Wait a moment and try again.')
  const pos = z.number().finite().min(-1e9).max(1e9), side = z.number().int().min(1).max(20_000)
  const link = z.string().max(2000).regex(/^https:\/\/[^\s"'\\<>]+$/, 'Only links that start with https work here.')
  const file = z.string().regex(/^\/api\/files\/[0-9a-f]{32}$/)
  const pic = z.object({
    id: z.string().regex(/^[\w-]{8,40}$/), pos, src: z.union([file, link]), thumb: file.optional(), w: side, h: side,
    title: z.string().trim().max(300).default(''), link: link.optional(), explicit: z.boolean().optional(), art: sharedArt.optional(),
  })
  const find = (gallery: number, id: unknown) => db.prepare('SELECT * FROM gallery_pics WHERE gallery_id = ? AND id = ?').get(gallery, String(id)) as any
  const send = (gallery: number, id: string, pic: Pic | null) => hub.send(people(gallery), { t: 'gallery-pic', gallery, id, pic })

  r.post('/gallerys/:id/pics', (req, res) => {
    const g = jointFor(db, 'gallery', idOf(req.params.id), req.user.id), { id, pos, ...data } = parse(pic, req.body)
    limit(String(req.user.id))
    const added = tx(db, () => {
      if (find(g.id, id)) return false
      if ((db.prepare('SELECT count(*) n FROM gallery_pics WHERE gallery_id = ?').get(g.id) as any).n >= MAX_PICS) throw new HttpError(400, `A gallery holds up to ${MAX_PICS} pictures. Remove some first.`)
      for (const f of [fileOf(data.src), fileOf(data.thumb)]) if (f) uploads.keep(f, g.id)
      db.prepare('INSERT INTO gallery_pics (gallery_id, id, data, by, pos) VALUES (?, ?, ?, ?, ?)').run(g.id, id, JSON.stringify(data), req.user.id, pos)
      return true
    })
    const it = toPic(find(g.id, id))
    if (added) send(g.id, id, it)
    res.status(201).json(it)
  })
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
