/** Watchrooms: one video, at the same spot for everyone. Radios are the same with a playlist that stays.
 * The server keeps the time, browsers follow it (web/src/lib/together.ts). */
import { randomBytes } from 'node:crypto'
import type { WebSocket } from 'ws'
import { z } from 'zod'
import type { DB } from './db.ts'
import { HttpError, parse, rateLimiter } from './http.ts'
import { friendIds, type Hub } from './hub.ts'
import { idOf, joint, jointFor, jointPeople, type JointRow } from './joint.ts'
import { findUser } from './users.ts'
import { JAM_LINK } from '../shared/jam.ts'
import type { Jam, Room, RoomState, RoomVideo, Watching } from '../shared/types.ts'

const MAX_QUEUE = 300, MAX_TRACKS = 300
/** How long a room keeps playing with nobody there, so a reload or a lost connection doesn't pause it. */
const EMPTY = 12_000
const JAM = 12 * 3600_000

export function rooms(db: DB, hub: Hub, empty = EMPTY) {
  /** Which rooms each connection has open. */
  const open = new Map<WebSocket, { user: number; ids: Set<number> }>()
  const leaving = new Map<number, NodeJS.Timeout>()
  const hereIn = (id: number) => [...new Set([...open.values()].filter(o => o.ids.has(id)).map(o => o.user))]
  const stateOf = (row: JointRow): RoomState => ({ video: null, playing: false, pos: 0, rate: 1, at: 0, rev: 0, by: null, ...(row.state && JSON.parse(row.state)), now: Date.now() })
  const queueOf = (row: JointRow): RoomVideo[] => JSON.parse(row.queue)
  /** Where the video is now. */
  const spot = (s: RoomState) => s.pos + (s.playing ? ((Date.now() - s.at) / 1000) * s.rate : 0)

  /** Who hears a Spotify song in full. The others only get a preview, and its end isn't the song's. */
  const inFull = new Map<number, { video: string; users: Set<number> }>()
  /** What the host of a Jam is playing. Only kept while the server runs. */
  const jamming = new Map<number, Jam['now']>()
  const jamOf = (row: JointRow): Jam | null => {
    const jam = row.jam && JSON.parse(row.jam)
    // Nobody ends them here, so an old one goes by itself.
    return jam && Date.now() - jam.since < JAM ? { url: jam.url, by: jam.by, now: jamming.get(row.id) ?? null } : null
  }

  const { router: r, people, changed, add } = joint<Room>(db, hub, 'room', {
    full: (base, row) => ({ ...base, queue: queueOf(row), state: stateOf(row), here: hereIn(row.id), radio: !!row.radio, jam: jamOf(row) }),
    made: (id, body) => { if (body.radio === true) db.prepare('UPDATE rooms SET radio = 1 WHERE id = ?').run(id) },
    event: room => ({ t: 'room', room }), gone: id => ({ t: 'room-gone', id }),
    left: (id, user) => { for (const o of open.values()) if (o.user === user) o.ids.delete(id); here(id); tellFriends(user) },
  })
  const limit = rateLimiter(300, 60_000, 'That’s a lot of changes at once. Wait a moment and try again.')

  function save(id: number, old: RoomState, next: Partial<RoomState>, by: number | null): RoomState {
    const { now: _, ...s } = { ...old, at: Date.now(), ...next, by, rev: old.rev + 1 }
    db.prepare('UPDATE rooms SET state = ? WHERE id = ?').run(JSON.stringify(s), id)
    return { ...s, now: Date.now() }
  }
  const saveQueue = (id: number, queue: RoomVideo[]) => db.prepare('UPDATE rooms SET queue = ? WHERE id = ?').run(JSON.stringify(queue), id)
  const start = (row: JointRow, video: RoomVideo | null, by: number | null) => save(row.id, stateOf(row), { video, playing: !!video, pos: 0, rate: 1 }, by)

  /** Someone came or went. Tells everyone, and pauses once nobody's left. */
  function here(id: number) {
    const now = hereIn(id)
    hub.send(people(id), { t: 'room-here', id, here: now })
    clearTimeout(leaving.get(id)); leaving.delete(id)
    if (now.length) return
    leaving.set(id, setTimeout(() => {
      leaving.delete(id)
      try {
        const row = db.prepare('SELECT * FROM rooms WHERE id = ?').get(id) as JointRow | undefined, s = row && stateOf(row)
        // As it was when the last one left.
        if (!s?.playing) return
        const state = save(id, s, { playing: false, pos: Math.max(0, spot(s) - (empty / 1000) * s.rate) }, null)
        hub.send(people(id), { t: 'room-state', id, state })
      } catch { /* the server is shutting down */ }
    }, empty).unref())
  }
  hub.watching = (user): Watching | null => {
    const id = [...open.values()].filter(o => o.user === user).flatMap(o => [...o.ids]).at(-1)
    if (id === undefined || !findUser(db, user)?.watching) return null
    const room = db.prepare('SELECT id, name, radio FROM rooms WHERE id = ?').get(id) as any
    return room ? { id: room.id, name: room.name, radio: !!room.radio } : null
  }
  const tellFriends = (user: number) => { if (findUser(db, user)?.watching) hub.send(friendIds(db, user), { t: 'watching', userId: user, room: hub.watching(user) }) }
  // One click, no code: straight into the room a friend is in.
  r.post('/friends/:id/room', (req, res) => {
    const friend = idOf(req.params.id), room = friendIds(db, req.user.id).includes(friend) ? hub.watching(friend) : null
    if (!room) throw new HttpError(404, 'They’re not in a watchroom anymore.')
    res.json(add(room.id, req.user.id))
  })
  hub.onRooms = (ws, user, ids) => {
    const before = open.get(ws)?.ids ?? new Set<number>()
    const now = new Set(ids.filter(id => before.has(id) || jointPeople(db, 'room', id).includes(user)))
    if (now.size) open.set(ws, { user, ids: now }); else open.delete(ws)
    for (const id of new Set([...before, ...now])) if (before.has(id) !== now.has(id)) here(id)
    if (before.size !== now.size || [...now].some(id => !before.has(id))) tellFriends(user)
  }

  const videoId = z.string().max(20)
  // Playing, pausing, jumping or another speed. Only counts for the video it was meant for.
  r.post('/rooms/:id/play', (req, res) => {
    const row = jointFor(db, 'room', idOf(req.params.id), req.user.id)
    const p = parse(z.object({ video: videoId, playing: z.boolean(), pos: z.number().min(0).max(1e6), rate: z.number().min(0.25).max(4), at: z.number() }), req.body)
    limit(String(req.user.id))
    const old = stateOf(row), now = Date.now()
    if (old.video?.id !== p.video) return void res.json(old)
    // `at` makes up for the time this took to get here.
    const state = save(row.id, old, { playing: p.playing, pos: p.pos, rate: p.rate, at: Math.min(now, Math.max(now - 3000, p.at)) }, req.user.id)
    hub.send(people(row.id), { t: 'room-state', id: row.id, state })
    res.json(state)
  })
  const videoUrl = z.string().max(1000).regex(/^https?:\/\/\S+$/i, 'That isn’t a link.')
  const songTitle = z.string().trim().min(1).max(200)
  r.post('/rooms/:id/videos', (req, res) => {
    const row = jointFor(db, 'room', idOf(req.params.id), req.user.id)
    const p = parse(z.object({ url: videoUrl, later: z.boolean() }), req.body)
    limit(String(req.user.id))
    const video: RoomVideo = { id: randomBytes(8).toString('hex'), url: p.url }, queue = queueOf(row)
    if (row.radio) {
      if (queue.length >= MAX_TRACKS) throw new HttpError(400, `A playlist holds up to ${MAX_TRACKS} songs.`)
      saveQueue(row.id, [...queue, video])
      if (!p.later || !stateOf(row).video) start(row, video, req.user.id)
    } else if (p.later && stateOf(row).video) {
      if (queue.length >= MAX_QUEUE) throw new HttpError(400, `The list holds up to ${MAX_QUEUE} videos.`)
      saveQueue(row.id, [...queue, video])
    } else start(row, video, req.user.id)
    changed(row.id)
    res.status(201).json({ id: video.id })
  })
  // A whole playlist at once. Played right away, it goes before what's waiting.
  r.post('/rooms/:id/list', (req, res) => {
    const row = jointFor(db, 'room', idOf(req.params.id), req.user.id)
    const p = parse(z.object({ videos: z.array(z.object({ url: videoUrl, title: songTitle.optional() })).min(1).max(MAX_QUEUE), later: z.boolean() }), req.body)
    limit(String(req.user.id))
    if (row.radio) throw new HttpError(400, 'Only watchrooms take these.')
    const queue = queueOf(row), all = p.videos.map((v): RoomVideo => ({ id: randomBytes(8).toString('hex'), ...v })), now = p.later && stateOf(row).video ? null : all.shift()!
    const added = all.slice(0, MAX_QUEUE - queue.length)
    if (!now && !added.length) throw new HttpError(400, `The list holds up to ${MAX_QUEUE} videos.`)
    saveQueue(row.id, p.later ? [...queue, ...added] : [...added, ...queue])
    if (now) start(row, now, req.user.id)
    changed(row.id)
    res.status(201).json({ added: added.length + (now ? 1 : 0) })
  })
  r.delete('/rooms/:id/list', (req, res) => {
    const row = jointFor(db, 'room', idOf(req.params.id), req.user.id)
    limit(String(req.user.id))
    if (row.radio) throw new HttpError(400, 'A radio keeps its playlist.')
    saveQueue(row.id, [])
    changed(row.id)
    res.status(204).end()
  })
  // On to the next one, or to a certain one. When a video ends, every browser asks for this, and only the first counts.
  r.post('/rooms/:id/next', (req, res) => {
    const row = jointFor(db, 'room', idOf(req.params.id), req.user.id)
    const p = parse(z.object({ from: videoId.nullable(), to: videoId.optional(), ended: z.boolean().optional(), preview: z.boolean().optional(), rev: z.number().int().optional() }), req.body)
    limit(String(req.user.id))
    const full = inFull.get(row.id), here = hereIn(row.id)
    if (p.preview && full && full.video === p.from && here.some(u => full.users.has(u))) return void res.status(204).end()
    // A playlist goes round and round.
    const queue = queueOf(row), s = stateOf(row), next = p.to ? queue.find(v => v.id === p.to) : row.radio ? queue[(queue.findIndex(v => v.id === s.video?.id) + 1) % queue.length] : queue[0]
    if ((s.video?.id ?? null) === p.from && (p.rev === undefined || p.rev === s.rev) && (next || !p.to)) {
      if (!row.radio) saveQueue(row.id, queue.filter(v => v !== next))
      start(row, next ?? null, p.ended ? null : req.user.id)
      changed(row.id)
    }
    res.status(204).end()
  })
  r.post('/rooms/:id/full', (req, res) => {
    const row = jointFor(db, 'room', idOf(req.params.id), req.user.id), { video } = parse(z.object({ video: videoId }), req.body)
    limit(String(req.user.id))
    if (inFull.get(row.id)?.video !== video) inFull.set(row.id, { video, users: new Set() })
    inFull.get(row.id)!.users.add(req.user.id)
    res.status(204).end()
  })
  // A whole album or playlist at once.
  r.post('/rooms/:id/songs', (req, res) => {
    const row = jointFor(db, 'room', idOf(req.params.id), req.user.id)
    const { songs } = parse(z.object({ songs: z.array(z.object({ url: z.string().max(200).regex(/^https:\/\/open\.spotify\.com\/(track|episode)\/\w{10,40}$/), title: songTitle })).min(1).max(MAX_TRACKS) }), req.body)
    limit(String(req.user.id))
    if (!row.radio) throw new HttpError(400, 'Only radios keep a playlist.')
    const queue = queueOf(row), added = songs.slice(0, MAX_TRACKS - queue.length).map((s): RoomVideo => ({ id: randomBytes(8).toString('hex'), ...s }))
    if (!added.length) throw new HttpError(400, `A playlist holds up to ${MAX_TRACKS} songs.`)
    saveQueue(row.id, [...queue, ...added])
    if (!stateOf(row).video) start(row, added[0], req.user.id)
    changed(row.id)
    res.status(201).json({ added: added.length })
  })

  // Spotify lets nobody show a Jam elsewhere, so this keeps its link, and its host's browser says what's on.
  const jamChanged = (id: number, jam: Jam | null) => hub.send(people(id), { t: 'room-jam', id, jam })
  r.put('/rooms/:id/jam', (req, res) => {
    const row = jointFor(db, 'room', idOf(req.params.id), req.user.id)
    const { url } = parse(z.object({ url: z.string().max(500).regex(JAM_LINK, 'That isn’t the link of a Spotify Jam.') }), req.body)
    limit(String(req.user.id))
    if (!row.radio) throw new HttpError(400, 'Jams can be shared in a radio.')
    jamming.delete(row.id)
    db.prepare('UPDATE rooms SET jam = ? WHERE id = ?').run(JSON.stringify({ url, by: req.user.id, since: Date.now() }), row.id)
    // Two kinds of music at once would be a mess.
    const s = stateOf(row)
    if (s.playing) save(row.id, s, { playing: false, pos: spot(s) }, req.user.id)
    changed(row.id)
    res.status(204).end()
  })
  r.delete('/rooms/:id/jam', (req, res) => {
    const row = jointFor(db, 'room', idOf(req.params.id), req.user.id)
    limit(String(req.user.id))
    jamming.delete(row.id)
    db.prepare('UPDATE rooms SET jam = NULL WHERE id = ?').run(row.id)
    jamChanged(row.id, null)
    res.status(204).end()
  })
  const seconds = z.number().min(0).max(1e6)
  r.put('/rooms/:id/jam/now', (req, res) => {
    const row = jointFor(db, 'room', idOf(req.params.id), req.user.id), jam = jamOf(row)
    const { now } = parse(z.object({ now: z.object({
      title: z.string().min(1).max(300), artist: z.string().max(300), cover: z.string().max(300).regex(/^https:\/\/[\w-]+(\.[\w-]+)*\.(scdn\.co|spotifycdn\.com)\/[\w/-]+$/).nullable(),
      url: z.string().max(200).regex(/^https:\/\/open\.spotify\.com\/(track|episode)\/\w+$/), pos: seconds, duration: seconds, playing: z.boolean() }).nullable() }), req.body)
    limit(String(req.user.id))
    if (jam?.by !== req.user.id) throw new HttpError(403, 'Only the host of a Jam knows what it plays.')
    jamming.set(row.id, now && { ...now, at: Date.now() })
    jamChanged(row.id, jamOf(row))
    res.status(204).end()
  })
  r.delete('/rooms/:id/videos/:video', (req, res) => {
    const row = jointFor(db, 'room', idOf(req.params.id), req.user.id)
    const queue = queueOf(row), rest = queue.filter(v => v.id !== req.params.video)
    saveQueue(row.id, rest)
    if (row.radio && stateOf(row).video?.id === req.params.video) start(row, rest[queue.findIndex(v => v.id === req.params.video) % (rest.length || 1)] ?? null, req.user.id)
    changed(row.id)
    res.status(204).end()
  })
  // The player knows what a song is called. The first browser to hear it tells the others.
  r.patch('/rooms/:id/videos/:video', (req, res) => {
    const row = jointFor(db, 'room', idOf(req.params.id), req.user.id), { title } = parse(z.object({ title: songTitle }), req.body)
    limit(String(req.user.id))
    const queue = queueOf(row), it = queue.find(v => v.id === req.params.video)
    if (it && it.title !== title) { saveQueue(row.id, queue.map(v => (v === it ? { ...v, title } : v))); changed(row.id) }
    res.status(204).end()
  })
  // Another order. Songs someone added or removed in the meantime are fine.
  r.put('/rooms/:id/order', (req, res) => {
    const row = jointFor(db, 'room', idOf(req.params.id), req.user.id), { ids } = parse(z.object({ ids: z.array(videoId).max(MAX_TRACKS) }), req.body)
    limit(String(req.user.id))
    const at = (v: RoomVideo) => { const i = ids.indexOf(v.id); return i < 0 ? ids.length : i }
    saveQueue(row.id, queueOf(row).sort((a, b) => at(a) - at(b)))
    changed(row.id)
    res.status(204).end()
  })
  return r
}
