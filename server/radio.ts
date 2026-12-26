/**
 * What only radios have, on top of rooms.ts: stations, songs that can't be played, votes, hearts, own files, the sound of
 * someone's browser tab, and the one radio of a shared board, whose people are always those on the board.
 */
import { Router } from 'express'
import { z } from 'zod'
import { tx, type DB } from './db.ts'
import { HttpError, parse } from './http.ts'
import type { Hub } from './hub.ts'
import { idOf, jointFor, jointPeople, newCode, type JointRow } from './joint.ts'
import { CHEERS, THEN } from '../shared/radio.ts'
import type { Cast, RoomState, RoomVideo, RadioRules } from '../shared/types.ts'

const MAX_STATIONS = 12
/** How often a song that can't be played is looked for again. */
const TRIES = 2
export const songTitle = z.string().trim().min(1).max(200)
const link = z.string().max(1000).regex(/^https?:\/\/\S+$/i, 'That isn’t a link.')

export interface RadioKit {
  stateOf: (row: JointRow) => RoomState; queueOf: (row: JointRow) => RoomVideo[]; saveQueue: (id: number, q: RoomVideo[]) => void
  start: (row: JointRow, v: RoomVideo | null, by: number | null, auto?: boolean) => void
  hereIn: (id: number) => number[]; changed: (id: number) => void; limit: (key: string) => void; newId: () => string
  /** Whoever isn't in it anymore stops counting as listening. */
  dropped: (id: number, user: number) => void
  castOf: (id: number) => Cast | null
  files: { keepSound: (id: string, user: number, room: number) => void; release: (a: { src: string }) => void }
}
export const rulesOf = (row: JointRow): RadioRules => ({ skip: 'anyone', then: 'again', ...(row.rules && JSON.parse(row.rules)) })
export const stationsOf = (row: JointRow): RoomVideo[] => JSON.parse(row.stations ?? '[]')

export function radio(db: DB, hub: Hub, k: RadioKit) {
  const r = Router()
  const rowOf = (id: number) => db.prepare('SELECT * FROM rooms WHERE id = ?').get(id) as JointRow | undefined
  const mine = (req: { params: any; user: { id: number } }) => {
    const row = jointFor(db, 'room', idOf(req.params.id), req.user.id)
    k.limit(String(req.user.id))
    if (!row.radio) throw new HttpError(400, 'Only radios can do that.')
    return row
  }
  /** Of a shared board's radio, the board's. */
  const ownerOf = (row: JointRow): number | null => (row.desk_id ? (db.prepare('SELECT owner_id FROM desks WHERE id = ?').get(row.desk_id) as any)?.owner_id ?? null : row.owner_id)

  /* ---------- What comes next ---------- */

  /** What was on lately, so favourites don't repeat all the time. */
  const lately = new Map<number, string[]>()
  function noted(id: number, video: RoomVideo | null) { if (video) lately.set(id, [video.id, ...(lately.get(id) ?? []).filter(x => x !== video.id)].slice(0, 200)) }
  function favourite(id: number, queue: RoomVideo[]) {
    const old = new Set((lately.get(id) ?? []).slice(0, Math.floor(queue.length / 2))), pool = queue.filter(v => !old.has(v.id)), weight = (v: RoomVideo) => 1 + Math.min(10, v.plays ?? 0) + 4 * (v.likes?.length ?? 0)
    let at = Math.random() * pool.reduce((n, v) => n + weight(v), 0)
    return pool.find(v => (at -= weight(v)) < 0) ?? pool.at(-1)!
  }
  /** `ended`: by itself, so it follows what people chose for the end of the playlist. */
  function next(row: JointRow, ended: boolean): { video: RoomVideo; auto?: boolean } | null {
    const queue = k.queueOf(row), good = queue.filter(v => !v.broken), s = k.stateOf(row), rules = rulesOf(row), i = queue.findIndex(v => v.id === s.video?.id), [station] = stationsOf(row)
    if (rules.then === 'favourites' && s.auto && good.length) return { video: favourite(row.id, good), auto: true }
    const rest = queue.slice(i + 1).find(v => !v.broken)
    if (rest) return { video: rest }
    if (ended && i >= 0 && rules.then === 'station' && station) return { video: station }
    if (ended && i >= 0 && rules.then === 'favourites' && good.length) return { video: favourite(row.id, good), auto: true }
    return good.length ? { video: good[0] } : null
  }
  /** With votes, only its owner, whoever added the song, and people listening alone skip right away. */
  function maySkip(row: JointRow, user: number) {
    const s = k.stateOf(row), here = k.hereIn(row.id)
    return rulesOf(row).skip === 'anyone' || !s.video || !s.playing || ownerOf(row) === user || s.video.by === user || here.every(u => u === user)
  }

  /* ---------- Votes to skip, and songs that can't be played: both count those listening ---------- */

  const votes = new Map<number, { video: string; users: Set<number> }>()
  const votesOf = (row: JointRow) => { const v = votes.get(row.id), here = k.hereIn(row.id); return v && v.video === k.stateOf(row).video?.id ? [...v.users].filter(u => here.includes(u)) : [] }
  const broken = new Map<number, { video: string; url: string; users: Set<number>; other: { url: string; title?: string } | null }>()

  /** Someone voted, reported or left. Tells whether that changed what's on. */
  function count(id: number): boolean {
    const row = rowOf(id), here = k.hereIn(id)
    if (!row?.radio || !here.length) return false
    const s = k.stateOf(row), v = votesOf(row), b = broken.get(id)
    if (s.video && v.length && v.length * 2 > here.length) {
      votes.delete(id)
      const to = next(row, false)
      k.start(row, to?.video ?? null, null, to?.auto)
      return true
    }
    if (!b || !s.video || s.video.id !== b.video || s.video.url !== b.url) { if (b) broken.delete(id); return false }
    // As long as someone hears it, it goes on.
    if (!here.every(u => b.users.has(u))) return false
    broken.delete(id)
    const queue = k.queueOf(row), it = queue.find(x => x.id === b.video)
    if (it && b.other && (it.tries ?? 0) < TRIES) {
      const now: RoomVideo = { ...it, url: b.other.url, tries: (it.tries ?? 0) + 1 }
      k.saveQueue(id, queue.map(x => (x === it ? now : x)))
      k.start(row, now, null, s.auto)
      return true
    }
    if (it) k.saveQueue(id, queue.map(x => (x === it ? { ...it, broken: true } : x)))
    const to = next(rowOf(id)!, false)
    k.start(rowOf(id)!, to?.video ?? null, null, to?.auto)
    return true
  }
  r.post('/rooms/:id/vote', (req, res) => {
    const row = mine(req), { video } = parse(z.object({ video: z.string().max(20) }), req.body), s = k.stateOf(row), me = req.user.id
    if (s.video?.id !== video) return void res.status(204).end()
    if (!k.hereIn(row.id).includes(me)) throw new HttpError(400, 'Tune in to vote.')
    if (votes.get(row.id)?.video !== video) votes.set(row.id, { video, users: new Set() })
    const v = votes.get(row.id)!.users
    if (!v.delete(me)) v.add(me)
    count(row.id)
    k.changed(row.id)
    res.status(204).end()
  })
  /** This browser can't play it: it's gone, blocked in this country, or not allowed outside its site. `other` is another version it found. */
  r.post('/rooms/:id/broken', (req, res) => {
    const row = mine(req), p = parse(z.object({ video: z.string().max(20), url: z.string().max(1000), other: z.object({ url: link, title: songTitle.optional() }).nullable() }), req.body), s = k.stateOf(row)
    if (s.video?.id !== p.video || s.video.url !== p.url) return void res.status(204).end()
    const b = broken.get(row.id)
    if (b?.video !== p.video || b.url !== p.url) broken.set(row.id, { video: p.video, url: p.url, users: new Set(), other: null })
    const now = broken.get(row.id)!
    now.users.add(req.user.id)
    now.other ??= p.other
    if (count(row.id)) k.changed(row.id)
    res.status(204).end()
  })
  /** A song that came as a name only, such as from Spotify, was found somewhere it can be played by everyone. Null: it's nowhere. */
  r.post('/rooms/:id/videos/:video/found', (req, res) => {
    const row = mine(req), { url, to } = parse(z.object({ url: z.string().max(1000), to: link.nullable() }), req.body), queue = k.queueOf(row), it = queue.find(v => v.id === req.params.video)
    if (!it?.find || it.url !== url) return void res.status(204).end()
    const { find: _, ...rest } = it, now: RoomVideo = { ...rest, url: to ?? it.url }
    k.saveQueue(row.id, queue.map(v => (v === it ? now : v)))
    const s = k.stateOf(row)
    if (s.video?.id === it.id) k.start(row, now, null, s.auto)
    k.changed(row.id)
    res.status(204).end()
  })

  /* ---------- Stations ---------- */

  r.post('/rooms/:id/station', (req, res) => {
    const row = mine(req), p = parse(z.object({ url: link, title: songTitle, cover: z.string().max(500).regex(/^https:\/\/\S+$/).nullable(), entry: z.uuid().optional() }), req.body)
    if (!maySkip(row, req.user.id)) throw new HttpError(403, 'People vote on skipping here.')
    const old = stationsOf(row), it: RoomVideo = { id: old.find(s => s.url === p.url)?.id ?? k.newId(), url: p.url, title: p.title, station: true, by: req.user.id, ...(p.cover && { cover: p.cover }), ...(p.entry && { entry: p.entry }) }
    db.prepare('UPDATE rooms SET stations = ? WHERE id = ?').run(JSON.stringify([it, ...old.filter(s => s.url !== p.url)].slice(0, MAX_STATIONS)), row.id)
    k.start(row, it, req.user.id)
    k.changed(row.id)
    res.status(201).json({ id: it.id })
  })

  /* ---------- Hearts, cheers, and how the radio works ---------- */

  r.put('/rooms/:id/videos/:video/like', (req, res) => {
    const row = mine(req), { on } = parse(z.object({ on: z.boolean() }), req.body), me = req.user.id
    k.saveQueue(row.id, k.queueOf(row).map(v => {
      if (v.id !== req.params.video) return v
      const { likes = [], ...rest } = v, now = [...likes.filter(u => u !== me), ...(on ? [me] : [])]
      return { ...rest, ...(now.length && { likes: now }) }
    }))
    k.changed(row.id)
    res.status(204).end()
  })
  r.post('/rooms/:id/cheer', (req, res) => {
    const row = mine(req), { emoji } = parse(z.object({ emoji: z.enum(CHEERS) }), req.body)
    hub.send(jointPeople(db, 'room', row.id), { t: 'room-cheer', id: row.id, emoji, by: req.user.id })
    res.status(204).end()
  })
  r.put('/rooms/:id/rules', (req, res) => {
    const row = mine(req), p = parse(z.object({ skip: z.enum(['anyone', 'vote']).optional(), then: z.enum(THEN).optional() }), req.body), owner = ownerOf(row)
    if (owner !== null && owner !== req.user.id) throw new HttpError(403, 'Only the radio’s owner can change this.')
    db.prepare('UPDATE rooms SET rules = ? WHERE id = ?').run(JSON.stringify({ ...rulesOf(row), ...p }), row.id)
    k.changed(row.id)
    res.status(204).end()
  })

  /* ---------- Own files ---------- */

  r.post('/rooms/:id/sounds', (req, res) => {
    const row = mine(req), p = parse(z.object({ file: z.string().regex(/^[0-9a-f]{32}$/), title: songTitle }), req.body), queue = k.queueOf(row), me = req.user.id
    k.files.keepSound(p.file, me, row.id)
    const it: RoomVideo = { id: k.newId(), url: `/api/files/${p.file}`, title: p.title, by: me }
    k.saveQueue(row.id, [...queue, it])
    if (!k.stateOf(row).video) k.start(row, it, me)
    k.changed(row.id)
    res.status(201).json({ id: it.id })
  })
  /** A song was taken off the playlist. */
  const removed = (v?: RoomVideo) => { if (v?.url.startsWith('/api/files/')) k.files.release({ src: v.url }) }

  /* ---------- The sound of someone's tab goes from browser to browser. This only introduces them to each other. ---------- */

  hub.onSignal = (user, m) => {
    const p = z.object({ room: z.number().int(), to: z.number().int(), peer: z.string().max(40), from: z.string().max(40), data: z.unknown() }).safeParse(m)
    if (!p.success) return
    const { room, to, peer, from, data } = p.data, cast = k.castOf(room), on = jointPeople(db, 'room', room)
    // Always between the one who shares and someone listening.
    if (!cast || !on.includes(user) || !on.includes(to) || !((cast.by === to && cast.peer === peer) || (cast.by === user && cast.peer === from))) return
    hub.send([to], { t: 'signal', room, by: user, peer, from, data })
  }

  /* ---------- The radio of a shared board ---------- */

  // Blocks that were there before boards had one, or came with a template.
  r.post('/desks/:id/radio', (req, res) => {
    const desk = jointFor(db, 'desk', idOf(req.params.id), req.user.id)
    k.limit(String(req.user.id))
    hub.deskRadio(desk.id, true)
    res.status(204).end()
  })
  hub.deskRadio = (desk, make = false) => {
    const people = jointPeople(db, 'desk', desk)
    if (make && people.length) db.prepare("INSERT OR IGNORE INTO rooms (name, code, created, radio, desk_id) SELECT name, ?, ?, 1, id FROM desks WHERE id = ?").run(newCode(), Date.now(), desk)
    const row = db.prepare('SELECT * FROM rooms WHERE desk_id = ?').get(desk) as JointRow | undefined
    if (!row) return
    const had = jointPeople(db, 'room', row.id), gone = had.filter(u => !people.includes(u)), fresh = people.filter(u => !had.includes(u))
    if (!gone.length && !fresh.length) return
    tx(db, () => {
      for (const u of gone) db.prepare('DELETE FROM room_members WHERE room_id = ? AND user_id = ?').run(row.id, u)
      for (const u of fresh) db.prepare('INSERT INTO room_members VALUES (?, ?)').run(row.id, u)
    })
    for (const u of gone) { k.dropped(row.id, u); hub.send([u], { t: 'room-gone', id: row.id }) }
    k.changed(row.id)
  }
  return { router: r, next, maySkip, votesOf, count, noted, ownerOf, removed }
}
