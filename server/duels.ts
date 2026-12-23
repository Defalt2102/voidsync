/**
 * Art duels: two pictures, everyone picks the better one, and a ranking builds up over all games. Up to five people meet in a lobby.
 * The server decides which two meet and when a round is over. Codes and members are in joint.ts.
 */
import { z } from 'zod'
import { sharedArt } from './board.ts'
import { tx, type DB } from './db.ts'
import { HttpError, parse, rateLimiter } from './http.ts'
import type { Hub } from './hub.ts'
import { idOf, joint, jointFor, type JointRow } from './joint.ts'
import type { Duel, DuelNow, DuelPic, DuelRules } from '../shared/types.ts'

export const PLAYERS = 5
const MAX_PICS = 300, START = 1000, K = 40
/** How long everyone sees who chose what. */
const SHOWN = 2200
type Pair = [string, string]
interface State { rules: DuelRules; phase: DuelNow['phase']; ready: number[]; playing: number[]; n: number; pair: Pair | null; next: Pair | null; votes: Record<string, string>; until: number | null; /** Pairs that met already, newest last. */ met: string[]; /** Rounds in a row nobody voted in. */ idle: number; taste: Duel['taste'] }
const EMPTY: State = { rules: { sfw: true, length: 20, pace: 20 }, phase: 'lobby', ready: [], playing: [], n: 0, pair: null, next: null, votes: {}, until: null, met: [], idle: 0, taste: {} }
const keyOf = (a: string, b: string) => (a < b ? `${a} ${b}` : `${b} ${a}`)
const any = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)]

export function duels(db: DB, hub: Hub) {
  const stateOf = (row: JointRow): State => ({ ...EMPTY, ...(row.state && JSON.parse(row.state)) })
  const save = (id: number, s: State) => { db.prepare('UPDATE duels SET state = ? WHERE id = ?').run(JSON.stringify(s), id); if (s.until) due.set(id, s.until); else due.delete(id) }
  const nowOf = (s: State): DuelNow => ({ phase: s.phase, ready: s.ready, playing: s.playing, n: s.n, pair: s.pair, next: s.next, voted: Object.keys(s.votes).map(Number), votes: s.phase === 'shown' ? s.votes : {}, until: s.phase === 'vote' ? s.until : null, now: Date.now() })
  /** When rounds end by themselves. */
  const due = new Map<number, number>()
  const picsOf = (id: number) => (db.prepare('SELECT * FROM duel_pics WHERE duel_id = ? ORDER BY rowid').all(id) as any[]).map((p): DuelPic => ({ id: p.id, art: JSON.parse(p.data), by: p.by, score: Math.round(p.score), wins: p.wins, seen: p.seen }))
  const { router: r, people, changed } = joint<Duel>(db, hub, 'duel', {
    max: PLAYERS,
    full: (base, row) => { const s = stateOf(row); return { ...base, ...nowOf(s), rules: s.rules, taste: s.taste, pics: picsOf(row.id) } },
    event: duel => ({ t: 'duel', duel }), gone: id => ({ t: 'duel-gone', id }),
    left: (id, user) => {
      const row = rowOf(id)
      if (!row) return void due.delete(id)
      const s = stateOf(row), { [user]: _, ...votes } = s.votes
      save(id, { ...s, ready: s.ready.filter(u => u !== user), playing: s.playing.filter(u => u !== user), votes: s.phase === 'vote' ? votes : s.votes })
      settle(id)
    },
  })
  const rowOf = (id: number) => db.prepare('SELECT * FROM duels WHERE id = ?').get(id) as JointRow | undefined
  const tell = (id: number, s: State, more: { scores?: Record<string, [number, number, number]>; taste?: Duel['taste'] } = {}) => hub.send(people(id), { t: 'duel-now', id, now: nowOf(s), ...more })
  for (const row of db.prepare("SELECT * FROM duels WHERE state LIKE '%\"until\":%'").all() as unknown as JointRow[]) { const s = stateOf(row); if (s.until) due.set(row.id, s.until) }
  const limit = rateLimiter(400, 60_000, 'That’s a lot at once. Wait a moment and try again.')

  /** One that was in few duels, against one that's about as good. */
  function draw(id: number, s: State, not: Pair | null): Pair | null {
    const pics = db.prepare('SELECT id, score, seen FROM duel_pics WHERE duel_id = ?').all(id) as any[], met = new Set(s.met), out = new Set(not ?? [])
    const rest = pics.length > 3 ? pics.filter(p => !out.has(p.id)) : pics
    if (rest.length < 2) return null
    const few = Math.min(...rest.map(p => p.seen)), a = any(rest.filter(p => p.seen <= few + 1)), others = rest.filter(p => p !== a).sort((x, y) => Math.abs(x.score - a.score) - Math.abs(y.score - a.score))
    const fresh = others.filter(p => !met.has(keyOf(a.id, p.id))), b = any((fresh.length ? fresh : others).slice(0, 5))
    return Math.random() < 0.5 ? [a.id, b.id] : [b.id, a.id]
  }
  function begin(id: number, s: State): State {
    const all = new Set((db.prepare('SELECT id FROM duel_pics WHERE duel_id = ?').all(id) as any[]).map(p => p.id)), kept = s.next?.every(p => all.has(p)) ? s.next : null
    const pair = kept ?? draw(id, s, s.pair)
    // Too few are left.
    if (!pair) return { ...s, phase: 'done', pair: null, next: null, votes: {}, until: null }
    return { ...s, phase: 'vote', n: s.n + 1, pair, next: draw(id, { ...s, met: [...s.met, keyOf(...pair)] }, pair), votes: {}, until: s.rules.pace ? Date.now() + s.rules.pace * 1000 : null }
  }
  /** Who a round waits for: those playing who are looking. */
  const awaited = (id: number, s: State) => { const here = hub.lookers(`duels:${id}`); return s.playing.filter(u => here.includes(u) || (!here.length && hub.online(u))) }
  /** Ends the round once everyone has voted. */
  function settle(id: number) {
    const row = rowOf(id)
    if (!row) return
    const s = stateOf(row)
    if (s.phase === 'vote' && (!s.playing.length || (Object.keys(s.votes).length && awaited(id, s).every(u => s.votes[u])))) { if (s.playing.length) close(id, s); else { save(id, { ...s, phase: 'done', until: null }); tell(id, stateOf(rowOf(id)!)) } }
  }
  function close(id: number, s: State) {
    const votes = Object.entries(s.votes), [a, b] = s.pair!
    if (!votes.length) {
      const idle = s.idle + 1, next: State = idle >= 3 ? { ...s, phase: 'done', idle: 0, pair: null, next: null, until: null } : begin(id, { ...s, idle, n: s.n - 1 })
      save(id, next); return tell(id, next)
    }
    const get = db.prepare('SELECT id, score, wins, seen FROM duel_pics WHERE duel_id = ? AND id = ?'), pa = get.get(id, a) as any, pb = get.get(id, b) as any, scores: Record<string, [number, number, number]> = {}, taste = { ...s.taste }
    if (pa && pb) {
      const share = votes.filter(([, v]) => v === a).length / votes.length, expected = 1 / (1 + 10 ** ((pb.score - pa.score) / 400)), d = K * (share - expected)
      const put = db.prepare('UPDATE duel_pics SET score = ?, wins = ?, seen = seen + 1 WHERE duel_id = ? AND id = ?')
      tx(db, () => { put.run(pa.score + d, pa.wins + +(share > 0.5), id, a); put.run(pb.score - d, pb.wins + +(share < 0.5), id, b) })
      for (const p of [get.get(id, a), get.get(id, b)] as any[]) scores[p.id] = [Math.round(p.score), p.wins, p.seen]
    }
    for (const [i, [u, v]] of votes.entries()) for (const [w, x] of votes.slice(i + 1)) { const k = +u < +w ? `${u}-${w}` : `${w}-${u}`, [same, all] = taste[k] ?? [0, 0]; taste[k] = [same + +(v === x), all + 1] }
    const next: State = { ...s, phase: 'shown', until: Date.now() + SHOWN, idle: 0, taste, met: [...s.met, keyOf(a, b)].slice(-3000) }
    save(id, next)
    tell(id, next, { scores, taste })
  }
  function step(id: number) {
    due.delete(id)
    const row = rowOf(id)
    if (!row) return
    const s = stateOf(row)
    if (s.phase === 'vote') return close(id, s)
    if (s.phase !== 'shown') return
    const next = s.rules.length && s.n >= s.rules.length ? { ...s, phase: 'done' as const, pair: null, next: null, votes: {}, until: null } : begin(id, s)
    save(id, next); tell(id, next)
  }
  setInterval(() => { const now = Date.now(); for (const [id, at] of [...due]) if (at <= now) try { step(id) } catch (e) { console.error(e) } }, 200).unref()

  const here = (req: { params: any; user: { id: number } }) => { const row = jointFor(db, 'duel', idOf(req.params.id), req.user.id); limit(String(req.user.id)); return { row, s: stateOf(row), me: req.user.id } }
  const going = (s: State) => s.phase === 'vote' || s.phase === 'shown'
  const put = (id: number, s: State) => { save(id, s); tell(id, s) }

  r.post('/duels/:id/pics', (req, res) => {
    const { row, s, me } = here(req), { arts } = parse(z.object({ arts: z.array(sharedArt).min(1).max(60) }), req.body)
    const fine = arts.filter(a => !s.rules.sfw || a.explicit === false)
    const added = tx(db, () => {
      let n = (db.prepare('SELECT count(*) n FROM duel_pics WHERE duel_id = ?').get(row.id) as any).n as number, added = 0
      for (const a of fine) {
        if (n >= MAX_PICS) break
        if (db.prepare('INSERT OR IGNORE INTO duel_pics (duel_id, id, data, by, score) VALUES (?, ?, ?, ?, ?) RETURNING id').get(row.id, a.key, JSON.stringify(a), me, START)) { n++; added++ }
      }
      return added
    })
    if (added) changed(row.id)
    res.json({ added, refused: arts.length - fine.length, full: (db.prepare('SELECT count(*) n FROM duel_pics WHERE duel_id = ?').get(row.id) as any).n >= MAX_PICS })
  })
  r.post('/duels/:id/pics/remove', (req, res) => {
    const { row, s } = here(req), { ids } = parse(z.object({ ids: z.array(z.string().max(60)).max(MAX_PICS) }), req.body)
    if (going(s)) throw new HttpError(409, 'Finish this game first.')
    tx(db, () => { for (const x of ids) db.prepare('DELETE FROM duel_pics WHERE duel_id = ? AND id = ?').run(row.id, x) })
    changed(row.id)
    res.status(204).end()
  })
  r.put('/duels/:id/rules', (req, res) => {
    const { row, s } = here(req), p = parse(z.object({ sfw: z.boolean(), length: z.number().int().min(0).max(200), pace: z.number().int().min(0).max(120) }).partial(), req.body)
    if (going(s)) throw new HttpError(409, 'Finish this game first.')
    if (p.sfw) db.prepare("DELETE FROM duel_pics WHERE duel_id = ? AND json_extract(data, '$.explicit') IS NOT 0").run(row.id)
    save(row.id, { ...s, rules: { ...s.rules, ...p } })
    changed(row.id)
    res.status(204).end()
  })
  r.put('/duels/:id/ready', (req, res) => {
    const { row, s, me } = here(req), { on } = parse(z.object({ on: z.boolean() }), req.body), others = s.ready.filter(u => u !== me)
    // Who comes late can still join in.
    if (going(s)) put(row.id, { ...s, playing: on ? [...new Set([...s.playing, me])] : s.playing.filter(u => u !== me) }); else put(row.id, { ...s, ready: on ? [...others, me] : others })
    settle(row.id)
    res.status(204).end()
  })
  r.post('/duels/:id/start', (req, res) => {
    const { row, s, me } = here(req)
    if (going(s)) throw new HttpError(409, 'A game is already going.')
    if (me !== row.owner_id && row.owner_id && hub.lookers(`duels:${row.id}`).includes(row.owner_id)) throw new HttpError(403, 'The lobby’s owner starts the game.')
    if ((db.prepare('SELECT count(*) n FROM duel_pics WHERE duel_id = ?').get(row.id) as any).n < 4) throw new HttpError(400, 'Put in at least four pictures first.')
    put(row.id, begin(row.id, { ...s, n: 0, idle: 0, ready: [], playing: [...new Set([...s.ready, me])], pair: null, next: null }))
    res.status(204).end()
  })
  r.put('/duels/:id/vote', (req, res) => {
    const { row, s, me } = here(req), { pick, n } = parse(z.object({ pick: z.string().max(60), n: z.number().int() }), req.body)
    // Too late, the next two are already there.
    if (s.phase !== 'vote' || s.n !== n || !s.pair!.includes(pick)) return void res.status(204).end()
    put(row.id, { ...s, playing: [...new Set([...s.playing, me])], votes: { ...s.votes, [me]: pick } })
    settle(row.id)
    res.status(204).end()
  })
  r.post('/duels/:id/stop', (req, res) => {
    const { row, s, me } = here(req)
    if (!s.playing.includes(me) && row.owner_id !== me) throw new HttpError(403, 'Only those who play can end the game.')
    if (going(s)) put(row.id, { ...s, phase: 'done', pair: null, next: null, votes: {}, until: null })
    res.status(204).end()
  })
  r.post('/duels/:id/lobby', (req, res) => {
    const { row, s } = here(req)
    if (s.phase === 'done') put(row.id, { ...s, phase: 'lobby', playing: [], n: 0 })
    res.status(204).end()
  })
  // Everything starts over: scores, what met already, and who has whose taste.
  r.post('/duels/:id/reset', (req, res) => {
    const { row, s, me } = here(req)
    if (row.owner_id !== me) throw new HttpError(403, 'Only the lobby’s owner can start the ranking over.')
    if (going(s)) throw new HttpError(409, 'Finish this game first.')
    db.prepare('UPDATE duel_pics SET score = ?, wins = 0, seen = 0 WHERE duel_id = ?').run(START, row.id)
    save(row.id, { ...s, phase: 'lobby', met: [], taste: {}, n: 0 })
    changed(row.id)
    res.status(204).end()
  })
  return r
}
