/** Countdowns to something, alone or with friends. Codes, members and names are in joint.ts. */
import { z } from 'zod'
import type { DB } from './db.ts'
import { parse } from './http.ts'
import type { Hub } from './hub.ts'
import { idOf, joint, jointFor } from './joint.ts'
import type { Countdown } from '../shared/types.ts'

export function countdowns(db: DB, hub: Hub) {
  const { router: r, changed } = joint<Countdown>(db, hub, 'countdown', {
    full: (base, c) => ({ ...base, at: c.at, yearly: !!c.yearly }),
    event: countdown => ({ t: 'countdown', countdown }), gone: id => ({ t: 'countdown-gone', id }),
  })
  r.put('/countdowns/:id/when', (req, res) => {
    const c = jointFor(db, 'countdown', idOf(req.params.id), req.user.id)
    const p = parse(z.object({ at: z.number().int().min(0).max(8e15 / 2), yearly: z.boolean() }), req.body)
    db.prepare('UPDATE countdowns SET at = ?, yearly = ? WHERE id = ?').run(p.at, +p.yearly, c.id)
    changed(c.id)
    res.status(204).end()
  })
  return r
}
