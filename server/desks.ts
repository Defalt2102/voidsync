/** Shared boards ("desks", as `boards` are a person's own). Everyone on one sees and arranges the same blocks. Codes and members are in joint.ts. */
import { z } from 'zod'
import { jointOf, common, withChanges } from '../shared/own.ts'
import { merge } from '../shared/merge.ts'
import type { Block, Desk } from '../shared/types.ts'
import { block, blocks, FOR_ADMINS, MAX_BLOCKS } from './board.ts'
import { tx, type DB } from './db.ts'
import { HttpError, parse, rateLimiter } from './http.ts'
import { memberIds, type Hub } from './hub.ts'
import { idOf, joint, jointFor, jointPeople, newCode } from './joint.ts'

const MAX_SIZE = 60_000
const coord = z.number().finite().min(-1e6).max(1e6)
const cursor = z.object({ desk: z.number().int().positive(), x: coord, y: coord, hold: z.object({ id: z.string().max(40), x: coord, y: coord, w: z.number().min(0).max(20000), h: z.number().min(0).max(20000), over: z.boolean().optional() }).nullable() })

export function desks(db: DB, hub: Hub) {
  const blocksOf = (id: number) => (db.prepare('SELECT data FROM desk_blocks WHERE desk_id = ? ORDER BY rowid').all(id) as any[]).map(r => JSON.parse(r.data) as Block)
  /** A checklist, watchroom and so on placed here is open to everyone here, as long as whoever placed it is on it. */
  function open(b: Block, by: number, people: number[]) {
    if (jointOf(b)?.[0] === 'gallery') return
    const it = jointOf(b)
    if (!it || !jointPeople(db, ...it).includes(by)) return
    // Someone who can't have more of them doesn't get this one.
    for (const p of people) try { hub.adders[it[0]]?.(it[1], p) } catch { /* the block says so */ }
  }
  /** What people placed there opens to whoever comes. */
  function came(id: number, user: number) {
    for (const row of db.prepare('SELECT data, by FROM desk_blocks WHERE desk_id = ? AND by IS NOT NULL').all(id) as any[]) open(JSON.parse(row.data), row.by, [user])
    left(id)
  }
  function left(id: number) { hub.deskPeople(id); hub.deskRadio(id); hub.circlesChanged() }
  const { router: r, people, changed } = joint<Desk>(db, hub, 'desk', {
    full: (base, d) => ({ ...base, blocks: (db.prepare('SELECT count(*) n FROM desk_blocks WHERE desk_id = ?').get(d.id) as any).n, ...(d.chat_id && { chat: d.chat_id }) }),
    bound: d => !!d.chat_id,
    event: desk => ({ t: 'desk', desk }), gone: id => ({ t: 'desk-gone', id }),
    joined: came, left,
  })
  // The board of a group chat: made when someone first wants it, and always with the same people and name.
  hub.groupBoard = chat => {
    const d = db.prepare('SELECT * FROM desks WHERE chat_id = ?').get(chat) as any, c = db.prepare('SELECT name, owner_id FROM conversations WHERE id = ?').get(chat) as any
    if (!d || !c) return
    const on = people(d.id), now = memberIds(db, chat), come = now.filter(u => !on.includes(u)), gone = on.filter(u => !now.includes(u))
    if (!come.length && !gone.length && d.name === c.name && d.owner_id === c.owner_id) return
    tx(db, () => {
      for (const u of gone) db.prepare('DELETE FROM desk_members WHERE desk_id = ? AND user_id = ?').run(d.id, u)
      for (const u of come) db.prepare('INSERT INTO desk_members VALUES (?, ?)').run(d.id, u)
      db.prepare('UPDATE desks SET name = ?, owner_id = ? WHERE id = ?').run(c.name, c.owner_id, d.id)
    })
    for (const u of come) came(d.id, u)
    if (gone.length) { left(d.id); hub.send(gone, { t: 'desk-gone', id: d.id }) }
    changed(d.id)
  }
  r.post('/conversations/:id/board', (req, res) => {
    const me = req.user.id, c = db.prepare("SELECT c.* FROM conversations c JOIN members m ON m.conversation_id = c.id WHERE c.id = ? AND m.user_id = ? AND c.type = 'group'").get(idOf(req.params.id), me) as any
    if (!c) throw new HttpError(404, 'That group doesn’t exist, or you’re not in it.')
    const had = db.prepare('SELECT id FROM desks WHERE chat_id = ?').get(c.id) as any
    const id = had?.id ?? tx(db, () => {
      const made = db.prepare('INSERT INTO desks (name, code, owner_id, created, chat_id) VALUES (?, ?, ?, ?, ?) RETURNING id').get(c.name, newCode(), c.owner_id, Date.now(), c.id) as any
      for (const u of memberIds(db, c.id)) db.prepare('INSERT INTO desk_members VALUES (?, ?)').run(made.id, u)
      return made.id as number
    })
    res.json(changed(id))
  })
  const limit = rateLimiter(600, 60_000, 'That’s a lot of changes at once. Wait a moment and try again.')

  r.get('/desks/blocks', (req, res) => {
    const mine = db.prepare('SELECT desk_id id FROM desk_members WHERE user_id = ?').all(req.user.id) as any[]
    res.json(Object.fromEntries(mine.map(d => [d.id, blocksOf(d.id)])))
  })
  r.get('/desks/:id/blocks', (req, res) => { res.json(blocksOf(jointFor(db, 'desk', idOf(req.params.id), req.user.id).id)) })
  r.patch('/desks/:id/blocks', (req, res) => {
    const me = req.user.id, d = jointFor(db, 'desk', idOf(req.params.id), me), values = z.record(z.string().max(40), z.unknown()), id = z.string().min(1).max(40)
    const patch = parse(z.object({ add: blocks(z.array(block).max(MAX_BLOCKS)), change: z.array(z.object({ id, top: values, config: values })).max(MAX_BLOCKS), remove: z.array(id).max(MAX_BLOCKS) }), req.body)
    limit(String(me))
    if (patch.add.some(b => b.type === 'bot')) throw new HttpError(400, 'A Discord bot connection can’t be on a shared board.')
    if (!req.user.admin && patch.add.some(b => FOR_ADMINS.includes(b.type))) throw new HttpError(403, 'Only admins can add this block.')
    const find = db.prepare('SELECT data FROM desk_blocks WHERE desk_id = ? AND id = ?'), placed: Block[] = []
    const upsert = tx(db, () => {
      for (const x of patch.remove) db.prepare('DELETE FROM desk_blocks WHERE desk_id = ? AND id = ?').run(d.id, x)
      const now = [...patch.add.map(b => [null, b as Block] as const), ...patch.change.flatMap(c => {
        const row = find.get(d.id, c.id) as any
        // Someone else removed it in the meantime.
        if (!row) return []
        const old = JSON.parse(row.data) as Block
        return [[old, { ...parse(block, withChanges(old, c)), id: old.id, type: old.type } as Block] as const]
      })]
      const all = now.map(([old, b]) => {
        const it = { ...common(b), board: `desk:${d.id}` }, data = JSON.stringify(it), had = old && jointOf(old), has = jointOf(it)
        if (data.length > MAX_SIZE) throw new HttpError(400, 'That’s too much for one block on a shared board.')
        const same = !!had === !!has && had?.[0] === has?.[0] && had?.[1] === has?.[1]
        db.prepare('INSERT INTO desk_blocks (desk_id, id, data) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET data = excluded.data').run(d.id, it.id, data)
        if (!same || !old) {
          const mine = !!has && jointPeople(db, ...has).includes(me)
          db.prepare('UPDATE desk_blocks SET by = ? WHERE desk_id = ? AND id = ?').run(mine ? me : null, d.id, it.id)
          if (mine) placed.push(it)
        }
        return it
      })
      if (all.length && blocksOf(d.id).length > MAX_BLOCKS) throw new HttpError(400, `A board holds up to ${MAX_BLOCKS} blocks.`)
      return all
    })
    const on = people(d.id)
    for (const b of placed) open(b, me, on)
    if (upsert.some(b => b.type === 'radio' && !b.config.room)) hub.deskRadio(d.id, true)
    // A gallery or frame placed here becomes everyone's, or a copy of it does.
    for (const b of placed) if (jointOf(b)?.[0] === 'gallery') try {
      const { id } = hub.gallery(me, b.id, d.id, b.config.id as number)
      if (id !== b.config.id) { b.config.id = id; db.prepare('UPDATE desk_blocks SET data = ? WHERE desk_id = ? AND id = ?').run(JSON.stringify(b), d.id, b.id) }
    } catch { /* the block says so */ }
    hub.send(on, { t: 'desk-blocks', desk: d.id, by: me, patch: { upsert, remove: patch.remove.filter(x => !upsert.some(b => b.id === x)) } })
    res.status(204).end()
  })

  // What someone wrote in a note, and what it was before. Whatever others wrote meanwhile stays.
  r.put('/desks/:id/notes/:block', (req, res) => {
    const me = req.user.id, d = jointFor(db, 'desk', idOf(req.params.id), me), text = z.string().max(40_000, 'This note is full.'), p = parse(z.object({ base: text, text }), req.body)
    limit(String(me))
    const row = db.prepare('SELECT data FROM desk_blocks WHERE desk_id = ? AND id = ?').get(d.id, req.params.block) as any, b = row && JSON.parse(row.data) as Block
    if (b?.type !== 'note') throw new HttpError(404, 'Someone removed this note.')
    const now = String(b.config.text ?? ''), next = merge(p.base, p.text, now), rev = (Number(b.config.rev) || 0) + 1
    if (next === now) return void res.json({ text: now, rev: rev - 1 })
    b.config = { ...b.config, text: next, rev }
    const data = JSON.stringify(b)
    if (data.length > MAX_SIZE || next.length > 40_000) throw new HttpError(400, 'This note is full.')
    db.prepare('UPDATE desk_blocks SET data = ? WHERE desk_id = ? AND id = ?').run(data, d.id, b.id)
    hub.send(people(d.id), { t: 'desk-blocks', desk: d.id, by: me, patch: { upsert: [b], remove: [] } })
    res.json({ text: next, rev })
  })

  // Where someone points, and what they carry. Only for those looking at the same board.
  hub.onCursor = (user, m) => {
    const p = cursor.safeParse(m)
    if (!p.success) return
    const { desk, ...at } = p.data, on = people(desk)
    if (on.includes(user)) hub.send(hub.lookers(`desks:${desk}`).filter(id => id !== user && on.includes(id)), { t: 'cursor', desk, user, ...at })
  }
  return r
}
