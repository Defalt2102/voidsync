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
  const { router: r, people, changed } = joint<Album>(db, hub, 'album', {
    full: (base, a) => ({ ...base, count: count(a.id), ...(a.sfw && { sfw: true as const }) }),
    event: album => ({ t: 'album', album }), gone: id => ({ t: 'album-gone', id }),
  })
  const limit = rateLimiter(300, 60_000, 'That’s a lot of changes at once. Wait a moment and try again.')
  const tell = (album: number, key: string, item: AlbumArt | null) => hub.send(people(album), { t: 'album-art', album, key, item, count: count(album) })
  function add(album: number, art: z.infer<typeof sharedArt>, by: number) {
    if (db.prepare('INSERT OR IGNORE INTO album_arts VALUES (?, ?, ?, ?, ?)').run(album, art.key, JSON.stringify(art), by, Date.now()).changes) return tell(album, art.key, { art, by })
    // Added before ratings were kept: now it's known.
    if (art.explicit !== undefined) db.prepare("UPDATE album_arts SET data = json_set(data, '$.explicit', json(?)) WHERE album_id = ? AND key = ? AND json_extract(data, '$.explicit') IS NULL").run(String(art.explicit), album, art.key)
  }
  function owned(id: string, me: number, what: string) {
    const a = jointFor(db, 'album', idOf(id), me)
    if (a.owner_id !== me) throw new HttpError(403, `Only the shared folder’s owner can ${what}.`)
    return a
  }
  // Newest first. Loaded only once someone opens the folder.
  r.get('/albums/:id/arts', (req, res) => {
    const a = jointFor(db, 'album', idOf(req.params.id), req.user.id)
    res.json((db.prepare('SELECT data, by FROM album_arts WHERE album_id = ? ORDER BY created DESC, rowid DESC').all(a.id) as any[]).map((x): AlbumArt => ({ art: JSON.parse(x.data), by: x.by })))
  })
  r.put('/albums/:id/arts', (req, res) => {
    const a = jointFor(db, 'album', idOf(req.params.id), req.user.id), art = parse(sharedArt, req.body)
    limit(String(req.user.id))
    if (count(a.id) >= MAX_ARTS) throw new HttpError(400, `A shared folder holds up to ${MAX_ARTS.toLocaleString('en')} artworks.`)
    if (a.sfw && art.explicit !== false) throw new HttpError(400, `“${a.name}” only takes SFW artworks.`)
    add(a.id, art, req.user.id)
    res.status(204).end()
  })
  // Several at once. Those from unknown sites, or not SFW where that matters, are left out, and counted.
  r.put('/albums/:id/arts/many', (req, res) => {
    const a = jointFor(db, 'album', idOf(req.params.id), req.user.id), given = parse(z.object({ arts: z.array(z.unknown()).min(1).max(MANY) }), req.body).arts
    limit(String(req.user.id))
    const good = given.map(x => sharedArt.safeParse(x)).flatMap(x => (x.success && !(a.sfw && x.data.explicit !== false) ? [x.data] : []))
    if (count(a.id) + good.length > MAX_ARTS) throw new HttpError(400, `A shared folder holds up to ${MAX_ARTS.toLocaleString('en')} artworks.`)
    for (const art of good) add(a.id, art, req.user.id)
    res.json({ refused: given.length - good.length })
  })
  r.delete('/albums/:id/arts/:key', (req, res) => {
    const a = jointFor(db, 'album', idOf(req.params.id), req.user.id)
    if (db.prepare('DELETE FROM album_arts WHERE album_id = ? AND key = ?').run(a.id, req.params.key).changes) tell(a.id, req.params.key, null)
    res.status(204).end()
  })
  // Only SFW from now on, or anything again. Answers with what had to go.
  r.put('/albums/:id/sfw', (req, res) => {
    const a = owned(req.params.id, req.user.id, 'change that'), { on } = parse(z.object({ on: z.boolean() }), req.body)
    limit(String(req.user.id))
    db.prepare('UPDATE albums SET sfw = ? WHERE id = ?').run(on ? 1 : 0, a.id)
    const out = on ? (db.prepare("DELETE FROM album_arts WHERE album_id = ? AND json_extract(data, '$.explicit') IS NOT 0 RETURNING key").all(a.id) as any[]).map(x => x.key as string) : []
    if (out.length) hub.send(people(a.id), { t: 'album-out', album: a.id, keys: out, count: count(a.id) })
    changed(a.id)
    res.json({ out })
  })
  // For everyone in it. What people saved themselves stays in their collections.
  r.delete('/albums/:id', (req, res) => {
    const a = owned(req.params.id, req.user.id, 'delete it'), all = people(a.id)
    db.prepare('DELETE FROM albums WHERE id = ?').run(a.id)
    hub.send(all, { t: 'album-gone', id: a.id })
    res.status(204).end()
  })
  return r
}
