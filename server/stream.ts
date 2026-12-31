/**
 * Screens people stream. Picture and sound go straight from their browser to those of the viewers. This only knows who's live,
 * introduces the two browsers to each other, and keeps the small preview. Who may know of a stream at all is decided here, by what
 * its streamer chose (`to`). It's looked up anew each time, so whoever isn't meant anymore stops watching.
 */
import type { WebSocket } from 'ws'
import express, { Router } from 'express'
import { z } from 'zod'
import type { DB } from './db.ts'
import { HttpError } from './http.ts'
import { friendIds, type Hub } from './hub.ts'
import { jointPeople } from './joint.ts'
import { findUser, toUser } from './users.ts'
import type { Live } from '../shared/types.ts'

const peer = z.string().min(8).max(40), person = z.number().int().positive()
const audience = z.discriminatedUnion('kind', [z.object({ kind: z.literal('everyone') }), z.object({ kind: z.literal('friends') }), z.object({ kind: z.literal('people'), people: z.array(person).max(500) }), z.object({ kind: z.literal('board'), desk: person })])
const info = z.object({ peer, live: z.object({ to: audience, height: z.number().int().min(1).max(10_000), fps: z.number().int().min(1).max(240), sound: z.boolean(), mic: z.boolean(), cam: z.enum(['small', 'large']).optional(), title: z.string().trim().max(80) }).nullable() })
const signal = z.object({ to: z.number().int(), peer, from: peer, data: z.unknown() })
type Running = NonNullable<z.infer<typeof info>['live']> & Pick<Live, 'peer' | 'since'> & {
  by: number; watching: Map<string, { user: number; ws: WebSocket }>; ws: WebSocket; timer?: ReturnType<typeof setTimeout>; shot: Buffer | null; shots: number
  /** Who knows of it, and who has it under their bell. */
  told: Set<number>; rung: Set<number>
}
/** For a connection that broke. The picture often survives that. */
const PATIENCE = 12_000
const MAX_VIEWERS = 25
/** Starting over within this doesn't reach people's phones again. */
const AGAIN = 10 * 60_000

export function streams(db: DB, hub: Hub) {
  const r = Router(), all = new Map<string, Running>(), pushed = new Map<string, number>()
  // Those from before the server started. Whoever still streams says so again.
  db.prepare("DELETE FROM notices WHERE kind = 'live'").run()
  /** Those they blocked, and who blocked them. */
  const apart = (id: number) => new Set((db.prepare('SELECT user_id a, other b FROM barred WHERE user_id = ?1 OR other = ?1').all(id) as any[]).map(b => (b.a === id ? b.b : b.a) as number))
  /** Everyone who may see it, besides the streamer. Never someone who blocked them, or is blocked. */
  function meant(l: Pick<Running, 'by' | 'to'>): Set<number> {
    const { to, by } = l, friends = to.kind === 'friends' || to.kind === 'people' ? friendIds(db, by) : []
    const ids = to.kind === 'everyone' ? (db.prepare('SELECT id FROM users WHERE locked = 0').all() as any[]).map(u => u.id as number)
      : to.kind === 'board' ? jointPeople(db, 'desk', to.desk) : to.kind === 'people' ? friends.filter(f => to.people.includes(f)) : friends
    const not = apart(by)
    return new Set(ids.filter(id => id !== by && !not.has(id)))
  }
  const may = (l: Running, id: number) => l.by === id || meant(l).has(id)
  /**
   * Who watches is for those who are in it together: the streamer, everyone else who watches, and those on a shared board. The rest
   * only learn how many, and nobody gets the name of someone they blocked or who blocked them.
   */
  function toLive({ by, to, watching, ws: _, timer: __, told: ___, rung: ____, shot, shots, ...l }: Running, id: number | null): Live {
    const viewers = [...new Set([...watching.values()].map(w => w.user))], names = to.kind === 'board' || id === by || (id !== null && viewers.includes(id)), not = names && id !== null && viewers.length ? apart(id) : null
    return { ...l, user: toUser(findUser(db, by)), viewers: viewers.length, ...(names && { who: viewers.filter(v => !not?.has(v)).map(v => toUser(findUser(db, v))) }), ...(to.kind === 'board' && { desk: to.desk }), preview: shot ? `/api/streams/${l.peer}/preview?n=${shots}` : null }
  }
  function tell(l: Running) {
    const now = meant(l), gone = [...l.told].filter(id => !now.has(id))
    for (const [id, w] of l.watching) if (w.user !== l.by && !now.has(w.user)) {
      l.watching.delete(id)
      hub.send([l.by], { t: 'stream-signal', by: w.user, peer: l.peer, from: id, data: { end: true } })
    }
    if (gone.length) hub.send(gone, { t: 'stream-off', peer: l.peer })
    for (const id of gone) if (l.rung.delete(id)) hub.unnotify(id, `live:${l.by}`)
    l.told = now
    // Each of those who learn names gets their own list.
    const inside = new Set([l.by, ...(l.to.kind === 'board' ? now : [...l.watching.values()].map(w => w.user))])
    hub.send([...now].filter(id => !inside.has(id)), { t: 'stream-on', live: toLive(l, null) })
    for (const id of inside) hub.send([id], { t: 'stream-on', live: toLive(l, id) })
  }
  /** With everyone as its audience, only friends hear of it. The others see it in their block. */
  function ring(l: Running) {
    const near = new Set(l.to.kind === 'everyone' ? friendIds(db, l.by) : l.told), fresh = [...l.told].filter(id => near.has(id) && !l.rung.has(id)), now = Date.now()
    for (const [k, at] of pushed) if (at < now - AGAIN) pushed.delete(k)
    const what = l.to.kind === 'board' ? (db.prepare('SELECT name FROM desks WHERE id = ?').get(l.to.desk) as any)?.name ?? '' : ''
    for (const id of fresh) {
      const k = `${l.by}/${id}`
      l.rung.add(id)
      hub.notify([id], { key: `live:${l.by}`, kind: 'live', by: l.by, what, text: l.title, go: `streams:${l.by}` }, !pushed.has(k))
      if (!pushed.has(k)) pushed.set(k, now)
    }
  }
  function end(l: Running) {
    clearTimeout(l.timer)
    if (all.get(l.peer) !== l) return
    all.delete(l.peer)
    hub.send([...meant(l), ...l.told, l.by], { t: 'stream-off', peer: l.peer })
    for (const id of l.rung) hub.unnotify(id, `live:${l.by}`)
  }
  const onBoard = (l: Pick<Running, 'by' | 'to'>) => l.to.kind !== 'board' || jointPeople(db, 'desk', l.to.desk).includes(l.by)

  hub.onStream = (ws, user, m) => {
    const p = info.safeParse(m)
    if (!p.success) return
    const { peer: id, live } = p.data, old = all.get(id)
    if (old && old.by !== user) return
    if (!live) return old && end(old)
    if (!onBoard({ by: user, to: live.to })) { hub.send([user], { t: 'stream-refused', peer: id }); return old && end(old) }
    if (old) {
      clearTimeout(old.timer)
      const other = JSON.stringify(old.to) !== JSON.stringify(live.to)
      Object.assign(old, live, { cam: live.cam, ws, timer: undefined })
      tell(old)
      return other ? ring(old) : undefined
    }
    // One at a time, as on Discord.
    for (const l of [...all.values()]) if (l.by === user) { hub.send([user], { t: 'stream-refused', peer: l.peer, elsewhere: true }); end(l) }
    const l: Running = { ...live, peer: id, by: user, since: Date.now(), watching: new Map(), ws, shot: null, shots: 0, told: new Set(), rung: new Set() }
    all.set(id, l)
    tell(l); ring(l)
    hub.live(user, live.to.kind === 'board' ? live.to.desk : null, l.told, live.title)
  }
  hub.onStreamSignal = (ws, user, m) => {
    const p = signal.safeParse(m)
    if (!p.success) return
    const { to, peer: other, from, data } = p.data, l = all.get(other) ?? all.get(from)
    if (!l) return
    const said = (data && typeof data === 'object' ? data : {}) as { join?: unknown; end?: unknown }
    if (l.by === to && l.peer === other) {
      if (said.join && !l.watching.has(from)) {
        if (!may(l, user)) return
        if (l.watching.size >= MAX_VIEWERS) return hub.send([user], { t: 'stream-signal', by: to, peer: from, from: other, data: { full: true } })
        l.watching.set(from, { user, ws }); tell(l)
      }
      if (l.watching.get(from)?.user !== user) return
      if (said.end) { l.watching.delete(from); tell(l) }
    } else if (!(l.by === user && l.peer === from && l.watching.get(other)?.user === to)) return
    hub.send([to], { t: 'stream-signal', by: user, peer: other, from, data })
  }
  hub.onLeft = ws => {
    for (const l of all.values()) {
      if (l.ws === ws) { clearTimeout(l.timer); l.timer = setTimeout(end, PATIENCE, l); l.timer.unref() }
      const gone = [...l.watching].filter(([, w]) => w.ws === ws)
      for (const [id] of gone) l.watching.delete(id)
      if (gone.length) tell(l)
    }
  }
  hub.together = (a, b) => [...all.values()].some(l => { const inside = new Set([l.by, ...[...l.watching.values()].map(w => w.user)]); return inside.has(a) && inside.has(b) })
  /** Friends, blocked people or those on a shared board changed. */
  hub.circlesChanged = () => {
    for (const l of [...all.values()]) {
      if (!onBoard(l)) { hub.send([l.by], { t: 'stream-refused', peer: l.peer }); end(l); continue }
      const now = meant(l)
      if (now.size !== l.told.size || [...now].some(id => !l.told.has(id))) tell(l)
    }
  }

  r.get('/streams', (req, res) => { res.json([...all.values()].filter(l => may(l, req.user.id)).map(l => toLive(l, req.user.id))) })
  r.put('/streams/:peer/preview', express.raw({ type: 'image/jpeg', limit: '80kb' }), (req, res) => {
    const l = all.get(String(req.params.peer))
    if (!l || l.by !== req.user.id || !Buffer.isBuffer(req.body) || req.body[0] !== 0xff || req.body[1] !== 0xd8) throw new HttpError(400, 'That isn’t a preview.')
    l.shot = req.body; l.shots++
    tell(l)
    res.status(204).end()
  })
  r.get('/streams/:peer/preview', (req, res) => {
    const l = all.get(String(req.params.peer))
    if (!l?.shot || !may(l, req.user.id)) throw new HttpError(404, 'This stream is over.')
    res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=60' }).send(l.shot)
  })
  return r
}
