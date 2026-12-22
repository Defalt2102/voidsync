/** Who is looking at what people own together right now, such as a checklist. Browsers say what's in view, see web/src/lib/seeing.ts. */
import type { DB } from './db.ts'
import type { Hub } from './hub.ts'
import { jointPeople, type JointKind } from './joint.ts'
import { JOINTS } from './users.ts'

const PATTERN = new RegExp(`^(${JOINTS.join('|')})s:(\\d{1,12})$`)
export function seeing(db: DB, hub: Hub) {
  /** By connection, so someone with two tabs is there until both are gone. */
  const by = new Map<unknown, { user: number; what: Set<string> }>()
  const lookers = (key: string) => [...new Set([...by.values()].filter(o => o.what.has(key)).map(o => o.user))]
  hub.lookers = lookers
  const on = (key: string, user: number) => { const m = PATTERN.exec(key); return !!m && jointPeople(db, m[1] as JointKind, +m[2]).includes(user) }
  hub.onSeeing = (ws, user, keys) => {
    const before = by.get(ws)?.what ?? new Set<string>(), now = new Set(keys.filter(k => before.has(k) || on(k, user)))
    if (now.size) by.set(ws, { user, what: now }); else by.delete(ws)
    // Whoever just came learns who else is there, everyone else learns about them.
    for (const key of new Set([...before, ...now])) if (before.has(key) !== now.has(key)) { const users = lookers(key); hub.send(users, { t: 'seeing', what: key, users }) }
  }
}
