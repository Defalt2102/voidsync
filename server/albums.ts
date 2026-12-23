/** Shared folders of the collection: artworks several people gather together. Codes, members and names are in joint.ts. */
import { z } from 'zod'
import { sharedArt } from './board.ts'
import type { DB } from './db.ts'
import { HttpError, parse, rateLimiter } from './http.ts'
import type { Hub } from './hub.ts'
import { idOf, joint, jointFor } from './joint.ts'
import type { Album, AlbumArt } from '../shared/types.ts'

const MAX_ARTS = 2000, MANY = 40

export function albums(db: DB, hub: Hub) {
  const count = (id: number) => (db.prepare('SELECT count(*) n FROM album_arts WHERE album_id = ?').get(id) as any).n as number
  const { router: r, people } = joint<Album>(db, hub, 'album', {
    full: (base, a) => ({ ...base, count: count(a.id) }),
    event: album => ({ t: 'album', album }), gone: id => ({ t: 'album-gone', id }),
  })
  const limit = rateLimiter(300, 60_000, 'That’s a lot of changes at once. Wait a moment and try again.')
  const tell = (album: number, key: string, item: AlbumArt | null) => hub.send(people(album), { t: 'album-art', album, key, item, count: count(album) })
  // Newest first. Loaded only once someone opens the folder.
  r.get('/albums/:id/arts', (req, res) => {
    const a = jointFor(db, 'album', idOf(req.params.id), req.user.id)
    res.json((db.prepare('SELECT data, by FROM album_arts WHERE album_id = ? ORDER BY created DESC, rowid DESC').all(a.id) as any[]).map((x): AlbumArt => ({ art: JSON.parse(x.data), by: x.by })))
  })
  r.put('/albums/:id/arts', (req, res) => {
    const a = jointFor(db, 'album', idOf(req.params.id), req.user.id), art = parse(sharedArt, req.body)
    limit(String(req.user.id))
    if (count(a.id) >= MAX_ARTS) throw new HttpError(400, `A shared folder holds up to ${MAX_ARTS.toLocaleString('en')} artworks.`)
    if (db.prepare('INSERT OR IGNORE INTO album_arts VALUES (?, ?, ?, ?, ?)').run(a.id, art.key, JSON.stringify(art), req.user.id, Date.now()).changes) tell(a.id, art.key, { art, by: req.user.id })
    res.status(204).end()
  })
  // Several at once. Those from unknown sites are left out, and counted.
  r.put('/albums/:id/arts/many', (req, res) => {
    const a = jointFor(db, 'album', idOf(req.params.id), req.user.id), given = parse(z.object({ arts: z.array(z.unknown()).min(1).max(MANY) }), req.body).arts
    limit(String(req.user.id))
    const good = given.map(x => sharedArt.safeParse(x)).flatMap(x => (x.success ? [x.data] : []))
    if (count(a.id) + good.length > MAX_ARTS) throw new HttpError(400, `A shared folder holds up to ${MAX_ARTS.toLocaleString('en')} artworks.`)
    for (const art of good) if (db.prepare('INSERT OR IGNORE INTO album_arts VALUES (?, ?, ?, ?, ?)').run(a.id, art.key, JSON.stringify(art), req.user.id, Date.now()).changes) tell(a.id, art.key, { art, by: req.user.id })
    res.json({ refused: given.length - good.length })
  })
  r.delete('/albums/:id/arts/:key', (req, res) => {
    const a = jointFor(db, 'album', idOf(req.params.id), req.user.id)
    if (db.prepare('DELETE FROM album_arts WHERE album_id = ? AND key = ?').run(a.id, req.params.key).changes) tell(a.id, req.params.key, null)
    res.status(204).end()
  })
  return r
}
