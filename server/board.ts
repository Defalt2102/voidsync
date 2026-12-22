import { Router } from 'express'
import { z } from 'zod'
import type { BoardPatch, Folder, Folders } from '../shared/types.ts'
import { tx, type DB } from './db.ts'
import { HttpError, parse } from './http.ts'
import type { Hub } from './hub.ts'

const coord = z.number().finite().min(-1e6).max(1e6)
const block = z.object({
  id: z.string().min(1).max(40),
  type: z.enum(['danbooru', 'pixiv', 'twitter', 'news', 'streams', 'video', 'chat', 'saved', 'note', 'clock', 'checklist', 'room', 'group']),
  x: coord, y: coord, w: z.number().min(100).max(20000), h: z.number().min(80).max(20000), z: z.number().int(),
  title: z.string().max(60).optional(),
  accent: z.string().max(20).optional(),
  group: z.string().max(40).optional(),
  config: z.record(z.string(), z.unknown()),
})
const https = z.url({ protocol: /^https$/ }).max(1000)
/** Proxied and demo images are same-origin paths. */
const image = z.union([https, z.string().max(1000).regex(/^\/api\//)])
export const art = z.object({
  key: z.string().regex(/^(danbooru|pixiv):[\w-]{1,40}$/),
  source: z.enum(['danbooru', 'pixiv']),
  title: z.string().max(500), artist: z.string().max(200), artistKey: z.string().max(200),
  tags: z.array(z.string().max(200)).max(80),
  thumb: image, full: image, url: https,
  w: z.number(), h: z.number(), createdAt: z.string().max(40), explicit: z.boolean().optional(),
})
/** Artwork other people get to see: from the sites the blocks show and from nowhere else. */
const picture = z.string().max(500).regex(/^(https:\/\/(cdn\.donmai\.us|i\.pximg\.net)\/|\/api\/demo\/art\/)[^\s"'\\]*$/, 'That artwork can’t be shared.')
const size = z.number().int().min(1).max(50_000)
export const sharedArt = art.extend({
  thumb: picture, full: picture, w: size, h: size,
  url: z.string().max(500).regex(/^https:\/\/(danbooru\.donmai\.us|www\.pixiv\.net)\//, 'That artwork can’t be shared.'),
})
const follow = z.object({
  source: z.enum(['danbooru', 'pixiv', 'twitter', 'youtube']),
  value: z.string().trim().min(1).max(200),
  label: z.string().trim().min(1).max(200),
})

const MAX_BLOCKS = 60

export function board(db: DB, hub: Hub) {
  const r = Router()

  r.get('/board', (req, res) => {
    res.json((db.prepare('SELECT data FROM blocks WHERE user_id = ?').all(req.user.id) as any[]).map(b => JSON.parse(b.data)))
  })
  // Per-block patches, so two devices editing different blocks never overwrite each other.
  r.patch('/board', (req, res) => {
    const patch = parse(z.object({ upsert: z.array(block).max(MAX_BLOCKS), remove: z.array(z.string().max(40)).max(MAX_BLOCKS) }), req.body)
    const me = req.user.id
    tx(db, () => {
      const del = db.prepare('DELETE FROM blocks WHERE user_id = ? AND id = ?')
      const put = db.prepare('INSERT INTO blocks VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET data = excluded.data')
      for (const id of patch.remove) del.run(me, id)
      for (const b of patch.upsert) put.run(me, b.id, JSON.stringify(b))
      const { n } = db.prepare('SELECT count(*) n FROM blocks WHERE user_id = ?').get(me) as any
      if (n > MAX_BLOCKS) throw new HttpError(400, `A canvas holds up to ${MAX_BLOCKS} blocks.`)
    })
    hub.send([me], { t: 'board', patch: patch as BoardPatch, origin: req.get('x-client') ?? '' })
    res.status(204).end()
  })

  r.get('/follows', (req, res) => {
    res.json(db.prepare('SELECT source, value, label FROM follows WHERE user_id = ? ORDER BY created, rowid').all(req.user.id))
  })
  r.put('/follows', (req, res) => {
    const f = parse(follow, req.body)
    const { n } = db.prepare('SELECT count(*) n FROM follows WHERE user_id = ?').get(req.user.id) as any
    if (n >= 300) throw new HttpError(400, 'You can follow up to 300 things. Unfollow one first.')
    db.prepare('INSERT INTO follows VALUES (?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET label = excluded.label')
      .run(req.user.id, f.source, f.value, f.label, Date.now())
    hub.send([req.user.id], { t: 'follow', follow: f, on: true })
    res.status(204).end()
  })
  r.delete('/follows', (req, res) => {
    const f = parse(follow.omit({ label: true }), req.body)
    db.prepare('DELETE FROM follows WHERE user_id = ? AND source = ? AND value = ?').run(req.user.id, f.source, f.value)
    hub.send([req.user.id], { t: 'follow', follow: { ...f, label: f.value }, on: false })
    res.status(204).end()
  })

  r.get('/saves', (req, res) => {
    const rows = db.prepare('SELECT data FROM saves WHERE user_id = ? ORDER BY created DESC').all(req.user.id) as any[]
    res.json(rows.map(x => JSON.parse(x.data)))
  })
  r.put('/saves', (req, res) => {
    const a = parse(art, req.body)
    const { n } = db.prepare('SELECT count(*) n FROM saves WHERE user_id = ?').get(req.user.id) as any
    if (n >= 2000) throw new HttpError(400, 'Your collection is full (2,000 artworks). Remove some first.')
    db.prepare('INSERT OR IGNORE INTO saves (user_id, key, data, created) VALUES (?, ?, ?, ?)').run(req.user.id, a.key, JSON.stringify(a), Date.now())
    hub.send([req.user.id], { t: 'save', key: a.key, art: a })
    res.status(204).end()
  })
  r.delete('/saves/:key', (req, res) => {
    db.prepare('DELETE FROM saves WHERE user_id = ? AND key = ?').run(req.user.id, req.params.key)
    hub.send([req.user.id], { t: 'save', key: req.params.key, art: null })
    res.status(204).end()
  })

  /* Folders of the collection */
  const foldersOf = (me: number) => db.prepare('SELECT id, name FROM folders WHERE user_id = ? ORDER BY id').all(me) as unknown as Folder[]
  const told = (me: number) => hub.send([me], { t: 'folders', folders: foldersOf(me) })
  const folderBody = z.object({ name: z.string().trim().min(1, 'Give the folder a name.').max(40, 'Keep the name under 40 characters.') })
  const folderGone = () => new HttpError(404, 'That folder doesn’t exist anymore.')
  r.get('/folders', (req, res) => {
    const rows = db.prepare('SELECT key, folder FROM saves WHERE user_id = ? AND folder IS NOT NULL').all(req.user.id) as any[]
    res.json({ folders: foldersOf(req.user.id), places: Object.fromEntries(rows.map(x => [x.key, x.folder])) } satisfies Folders)
  })
  r.post('/folders', (req, res) => {
    const me = req.user.id, { name } = parse(folderBody, req.body)
    if (foldersOf(me).length >= 100) throw new HttpError(400, 'That’s the most folders a collection can have (100).')
    const f = db.prepare('INSERT INTO folders (user_id, name) VALUES (?, ?) RETURNING id, name').get(me, name)
    told(me)
    res.status(201).json(f)
  })
  r.patch('/folders/:id', (req, res) => {
    if (!db.prepare('UPDATE folders SET name = ? WHERE id = ? AND user_id = ?').run(parse(folderBody, req.body).name, Number(req.params.id), req.user.id).changes) throw folderGone()
    told(req.user.id)
    res.status(204).end()
  })
  // What's inside stays in the collection.
  r.delete('/folders/:id', (req, res) => {
    db.prepare('DELETE FROM folders WHERE id = ? AND user_id = ?').run(Number(req.params.id), req.user.id)
    told(req.user.id)
    res.status(204).end()
  })
  r.put('/saves/:key/folder', (req, res) => {
    const me = req.user.id, { folder } = parse(z.object({ folder: z.number().int().positive().nullable() }), req.body)
    if (folder && !foldersOf(me).some(f => f.id === folder)) throw folderGone()
    if (!db.prepare('UPDATE saves SET folder = ? WHERE user_id = ? AND key = ?').run(folder, me, req.params.key).changes) throw new HttpError(404, 'That artwork isn’t in your collection.')
    hub.send([me], { t: 'place', key: req.params.key, folder })
    res.status(204).end()
  })
  return r
}
