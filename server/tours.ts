/** Tours of a shared board: everyone who follows sees what the guide sees. Nothing is stored, a tour is over when the guide stops or leaves. */
import { Router } from 'express'
import { z } from 'zod'
import type { DB } from './db.ts'
import { HttpError } from './http.ts'
import type { Hub } from './hub.ts'
import { idOf, jointFor, jointPeople } from './joint.ts'
import type { Tour } from '../shared/types.ts'

const coord = z.number().finite().min(-1e7).max(1e7), size = z.number().finite().min(1).max(1e6)
const view = z.object({ desk: z.number().int().positive(), view: z.object({ x: coord, y: coord, w: size, h: size, focus: z.string().max(40).nullable() }) })
/** A reload or a bad connection isn't leaving. */
const PATIENCE = 30_000

export function tours(db: DB, hub: Hub) {
  const r = Router(), all = new Map<number, Tour>(), seen = new Map<number, number>()
  const tell = (desk: number, to = jointPeople(db, 'desk', desk)) => hub.send(to, { t: 'tour', desk, tour: all.get(desk) ?? null })
  const end = (desk: number) => { const on = [...jointPeople(db, 'desk', desk), ...all.get(desk)?.followers ?? []]; if (all.delete(desk)) tell(desk, on) }

  hub.startTour = (desk, me) => {
    const { name } = jointFor(db, 'desk', desk, me), now = all.get(desk)
    if (now && now.by !== me) throw new HttpError(409, 'Someone is giving a tour of this board already.')
    if (!now) { all.set(desk, { desk, by: me, followers: [], view: null }); seen.set(desk, Date.now()); tell(desk) }
    return name
  }
  r.get('/tours', (req, res) => { res.json([...all.values()].filter(t => jointPeople(db, 'desk', t.desk).includes(req.user.id))) })
  r.delete('/desks/:id/tour', (req, res) => {
    const id = idOf(req.params.id)
    if (all.get(id)?.by === req.user.id) end(id)
    res.status(204).end()
  })
  r.put('/desks/:id/tour/follow', (req, res) => {
    const { id } = jointFor(db, 'desk', idOf(req.params.id), req.user.id), t = all.get(id), me = req.user.id
    if (!t) throw new HttpError(404, 'This tour is over.')
    if (t.by === me) throw new HttpError(400, 'You’re the one giving this tour.')
    if (!t.followers.includes(me)) { t.followers.push(me); tell(id) }
    res.json(t)
  })
  r.delete('/desks/:id/tour/follow', (req, res) => {
    const id = idOf(req.params.id), t = all.get(id)
    if (t?.followers.includes(req.user.id)) { t.followers = t.followers.filter(u => u !== req.user.id); tell(id) }
    res.status(204).end()
  })
  hub.onView = (user, m) => {
    const p = view.safeParse(m), t = p.success && all.get(p.data.desk)
    if (!p.success || !t || t.by !== user) return
    t.view = p.data.view
    hub.send(t.followers, { t: 'tour-view', desk: t.desk, view: t.view })
  }
  const clock = setInterval(() => {
    for (const t of [...all.values()]) {
      const on = jointPeople(db, 'desk', t.desk), here = on.includes(t.by)
      if (here && hub.online(t.by)) seen.set(t.desk, Date.now()); else if (!here || Date.now() - seen.get(t.desk)! > PATIENCE) { end(t.desk); continue }
      const left = t.followers.filter(u => on.includes(u) && hub.online(u))
      if (left.length !== t.followers.length) { t.followers = left; tell(t.desk) }
    }
  }, 5000)
  clock.unref()
  return { router: r, stop: () => clearInterval(clock) }
}
