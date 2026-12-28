/** The full profile: a banner of one's own, what someone puts on it, and what they did lately. Who may see it is in people.ts. */
import { Router } from 'express'
import { z } from 'zod'
import { sharedArt } from './board.ts'
import { audience } from './circles.ts'
import type { DB } from './db.ts'
import { parse } from './http.ts'
import type { Hub } from './hub.ts'
import { idOf } from './joint.ts'
import { knownTo } from './people.ts'
import { findUser, toMe, toUser, watcherIds } from './users.ts'
import type { Activity, Me, Profile, ProfileWidget } from '../shared/types.ts'

const id = z.string().min(1).max(20), line = (n: number) => z.string().trim().max(n)
const widget = z.discriminatedUnion('kind', [
  z.object({ id, kind: z.literal('art'), title: line(60), arts: z.array(sharedArt).max(8) }),
  z.object({ id, kind: z.literal('watching') }), z.object({ id, kind: z.literal('listening') }),
  z.object({ id, kind: z.literal('game'), name: line(80), text: line(300), image: z.string().max(400).regex(/^https:\/\/shared\.(fastly|akamai|cloudflare)\.steamstatic\.com\/[^\s"'\\]+$/).nullable() }),
  z.object({ id, kind: z.literal('text'), title: line(60), text: line(600) }),
])
export function profiles(db: DB, hub: Hub, entries: (user: number) => Activity[], changed: (me: Me) => void) {
  const r = Router()
  r.get('/users/:id/profile', (req, res) => {
    const me = req.user.id, u = knownTo(db, me, idOf(req.params.id)), mine = u.id === me, near = mine || watcherIds(db, me).includes(u.id)
    const widgets = JSON.parse(u.widgets || '[]') as ProfileWidget[], has = (kind: ProfileWidget['kind']) => near && widgets.some(w => w.kind === kind)
    res.json({
      ...toUser(u), bio: u.bio, pronouns: u.pronouns, since: u.created, birthday: near ? u.birthday : null,
      // What someone put there is for friends and people in their groups.
      widgets: near ? widgets : [],
      shows: has('watching') ? (db.prepare("SELECT title, cover, episode, total FROM watched WHERE user_id = ? AND state = 'watching' ORDER BY at DESC LIMIT 4").all(u.id) as any[]).map(w => ({ ...w })) : [],
      heard: has('listening') ? hub.hearing(u.id) ?? JSON.parse(u.heard || 'null') : null,
      activity: mine || audience(db, u.id).includes(me) ? entries(u.id).slice(0, 40) : [],
    } satisfies Profile)
  })
  r.put('/me/widgets', (req, res) => {
    const { widgets } = parse(z.object({ widgets: z.array(widget).max(8, 'A profile holds up to 8 widgets.') }), req.body)
    db.prepare('UPDATE users SET widgets = ? WHERE id = ?').run(JSON.stringify(widgets), req.user.id)
    const me = toMe(findUser(db, req.user.id))
    changed(me)
    res.json(me)
  })
  return r
}
