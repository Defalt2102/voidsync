import { Router } from 'express'
import { z } from 'zod'
import { allToday } from '../shared/today.ts'
import type { BoardInfo, BoardPatch, Folder, Folders } from '../shared/types.ts'
import { takes } from '../shared/rules.ts'
import { tx, type DB } from './db.ts'
import { HttpError, parse } from './http.ts'
import type { files } from './files.ts'
import type { Hub } from './hub.ts'

const coord = z.number().finite().min(-1e6).max(1e6)
export const block = z.object({
  id: z.string().min(1).max(40),
  type: z.enum(['danbooru', 'gelbooru', 'pixiv', 'pinterest', 'twitter', 'streams', 'chat', 'saved', 'note', 'cal', 'checklist', 'room', 'group', 'activity', 'draw', 'radio', 'countdown', 'focus', 'pick', 'guess', 'gallery', 'frame', 'bot', 'diffusion', 'tiers', 'slides', 'palette', 'watchlist', 'birthdays', 'suggest', 'character', 'stream', 'delivery', 'finance', 'gacha', 'steam', 'free']),
  x: coord, y: coord, w: z.number().min(100).max(20000), h: z.number().min(80).max(20000), z: z.number().int(),
  title: z.string().max(60).optional(),
  accent: z.string().max(20).optional(),
  group: z.string().max(40).optional(),
  board: z.string().max(40).optional(),
  config: z.record(z.string(), z.unknown()),
})
/** Pages opened before 1.85 still send blocks as they were then. */
export const blocks = <T extends z.ZodType>(list: T) => z.preprocess(l => (Array.isArray(l) ? allToday(l) : l), list)
const https = z.url({ protocol: /^https$/ }).max(1000)
/** Proxied and demo images are same-origin paths. */
const image = z.union([https, z.string().max(1000).regex(/^\/api\//)])
export const art = z.object({
  key: z.string().regex(/^(danbooru|gelbooru|pixiv|pinterest):[\w-]{1,40}$/),
  source: z.enum(['danbooru', 'gelbooru', 'pixiv', 'pinterest']),
  title: z.string().max(500), artist: z.string().max(200), artistKey: z.string().max(200),
  tags: z.array(z.string().max(200)).max(80),
  thumb: image, full: image, url: https,
  w: z.number(), h: z.number(), createdAt: z.string().max(40), explicit: z.boolean().optional(), video: https.optional(), slug: z.string().max(200).optional(),
})
/** Someone's own picture out of a gallery. */
const link = z.string().max(2000).regex(/^https:\/\/[^\s"'\\<>]+$/), kept = z.union([z.string().regex(/^\/api\/files\/[0-9a-f]{32}$/), link])
const savedArt = z.discriminatedUnion('source', [art, art.extend({
  key: z.string().regex(/^own:[\w-]{8,40}$/), source: z.literal('own'), thumb: kept, full: kept, url: z.union([z.literal(''), link]), explicit: z.boolean(), video: z.undefined().optional(),
})])
type SavedArt = z.infer<typeof savedArt>
/** Artwork other people get to see: from the sites the blocks show and from nowhere else. */
const picture = z.string().max(500).regex(/^(https:\/\/(cdn\.donmai\.us|img\d\.gelbooru\.com|i\.pximg\.net|i\.pinimg\.com)\/|\/api\/demo\/art\/)[^\s"'\\]*$/, 'That artwork can’t be shared.')
const film = z.string().max(500).regex(/^https:\/\/(cdn\.donmai\.us|[\w-]+\.gelbooru\.com)\/[^\s"'\\?#]+\.(mp4|webm)$/, 'That video can’t be shared.')
const size = z.number().int().min(1).max(50_000)
export const sharedArt = art.extend({
  thumb: picture, full: picture, w: size, h: size, video: film.optional(),
  url: z.string().max(500).regex(/^https:\/\/(danbooru\.donmai\.us|gelbooru\.com|www\.pixiv\.net|www\.pinterest\.com)\//, 'That artwork can’t be shared.'),
})
const follow = z.object({
  source: z.enum(['danbooru', 'gelbooru', 'pixiv', 'twitter', 'youtube']),
  value: z.string().trim().min(1).max(200),
  label: z.string().trim().min(1).max(200),
})

/** Only admins can place these. */
export const FOR_ADMINS = ['bot', 'diffusion']
export const MAX_BLOCKS = 60
const MAX_BOARDS = 12, MAX_AT_ONCE = MAX_BLOCKS * MAX_BOARDS

export function board(db: DB, hub: Hub, uploads: Pick<ReturnType<typeof files>, 'collect' | 'letGo'>) {
  const r = Router()
  const filesIn = (a: SavedArt) => (a.source === 'own' ? [...new Set([a.full, a.thumb])].flatMap(u => u.match(/^\/api\/files\/(\w+)$/)?.[1] ?? []) : [])
  /** As it goes into someone's collection: with files of their own. */
  function adopt(a: SavedArt, me: number): SavedArt {
    const mine = new Map<string, string>()
    try {
      for (const id of filesIn(a)) { const copy = uploads.collect(id, me); if (!copy) throw new HttpError(404, 'This picture isn’t there anymore.'); mine.set(`/api/files/${id}`, `/api/files/${copy}`) }
    } catch (e) { for (const u of mine.values()) uploads.letGo(u.slice(11)); throw e }
    return { ...a, full: mine.get(a.full) ?? a.full, thumb: mine.get(a.thumb) ?? a.thumb }
  }
  /** Its files stay for another day, so that it can be brought back. */
  const release = (rows: { data: string }[]) => { for (const x of rows) filesIn(JSON.parse(x.data)).forEach(uploads.letGo) }

  r.get('/board', (req, res) => {
    res.json((db.prepare('SELECT data FROM blocks WHERE user_id = ?').all(req.user.id) as any[]).map(b => JSON.parse(b.data)).filter(b => !FOR_ADMINS.includes(b.type) || req.user.admin))
  })
  // Per-block patches, so two devices editing different blocks never overwrite each other.
  r.patch('/board', (req, res) => {
    const patch = parse(z.object({ upsert: blocks(z.array(block).max(MAX_AT_ONCE)), remove: z.array(z.string().max(40)).max(MAX_AT_ONCE) }), req.body)
    const me = req.user.id
    if (!req.user.admin && patch.upsert.some(b => FOR_ADMINS.includes(b.type))) throw new HttpError(403, 'Only admins can use this block.')
    tx(db, () => {
      const del = db.prepare('DELETE FROM blocks WHERE user_id = ? AND id = ?')
      const put = db.prepare('INSERT INTO blocks VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET data = excluded.data')
      for (const id of patch.remove) del.run(me, id)
      for (const b of patch.upsert) put.run(me, b.id, JSON.stringify(b))
      // A deleted board's leftovers count for the first one, where they're shown. Groups that were put away are on none (`AWAY` in web/src/state/board.ts).
      const most = db.prepare(`SELECT count(*) n FROM blocks b LEFT JOIN boards o ON o.user_id = b.user_id AND o.id = json_extract(b.data, '$.board')
        WHERE b.user_id = ? GROUP BY CASE json_extract(b.data, '$.board') WHEN 'away' THEN b.id ELSE coalesce(o.id, 'main') END ORDER BY n DESC LIMIT 1`).get(me) as any
      if (most?.n > MAX_BLOCKS && patch.upsert.length) throw new HttpError(400, `A board holds up to ${MAX_BLOCKS} blocks.`)
    })
    hub.send([me], { t: 'board', patch: patch as BoardPatch, origin: req.get('x-client') ?? '' })
    res.status(204).end()
  })

  const boardsOf = (me: number): BoardInfo[] => {
    const rows = db.prepare('SELECT id, name FROM boards WHERE user_id = ? ORDER BY rowid').all(me) as unknown as BoardInfo[]
    return [rows.find(b => b.id === 'main') ?? { id: 'main', name: 'Home' }, ...rows.filter(b => b.id !== 'main')]
  }
  const toldBoards = (me: number) => hub.send([me], { t: 'boards', boards: boardsOf(me) })
  r.get('/boards', (req, res) => { res.json(boardsOf(req.user.id)) })
  // Adds or renames one. The browser picks the id, so it can show the board before this is done.
  r.put('/boards/:id', (req, res) => {
    const me = req.user.id, id = parse(z.string().regex(/^[\w-]{1,40}$/), req.params.id)
    const { name } = parse(z.object({ name: z.string().trim().min(1, 'Give the board a name.').max(30, 'Keep the name under 30 characters.') }), req.body), all = boardsOf(me)
    if (!all.some(b => b.id === id) && all.length >= MAX_BOARDS) throw new HttpError(400, `You can have up to ${MAX_BOARDS} boards.`)
    db.prepare('INSERT INTO boards VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET name = excluded.name').run(me, id, name)
    toldBoards(me)
    res.status(204).end()
  })
  r.delete('/boards/:id', (req, res) => {
    const me = req.user.id, { id } = req.params
    if (id === 'main') throw new HttpError(400, 'The first board stays.')
    const gone = tx(db, () => {
      db.prepare('DELETE FROM boards WHERE user_id = ? AND id = ?').run(me, id)
      // A pinned chat is on every board, so it stays.
      return (db.prepare("DELETE FROM blocks WHERE user_id = ? AND json_extract(data, '$.board') = ? AND json_extract(data, '$.config.pin') IS NULL RETURNING id").all(me, id) as any[]).map(b => b.id as string)
    })
    if (gone.length) hub.send([me], { t: 'board', patch: { upsert: [], remove: gone }, origin: '' })
    toldBoards(me)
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
    let a = parse(savedArt, req.body)
    const had = db.prepare('SELECT data FROM saves WHERE user_id = ? AND key = ?').get(req.user.id, a.key) as any
    const { n } = db.prepare('SELECT count(*) n FROM saves WHERE user_id = ?').get(req.user.id) as any
    if (n >= 2000) throw new HttpError(400, 'Your collection is full (2,000 artworks). Remove some first.')
    if (a.source === 'own') a = had ? JSON.parse(had.data) as SavedArt : adopt(a, req.user.id)
    const fresh = !!db.prepare('INSERT OR IGNORE INTO saves (user_id, key, data, created) VALUES (?, ?, ?, ?)').run(req.user.id, a.key, JSON.stringify(a), Date.now()).changes
    if (fresh) hub.did(req.user.id, 'saved', a.key, { art: a })
    const into = fresh ? foldersOf(req.user.id).find(f => takes(f, a))?.id : undefined
    if (into) db.prepare('UPDATE saves SET folder = ? WHERE user_id = ? AND key = ?').run(into, req.user.id, a.key)
    // Saved before ratings were kept: now it's known.
    if (a.explicit !== undefined) db.prepare("UPDATE saves SET data = json_set(data, '$.explicit', json(?)) WHERE user_id = ? AND key = ? AND json_extract(data, '$.explicit') IS NULL").run(String(a.explicit), req.user.id, a.key)
    hub.send([req.user.id], { t: 'save', key: a.key, art: a })
    if (into) hub.send([req.user.id], { t: 'place', key: a.key, folder: into })
    res.status(204).end()
  })
  hub.collect = (me, a, folder) => {
    if ((db.prepare('SELECT count(*) n FROM saves WHERE user_id = ?').get(me) as any).n >= 2000) throw new HttpError(400, 'Your collection is full (2,000 artworks). Remove some first.')
    const file = `/api/files/${a.file}`, art: SavedArt = { key: `own:${a.file}`, source: 'own', title: a.title.slice(0, 500), artist: a.by.slice(0, 200), artistKey: '', tags: [], thumb: file, full: file, url: a.url, w: a.w, h: a.h, createdAt: new Date().toISOString(), explicit: a.explicit }
    const into = folder && db.prepare('SELECT 1 FROM folders WHERE id = ? AND user_id = ? AND sfw = 0').get(folder, me) ? folder : null
    db.prepare('UPDATE files SET used = 1 WHERE id = ? AND user_id = ?').run(a.file, me)
    db.prepare('INSERT INTO saves (user_id, key, data, created, folder) VALUES (?, ?, ?, ?, ?)').run(me, art.key, JSON.stringify(art), Date.now(), into)
    hub.send([me], { t: 'save', key: art.key, art })
    if (into) hub.send([me], { t: 'place', key: art.key, folder: into })
  }
  /** When each was saved, for the statistics. */
  r.get('/saves/dates', (req, res) => {
    const rows = db.prepare('SELECT key, created FROM saves WHERE user_id = ?').all(req.user.id) as any[]
    res.json(Object.fromEntries(rows.map(x => [x.key, x.created])))
  })
  // Many at once. The answer says how to bring them back to where they were.
  r.post('/saves/remove', (req, res) => {
    const me = req.user.id, { keys } = parse(z.object({ keys: z.array(z.string().max(200)).min(1).max(2000) }), req.body)
    const gone = db.prepare('DELETE FROM saves WHERE user_id = ? AND key IN (SELECT value FROM json_each(?)) RETURNING key, created, folder, data').all(me, JSON.stringify(keys)) as unknown as { key: string; created: number; folder: number | null; data: string }[]
    release(gone)
    for (const g of gone) { hub.undid(me, 'saved', g.key); hub.send([me], { t: 'save', key: g.key, art: null }) }
    res.json(gone.map(({ data, ...g }) => g))
  })
  r.post('/saves/restore', (req, res) => {
    const me = req.user.id, items = parse(z.array(z.object({ art: savedArt, created: z.number().int().positive().max(Date.now() + 1000), folder: z.number().int().positive().nullable() })).min(1).max(2000), req.body)
    const { n } = db.prepare('SELECT count(*) n FROM saves WHERE user_id = ?').get(me) as any
    if (n + items.length > 2000) throw new HttpError(400, 'Your collection is full (2,000 artworks). Remove some first.')
    const folders = new Map((db.prepare('SELECT id, sfw FROM folders WHERE user_id = ?').all(me) as any[]).map(f => [f.id, f.sfw]))
    for (const { art: given, created, folder } of items) {
      if (db.prepare('SELECT 1 FROM saves WHERE user_id = ? AND key = ?').get(me, given.key)) continue
      const a = adopt(given, me)
      // The folder may be gone since then, or stricter.
      const into = folder && folders.has(folder) && (!folders.get(folder) || a.explicit === false) ? folder : null
      if (!db.prepare('INSERT OR IGNORE INTO saves (user_id, key, data, created, folder) VALUES (?, ?, ?, ?, ?)').run(me, a.key, JSON.stringify(a), created, into).changes) continue
      hub.send([me], { t: 'save', key: a.key, art: a })
      if (into) hub.send([me], { t: 'place', key: a.key, folder: into })
    }
    res.status(204).end()
  })
  r.delete('/saves/:key', (req, res) => {
    release(db.prepare('DELETE FROM saves WHERE user_id = ? AND key = ? RETURNING data').all(req.user.id, req.params.key) as any[])
    hub.undid(req.user.id, 'saved', req.params.key)
    hub.send([req.user.id], { t: 'save', key: req.params.key, art: null })
    res.status(204).end()
  })

  /* Folders of the collection */
  const foldersOf = (me: number) => (db.prepare('SELECT id, name, sfw, auto FROM folders WHERE user_id = ? ORDER BY id').all(me) as any[]).map(({ id, name, sfw, auto }): Folder => ({ id, name, ...(sfw && { sfw: true }), ...(auto && { auto: JSON.parse(auto) }) }))
  const told = (me: number) => hub.send([me], { t: 'folders', folders: foldersOf(me) })
  const folderBody = z.object({ name: z.string().trim().min(1, 'Give the folder a name.').max(40, 'Keep the name under 40 characters.') })
  /** Whether these may go into that folder. One for SFW takes only what's known to be. */
  function admit(me: number, folder: number | null, keys: string[]) {
    if (!folder) return
    const f = foldersOf(me).find(f => f.id === folder)
    if (!f) throw folderGone()
    if (f.sfw && db.prepare("SELECT 1 FROM saves WHERE user_id = ? AND key IN (SELECT value FROM json_each(?)) AND json_extract(data, '$.explicit') IS NOT 0").get(me, JSON.stringify(keys))) throw new HttpError(400, `“${f.name}” only takes SFW artworks.`)
  }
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
    const me = req.user.id, id = Number(req.params.id), p = parse(folderBody.extend({ sfw: z.boolean(), auto: z.array(z.object({ kind: z.enum(['artist', 'tag']), value: z.string().trim().min(1).max(200) })).max(20) }).partial(), req.body)
    if (!foldersOf(me).some(f => f.id === id)) throw folderGone()
    if (p.name !== undefined) db.prepare('UPDATE folders SET name = ? WHERE id = ?').run(p.name, id)
    if (p.sfw !== undefined) db.prepare('UPDATE folders SET sfw = ? WHERE id = ?').run(p.sfw ? 1 : 0, id)
    if (p.auto !== undefined) db.prepare('UPDATE folders SET auto = ? WHERE id = ?').run(p.auto.length ? JSON.stringify(p.auto) : null, id)
    // What doesn't belong there anymore stays in the collection.
    const out = p.sfw ? (db.prepare("UPDATE saves SET folder = NULL WHERE user_id = ? AND folder = ? AND json_extract(data, '$.explicit') IS NOT 0 RETURNING key").all(me, id) as any[]).map(x => x.key as string) : []
    // New rules take what's in no folder yet. Nothing leaves another folder.
    const f = foldersOf(me).find(f => f.id === id)!
    const moved = p.auto ? (db.prepare('SELECT key, data FROM saves WHERE user_id = ? AND folder IS NULL').all(me) as any[]).filter(x => takes(f, JSON.parse(x.data))).map(x => x.key as string) : []
    if (moved.length) db.prepare('UPDATE saves SET folder = ? WHERE user_id = ? AND key IN (SELECT value FROM json_each(?))').run(id, me, JSON.stringify(moved))
    told(me)
    if (out.length) hub.send([me], { t: 'places', keys: out, folder: null })
    if (moved.length) hub.send([me], { t: 'places', keys: moved, folder: id })
    res.json({ out, moved })
  })
  // What's inside stays in the collection.
  r.delete('/folders/:id', (req, res) => {
    db.prepare('DELETE FROM folders WHERE id = ? AND user_id = ?').run(Number(req.params.id), req.user.id)
    told(req.user.id)
    res.status(204).end()
  })
  r.put('/saves/:key/folder', (req, res) => {
    const me = req.user.id, { folder } = parse(z.object({ folder: z.number().int().positive().nullable() }), req.body)
    admit(me, folder, [String(req.params.key)])
    if (!db.prepare('UPDATE saves SET folder = ? WHERE user_id = ? AND key = ?').run(folder, me, req.params.key).changes) throw new HttpError(404, 'That artwork isn’t in your collection.')
    hub.send([me], { t: 'place', key: req.params.key, folder })
    res.status(204).end()
  })
  // Many at once. What isn't in the collection anymore is passed over.
  r.put('/places', (req, res) => {
    const me = req.user.id, { keys, folder } = parse(z.object({ keys: z.array(z.string().max(200)).min(1).max(1000), folder: z.number().int().positive().nullable() }), req.body)
    admit(me, folder, keys)
    const moved = db.prepare('UPDATE saves SET folder = ? WHERE user_id = ? AND key IN (SELECT value FROM json_each(?)) RETURNING key').all(folder, me, JSON.stringify(keys)) as unknown as { key: string }[]
    if (moved.length) hub.send([me], { t: 'places', keys: moved.map(m => m.key), folder })
    res.status(204).end()
  })
  return r
}
