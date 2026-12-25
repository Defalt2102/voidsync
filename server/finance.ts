/** The Finance Planner's entries. Each belongs to one account, and nobody else ever gets to see it. */
import { Router } from 'express'
import { z } from 'zod'
import type { DB } from './db.ts'
import { HttpError, parse } from './http.ts'
import type { Hub } from './hub.ts'
import { MONEY_GROUPS } from '../shared/types.ts'

const MOST = 5000
const day = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/), amount = z.number().int().min(1).max(1e12), name = z.string().trim().min(1, 'Give it a name.').max(80)
const group = z.enum(MONEY_GROUPS), regular = { name, amount, every: z.enum(['week', 'month', 'quarter', 'year']), day, since: z.string().regex(/^\d{4}-\d{2}$/), paused: z.boolean().optional() }
const item = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('bill'), ...regular, group, remind: z.boolean(), sub: z.boolean().optional() }), z.object({ kind: z.literal('income'), ...regular }),
  z.object({ kind: z.literal('spent'), name: z.string().trim().max(80), amount, day, group }), z.object({ kind: z.literal('budget'), group, amount }),
  z.object({ kind: z.literal('goal'), name, amount, saved: z.number().int().min(0).max(1e12), day: day.nullable() }), z.object({ kind: z.literal('setup'), currency: z.string().regex(/^[A-Z]{3}$/) }),
])
export function finance(db: DB, hub: Hub) {
  const r = Router(), idOf = (id: string) => { if (!/^[\w-]{1,40}$/.test(id)) throw new HttpError(400, 'That entry isn’t valid.'); return id }
  r.get('/finance', (req, res) => { res.json((db.prepare('SELECT id, data FROM finance WHERE user_id = ?').all(req.user.id) as any[]).map(x => ({ id: x.id, ...JSON.parse(x.data) }))) })
  r.put('/finance/:id', (req, res) => {
    const it = parse(item, req.body), id = idOf(req.params.id), me = req.user.id
    if (!db.prepare('SELECT 1 FROM finance WHERE user_id = ? AND id = ?').get(me, id) && (db.prepare('SELECT count(*) n FROM finance WHERE user_id = ?').get(me) as any).n >= MOST) throw new HttpError(400, `That’s ${MOST.toLocaleString('en')} entries. Delete some old ones first.`)
    db.prepare('INSERT INTO finance VALUES (?, ?, ?) ON CONFLICT (user_id, id) DO UPDATE SET data = excluded.data').run(me, id, JSON.stringify(it))
    hub.send([me], { t: 'finance', id, item: { id, ...it } })
    res.status(204).end()
  })
  r.delete('/finance/:id', (req, res) => {
    const id = idOf(req.params.id)
    db.prepare('DELETE FROM finance WHERE user_id = ? AND id = ?').run(req.user.id, id)
    hub.send([req.user.id], { t: 'finance', id, item: null })
    res.status(204).end()
  })
  return r
}
