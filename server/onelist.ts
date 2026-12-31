/**
 * Up to 1.56 there was a release tracker next to the watchlist, with its own list of shows in the block. Its shows move to the
 * watchlist of whoever had it. On a shared board nobody knows whose they were: they stay
 * in the block, where nothing shows them anymore.
 */
import { allToday, today } from '../shared/today.ts'
import type { DB } from './db.ts'

const COVER = /^(https:\/\/s4\.anilist\.co\/[^\s"'\\]*|\/api\/demo\/art\/[^\s"'\\]*)$/
export function oneList(db: DB) {
  const groups = new Map<string, { table: string; owner: number; blocks: any[] }>()
  for (const [table, who] of [['blocks', 'user_id'], ['desk_blocks', 'desk_id']]) for (const r of db.prepare(`SELECT ${who} owner, data FROM ${table} WHERE json_extract(data, '$.type') IN ('releases', 'watchlist') ORDER BY rowid`).all() as any[]) {
    const b = JSON.parse(r.data), key = `${table} ${r.owner} ${table === 'blocks' ? b.board ?? 'main' : ''}`
    if (!groups.has(key)) groups.set(key, { table, owner: r.owner, blocks: [] })
    groups.get(key)!.blocks.push(b)
  }
  const keep = db.prepare(`INSERT INTO watched (user_id, id, title, cover, total, state, episode, at) VALUES (?, ?, ?, ?, NULL, 'watching', ?, ?)
    ON CONFLICT DO UPDATE SET state = 'watching' WHERE state = 'planned'`)
  for (const { table, owner, blocks } of groups.values()) {
    const old = blocks.filter(b => b.type === 'releases')
    if (!old.length) continue
    const mine = table === 'blocks', who = mine ? 'user_id' : 'desk_id', shows = new Map<number, any>(), seen: Record<string, number> = {}
    for (const b of old) {
      for (const s of Array.isArray(b.config?.shows) ? b.config.shows : []) if (Number.isInteger(s?.id) && s.id > 0 && !shows.has(s.id)) shows.set(s.id, { id: s.id, title: String(s.title ?? '').trim().slice(0, 200) || 'Untitled', cover: COVER.test(s.cover ?? '') ? s.cover : '' })
      for (const [id, n] of Object.entries(b.config?.seen ?? {})) if (Number.isInteger(n) && (n as number) > (seen[id] ?? 0)) seen[id] = Math.min(10_000, n as number)
    }
    if (mine) { let at = Date.now(); for (const s of shows.values()) keep.run(owner, s.id, s.title, s.cover, seen[s.id] ?? 0, at--) }
    // The tracker's place stays, as on shared boards everyone's own reminder setting is tied to its id. A second one would only show the same.
    const [first] = old, { shows: _, seen: __, ...config } = first.config ?? {}
    if (old.some(b => b.config?.remind)) config.remind = true
    if (!mine) Object.assign(config, { shows: [...shows.values()], seen })
    db.prepare(`UPDATE ${table} SET data = ? WHERE ${who} = ? AND id = ?`).run(JSON.stringify({ ...first, type: 'watchlist', w: Math.max(288, first.w), h: Math.max(264, first.h), config }), owner, first.id)
    for (const b of blocks) if (b.id !== first.id) db.prepare(`DELETE FROM ${table} WHERE ${who} = ? AND id = ?`).run(owner, b.id)
  }
  for (const t of db.prepare(`SELECT id, data FROM templates WHERE data LIKE '%"releases"%'`).all() as any[]) {
    const list = JSON.parse(t.data) as any[], had = list.some(b => b.type === 'releases')
    let one = false
    if (had) db.prepare('UPDATE templates SET data = ? WHERE id = ?').run(JSON.stringify(list.filter(b => b.type !== 'watchlist').flatMap(b => (b.type !== 'releases' ? [b] : one ? [] : (one = true, [{ ...b, type: 'watchlist', w: Math.max(288, b.w), h: Math.max(264, b.h) }])))), t.id)
  }
}

/** Since 1.85: blocks that became part of others are turned into them, and those that left are taken off, on all boards and in templates. */
export function asToday(db: DB) {
  const old = "('video', 'calendar', 'season', 'gcal', 'applecal', 'outlookcal', 'deskchat', 'github', 'duel', 'clock', 'patchnotes', 'news')"
  for (const table of ['blocks', 'desk_blocks']) for (const r of db.prepare(`SELECT rowid at, data FROM ${table} WHERE json_extract(data, '$.type') IN ${old}`).all() as any[]) {
    const b = today(JSON.parse(r.data))
    if (b) db.prepare(`UPDATE ${table} SET data = ? WHERE rowid = ?`).run(JSON.stringify(b), r.at); else db.prepare(`DELETE FROM ${table} WHERE rowid = ?`).run(r.at)
  }
  // Shared-Chats (the only chats with a `desk_id`) and art duels, with all that was in them. files.ts then removes the files nobody has anymore.
  db.exec(`DELETE FROM notices WHERE go IN (SELECT 'chat:' || id FROM conversations WHERE desk_id IS NOT NULL);
    DELETE FROM conversations WHERE desk_id IS NOT NULL;
    DROP TABLE IF EXISTS duel_pics; DROP TABLE IF EXISTS duel_members; DROP TABLE IF EXISTS duels`)
  for (const t of db.prepare('SELECT id, data FROM templates').all() as any[]) {
    const now = JSON.stringify(allToday(JSON.parse(t.data)))
    // One that only had blocks which are gone would be empty.
    if (now === '[]') db.prepare('DELETE FROM templates WHERE id = ?').run(t.id); else if (now !== t.data) db.prepare('UPDATE templates SET data = ? WHERE id = ?').run(now, t.id)
  }
}
