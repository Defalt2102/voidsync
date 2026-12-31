/** Tier lists: artworks, characters and shows, sorted into rows by one or several people. Codes and members are in joint.ts. */
import { z } from 'zod'
import { sharedArt } from './board.ts'
import { tx, type DB } from './db.ts'
import { HttpError, parse, rateLimiter } from './http.ts'
import type { Hub } from './hub.ts'
import { idOf, joint, jointFor, type JointRow } from './joint.ts'
import type { TierItem, TierList, TierRow } from '../shared/types.ts'

const MAX_ITEMS = 300
const ROWS: TierRow[] = [['S', 15], ['A', 45], ['B', 85], ['C', 150], ['D', 230], ['F', 300]].map(([name, hue]) => ({ id: String(name).toLowerCase(), name: String(name), hue: Number(hue) }))
const toItem = (r: any): TierItem => ({ ...JSON.parse(r.data), id: r.id, row: r.row, pos: r.pos, by: r.by })

const same = (i: { link: string; art?: { key: string } }) => i.art?.key ?? i.link
export function tiers(db: DB, hub: Hub) {
  const rowsOf = (t: JointRow): TierRow[] => (t.rows ? JSON.parse(t.rows) : ROWS)
  const { router: r, people, changed } = joint<TierList>(db, hub, 'tier', {
    full: (base, t) => ({ ...base, rows: rowsOf(t), items: (db.prepare('SELECT * FROM tier_items WHERE tier_id = ? ORDER BY pos, id').all(t.id) as any[]).map(toItem) }),
    event: tier => ({ t: 'tier', tier }), gone: id => ({ t: 'tier-gone', id }),
  })
  const limit = rateLimiter(600, 60_000, 'That’s a lot of changes at once. Wait a moment and try again.')
  const id = z.string().regex(/^[\w-]{8,40}$/), pos = z.number().finite().min(-1e9).max(1e9), row = z.string().max(20).nullable()
  const item = z.object({
    id, pos, row: row.default(null), title: z.string().trim().min(1).max(300), sub: z.string().trim().max(300).optional(), art: sharedArt.optional(), explicit: z.boolean().optional(),
    // Artworks from the sites the blocks show, characters and shows from AniList.
    src: z.string().max(500).regex(/^(https:\/\/(cdn\.donmai\.us|img\d\.gelbooru\.com|i\.pximg\.net|i\.pinimg\.com|s4\.anilist\.co)\/|\/api\/demo\/art\/)[^\s"'\\]*$/, 'That picture can’t be on a tier list.'),
    link: z.string().max(500).regex(/^https:\/\/(danbooru\.donmai\.us|gelbooru\.com|www\.pixiv\.net|www\.pinterest\.com|anilist\.co)\//),
  })
  const tell = (tier: number, items: TierItem[], gone: string[] = []) => hub.send(people(tier), { t: 'tier-items', tier, items, gone })
  /** A row that was removed in the meantime counts as none. */
  const there = (t: JointRow, row: string | null) => (row && rowsOf(t).some(x => x.id === row) ? row : null)

  r.post('/tiers/:id/items', (req, res) => {
    const t = jointFor(db, 'tier', idOf(req.params.id), req.user.id), { items } = parse(z.object({ items: z.array(item).min(1).max(50) }), req.body)
    limit(String(req.user.id))
    const added = tx(db, () => {
      const had = (db.prepare('SELECT data FROM tier_items WHERE tier_id = ?').all(t.id) as any[]).map(x => same(JSON.parse(x.data))), links = new Set(had), out: TierItem[] = []
      for (const { id, pos, row, ...data } of items) {
        // Twice the same makes no sense on a tier list.
        if (links.has(same(data))) continue
        if (links.size >= MAX_ITEMS) throw new HttpError(400, `A tier list holds up to ${MAX_ITEMS} pictures.`)
        links.add(same(data))
        const made = db.prepare('INSERT OR IGNORE INTO tier_items (tier_id, id, data, row, pos, by) VALUES (?, ?, ?, ?, ?, ?) RETURNING *').get(t.id, id, JSON.stringify(data), there(t, row), pos, req.user.id)
        if (made) out.push(toItem(made))
      }
      return out
    })
    if (added.length) tell(t.id, added)
    res.status(201).json(added)
  })
  r.patch('/tiers/:id/items/:item', (req, res) => {
    const t = jointFor(db, 'tier', idOf(req.params.id), req.user.id), p = parse(z.object({ row, pos }), req.body)
    limit(String(req.user.id))
    const now = db.prepare('UPDATE tier_items SET row = ?, pos = ? WHERE tier_id = ? AND id = ? RETURNING *').get(there(t, p.row), p.pos, t.id, req.params.item)
    if (!now) throw new HttpError(404, 'Someone took this off the list.')
    tell(t.id, [toItem(now)])
    res.status(204).end()
  })
  r.delete('/tiers/:id/items/:item', (req, res) => {
    const t = jointFor(db, 'tier', idOf(req.params.id), req.user.id)
    db.prepare('DELETE FROM tier_items WHERE tier_id = ? AND id = ?').run(t.id, req.params.item)
    tell(t.id, [], [req.params.item])
    res.status(204).end()
  })
  r.put('/tiers/:id/rows', (req, res) => {
    const t = jointFor(db, 'tier', idOf(req.params.id), req.user.id)
    const { rows } = parse(z.object({ rows: z.array(z.object({ id: z.string().regex(/^[\w-]{1,20}$/), name: z.string().trim().min(1, 'Give the row a name.').max(20, 'Keep row names under 20 characters.'), hue: z.number().int().min(0).max(359) })).min(1).max(12).refine(l => new Set(l.map(x => x.id)).size === l.length) }), req.body)
    limit(String(req.user.id))
    tx(db, () => {
      db.prepare('UPDATE tiers SET rows = ? WHERE id = ?').run(JSON.stringify(rows), t.id)
      // What was in a removed row is unsorted again.
      db.prepare(`UPDATE tier_items SET row = NULL WHERE tier_id = ? AND row NOT IN (${rows.map(() => '?').join()})`).run(t.id, ...rows.map(x => x.id))
    })
    changed(t.id)
    res.status(204).end()
  })
  r.post('/tiers/:id/reset', (req, res) => {
    const t = jointFor(db, 'tier', idOf(req.params.id), req.user.id)
    db.prepare('UPDATE tier_items SET row = NULL WHERE tier_id = ?').run(t.id)
    changed(t.id)
    res.status(204).end()
  })
  return r
}
