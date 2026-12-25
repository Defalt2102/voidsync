/**
 * Screens that admins stream. Picture and sound go straight from their browser to those of the viewers. This only knows who's
 * live, introduces the two browsers to each other, and keeps the small preview. A stage is a shared board (`desk:5`), open to
 * everyone on it, or `admins`.
 */
import type { WebSocket } from 'ws'
import express, { Router } from 'express'
import { z } from 'zod'
import type { DB } from './db.ts'
import { HttpError } from './http.ts'
import type { Hub } from './hub.ts'
import { jointPeople } from './joint.ts'
import { findUser, toUser } from './users.ts'
import type { Live } from '../shared/types.ts'

interface Running extends Omit<Live, 'viewers' | 'user' | 'preview'> { by: number; watching: Map<string, { user: number; ws: WebSocket }>; ws: WebSocket; timer?: ReturnType<typeof setTimeout>; shot: Buffer | null; shots: number }
const stage = z.string().regex(/^(admins|desk:\d{1,12})$/), peer = z.string().min(8).max(40)
const info = z.object({ stage, peer, live: z.object({ height: z.number().int().min(1).max(10_000), fps: z.number().int().min(1).max(240), sound: z.boolean(), mic: z.boolean(), title: z.string().trim().max(80) }).nullable() })
const signal = z.object({ stage, to: z.number().int(), peer, from: peer, data: z.unknown() })
/** For a connection that broke. The picture often survives that. */
const PATIENCE = 12_000
const MAX_VIEWERS = 25

export function streams(db: DB, hub: Hub) {
  const r = Router(), all = new Map<string, Running>()
  const admins = () => (db.prepare('SELECT id FROM users WHERE admin = 1 AND locked = 0').all() as any[]).map(a => a.id as number)
  const deskOf = (s: string) => (s === 'admins' ? null : Number(s.slice(5)))
  const audience = (s: string) => { const d = deskOf(s); return d ? jointPeople(db, 'desk', d) : admins() }
  const toLive = ({ by, watching, ws: _, timer: __, shot, shots, ...l }: Running): Live => ({ ...l, user: toUser(findUser(db, by)), viewers: [...new Set([...watching.values()].map(w => w.user))], preview: shot ? `/api/streams/${l.peer}/preview?n=${shots}` : null })
  const on = (s: string) => [...all.values()].filter(l => l.stage === s)
  const tell = (s: string, also: number[] = []) => hub.send([...audience(s), ...also], { t: 'streams', stage: s, lives: on(s).map(toLive) })
  const placed = (s: string) => { const d = deskOf(s); return !d || !!db.prepare("SELECT 1 FROM desk_blocks WHERE desk_id = ? AND json_extract(data, '$.type') = 'stream'").get(d) }
  function end(l: Running) {
    clearTimeout(l.timer)
    if (all.get(l.peer) !== l) return
    all.delete(l.peer)
    tell(l.stage, [l.by, ...[...l.watching.values()].map(w => w.user)])
    if (!on(l.stage).length) for (const id of audience(l.stage)) hub.unnotify(id, `live:${l.stage}`)
  }

  hub.onStream = (ws, user, m) => {
    const p = info.safeParse(m)
    if (!p.success) return
    const { stage: s, peer: id, live } = p.data, old = all.get(id)
    if (old && old.by !== user) return
    if (!live) return old && end(old)
    if (!audience(s).includes(user) || !admins().includes(user) || !placed(s)) return hub.send([user], { t: 'stream-refused', peer: id })
    if (old) {
      clearTimeout(old.timer)
      Object.assign(old, live, { ws, stage: s, timer: undefined })
      return tell(s)
    }
    // One at a time, as on Discord.
    for (const l of [...all.values()]) if (l.by === user) { hub.send([user], { t: 'stream-refused', peer: l.peer, elsewhere: true }); end(l) }
    all.set(id, { ...live, stage: s, peer: id, by: user, since: Date.now(), watching: new Map(), ws, shot: null, shots: 0 })
    tell(s)
    const d = deskOf(s), name = d ? (db.prepare('SELECT name FROM desks WHERE id = ?').get(d) as any)?.name : 'VoidSync'
    hub.live(user, s, name, live.title)
    hub.notify(audience(s).filter(u => u !== user), { key: `live:${s}`, kind: 'live', by: user, what: name, text: live.title, go: d ? `stream:${d}` : 'block:stream' })
  }
  hub.onStreamSignal = (ws, user, m) => {
    const p = signal.safeParse(m)
    if (!p.success) return
    const { stage: s, to, peer: other, from, data } = p.data, l = all.get(other) ?? all.get(from)
    if (!l || l.stage !== s) return
    const said = (data && typeof data === 'object' ? data : {}) as { join?: unknown; end?: unknown }
    if (l.by === to && l.peer === other) {
      if (!audience(s).includes(user)) return
      if (said.join && !l.watching.has(from)) {
        if (l.watching.size >= MAX_VIEWERS) return hub.send([user], { t: 'stream-signal', stage: s, by: to, peer: from, from: other, data: { full: true } })
        l.watching.set(from, { user, ws }); tell(s)
      }
      if (l.watching.get(from)?.user !== user) return
      if (said.end) { l.watching.delete(from); tell(s) }
    } else if (!(l.by === user && l.peer === from && l.watching.get(other)?.user === to)) return
    hub.send([to], { t: 'stream-signal', stage: s, by: user, peer: other, from, data })
  }
  hub.onLeft = ws => {
    for (const l of all.values()) {
      if (l.ws === ws) { clearTimeout(l.timer); l.timer = setTimeout(end, PATIENCE, l); l.timer.unref() }
      const gone = [...l.watching].filter(([, w]) => w.ws === ws)
      for (const [id] of gone) l.watching.delete(id)
      if (gone.length) tell(l.stage)
    }
  }
  /** Someone left the board, or the block did. */
  hub.stageChanged = desk => {
    const s = `desk:${desk}`, people = audience(s)
    for (const l of on(s)) {
      if (!people.includes(l.by) || !placed(s)) { hub.send([l.by], { t: 'stream-refused', peer: l.peer }); end(l); continue }
      for (const [id, w] of l.watching) if (!people.includes(w.user)) {
        l.watching.delete(id)
        hub.send([l.by], { t: 'stream-signal', stage: s, by: w.user, peer: l.peer, from: id, data: { end: true } })
      }
      tell(s)
    }
  }

  r.get('/streams', (req, res) => {
    const out: Record<string, Live[]> = {}
    for (const l of all.values()) if (audience(l.stage).includes(req.user.id)) (out[l.stage] ??= []).push(toLive(l))
    res.json(out)
  })
  r.put('/streams/:peer/preview', express.raw({ type: 'image/jpeg', limit: '80kb' }), (req, res) => {
    const l = all.get(String(req.params.peer))
    if (!l || l.by !== req.user.id || !Buffer.isBuffer(req.body) || req.body[0] !== 0xff || req.body[1] !== 0xd8) throw new HttpError(400, 'That isn’t a preview.')
    l.shot = req.body; l.shots++
    tell(l.stage)
    res.status(204).end()
  })
  r.get('/streams/:peer/preview', (req, res) => {
    const l = all.get(String(req.params.peer))
    if (!l?.shot || !audience(l.stage).includes(req.user.id)) throw new HttpError(404, 'This stream is over.')
    res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=60' }).send(l.shot)
  })
  return r
}
