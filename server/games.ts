/** Guess the character. The host's browser picks one, only the host gets to see it, everyone else guesses. Codes and members are in joint.ts. */
import { randomBytes } from 'node:crypto'
import { z } from 'zod'
import type { DB } from './db.ts'
import { HttpError, parse, rateLimiter } from './http.ts'
import type { Hub } from './hub.ts'
import { idOf, joint, jointFor, type JointRow } from './joint.ts'
import { names } from '../shared/guess.ts'
import { answerTo, known, tell, TRAITS } from '../shared/looks.ts'
import type { Character, Game, Guess, Hints, Trait } from '../shared/types.ts'

interface State { round: number; host: number | null; secret: Character | null; open: boolean; winner: number | null; next: number | null; hints: Hints; guesses: Guess[]; wins: Record<string, number>; used: number[]; turns: boolean; turn: number | null; side: 0 | 1 | null; turnAt: number; teams: [number[], number[]] | null; points: [number, number] }
const EMPTY: State = { round: 0, host: null, secret: null, open: false, winner: null, next: null, hints: {}, guesses: [], wins: {}, used: [], turns: false, turn: null, side: null, turnAt: 0, teams: null, points: [0, 0] }
/** How long someone's turn is theirs alone. After that, anyone may skip them. */
export const TURN = 45_000
const MAX_GUESSES = 500, MAX_HINTS = 20
const line = z.string().trim().max(300)
const trait = z.enum(TRAITS.map(([k]) => k) as [Trait, ...Trait[]])
const looks = z.array(z.string().max(40).regex(/^[a-z -]+$/)).max(8).optional()
const traits = z.object({ hair: looks, eyes: looks, length: looks, style: looks, features: looks, clothes: looks, unsure: z.array(z.string().max(40)).max(80) }).nullable()
const character = z.object({
  id: z.number().int().positive(), name: line.min(1), first: line, native: line, others: z.array(line).max(40),
  image: z.string().max(300).regex(/^(https:\/\/s4\.anilist\.co\/|\/api\/demo\/art\/)[^\s"'\\]+$/), url: z.string().max(300).regex(/^https:\/\/anilist\.co\//),
  series: line, alt: line.optional(), traits: traits.optional(), kind: line, gender: line, fans: z.number().int().min(0),
})

const joinTeam = (t: [number[], number[]], user: number, to: 0 | 1): [number[], number[]] => [0, 1].map(i => [...t[i].filter(u => u !== user), ...(i === to ? [user] : [])]) as [number[], number[]]

export function games(db: DB, hub: Hub) {
  const stateOf = (row: JointRow): State => ({ ...EMPTY, ...(row.state && JSON.parse(row.state)) })
  const { router: r, changed, people } = joint<Game>(db, hub, 'game', {
    personal: true,
    full: (base, row, me) => {
      const { secret, used, ...s } = stateOf(row)
      return { ...base, ...s, on: !!secret, asks: secret && !s.open ? known(secret.traits).filter(k => !s.hints.traits?.[k]) : [], used: s.host === me ? used : [], secret: s.open || s.host === me ? secret : null }
    },
    event: game => ({ t: 'game', game }), gone: id => ({ t: 'game-gone', id }),
    // Nobody is left who knows the answer.
    left: (id, user) => {
      const row = db.prepare('SELECT * FROM games WHERE id = ?').get(id) as JointRow | undefined, s = row && stateOf(row)
      if (!s) return
      const now: State = { ...s, open: s.open || s.host === user, next: s.next === user ? null : s.next, teams: s.teams && [s.teams[0].filter(u => u !== user), s.teams[1].filter(u => u !== user)] }
      save(id, s.turn === user ? { ...now, ...pass(id, now) } : now)
    },
    // Newcomers go where fewer are.
    joined: (id, user) => { const row = db.prepare('SELECT * FROM games WHERE id = ?').get(id) as unknown as JointRow, s = stateOf(row); if (s.teams) save(id, { ...s, teams: joinTeam(s.teams, user, s.teams[0].length > s.teams[1].length ? 1 : 0) }) },
  })
  const limit = rateLimiter(120, 60_000, 'That’s a lot of guesses. Take a breath and try again.')
  const save = (id: number, s: State) => { db.prepare('UPDATE games SET state = ? WHERE id = ?').run(JSON.stringify(s), id) }
  function change(row: JointRow, s: Partial<State>) { save(row.id, { ...stateOf(row), ...s }); changed(row.id) }
  /** The game, if this person hosts a round that's still going. */
  function hosted(id: string, me: number) {
    const row = jointFor(db, 'game', idOf(id), me), s = stateOf(row)
    if (s.host !== me || !s.secret || s.open) throw new HttpError(403, 'Only the host can do that, and only while a round is on.')
    return { row, s, secret: s.secret }
  }
  const sideOf = (s: State, user: number) => (s.teams?.[0].includes(user) ? 0 : s.teams?.[1].includes(user) ? 1 : null)
  const won = (s: State, by: number): Partial<State> => { const side = sideOf(s, by); return { open: true, winner: by, turn: null, side: null, wins: { ...s.wins, [by]: (s.wins[by] ?? 0) + 1 }, ...(side !== null && { points: s.points.map((n, i) => n + +(i === side)) as [number, number] }) } }
  /** Whose turn is next: the next one who's here, or the other team. */
  function pass(id: number, s: State): Pick<State, 'turn' | 'side' | 'turnAt'> {
    const all = people(id).filter(u => u !== s.host), looking = hub.lookers(`games:${id}`), here = all.filter(u => looking.includes(u)), able = here.length ? here : all, turnAt = Date.now()
    if (!s.turns || !s.secret || s.open || !able.length) return { turn: null, side: null, turnAt }
    if (s.teams) { const other = s.side === 0 ? 1 : 0; return { turn: null, turnAt, side: s.teams[other].some(u => able.includes(u)) || s.side === null ? other : s.side } }
    // In the order they joined, from whoever had the last turn.
    const at = all.indexOf(s.turn ?? -1), order = [...all.slice(at + 1), ...all.slice(0, at + 1)]
    return { side: null, turnAt, turn: order.find(u => able.includes(u)) ?? null }
  }
  const mayGuess = (s: State, user: number) => !s.turns || (s.teams ? s.side === null || sideOf(s, user) === s.side : s.turn === null || s.turn === user)

  // Whoever does this hosts the round.
  r.put('/games/:id/character', (req, res) => {
    const row = jointFor(db, 'game', idOf(req.params.id), req.user.id), secret = parse(character, req.body), s = stateOf(row), me = req.user.id
    limit(String(me))
    if (s.secret && !s.open && s.host !== me && s.host && hub.online(s.host)) throw new HttpError(409, 'Someone is hosting a round right now. Guess along, or wait until it’s over.')
    if (s.next && s.next !== me && hub.online(s.next)) throw new HttpError(409, 'It’s someone else’s turn to host. They were handed the next round.')
    const fresh: State = { ...s, round: s.round + 1, host: me, secret, open: false, winner: null, next: null, hints: {}, guesses: [], used: [...s.used, secret.id].slice(-300), side: s.teams ? (s.round % 2 ? 0 : 1) : null }
    change(row, { ...fresh, ...pass(row.id, fresh) })
    res.status(204).end()
  })
  r.post('/games/:id/guesses', (req, res) => {
    const row = jointFor(db, 'game', idOf(req.params.id), req.user.id), me = req.user.id, s = stateOf(row)
    const { text } = parse(z.object({ text: line.min(1, 'Write a guess first.').max(200, 'Keep it under 200 characters.') }), req.body)
    limit(String(me))
    if (!s.secret || s.open) throw new HttpError(409, 'This round is over. Wait for the next character.')
    if (s.host === me) throw new HttpError(400, 'You’re the host, so you know who it is.')
    if (s.teams && sideOf(s, me) === null) throw new HttpError(409, 'Pick a team first.')
    if (!mayGuess(s, me)) throw new HttpError(409, s.teams ? 'It’s the other team’s turn.' : 'It’s someone else’s turn.')
    if (s.guesses.length >= MAX_GUESSES) throw new HttpError(400, 'That’s a lot of guesses for one round. Ask the host to reveal it.')
    const right = names(text, s.secret), own = right ? null : answerTo(text, s.secret.traits, s.secret.gender), guess: Guess = { id: randomBytes(6).toString('hex'), by: me, text, ...(right ? { answer: 'right' } : own ? { answer: own, auto: true } : { answer: null }) }
    change(row, { guesses: [...s.guesses, guess], ...(right ? won(s, me) : s.turns && pass(row.id, s)) })
    res.status(204).end()
  })
  // The host's browser found out what they look like. What was asked in the meantime gets its answer.
  r.put('/games/:id/traits', (req, res) => {
    const { row, s, secret } = hosted(req.params.id, req.user.id), p = parse(z.object({ of: z.number(), traits }), req.body)
    if (p.of === secret.id) change(row, { secret: { ...secret, traits: p.traits }, guesses: s.guesses.map(g => { const answer = g.answer || g.reply || g.hint || g.ask ? null : answerTo(g.text, p.traits, secret.gender); return answer ? { ...g, answer, auto: true } : g }) })
    res.status(204).end()
  })
  const told = (s: State, k: Trait): Hints => {
    const what = s.secret?.traits ? tell(s.secret.traits, k) : ''
    if (!what) throw new HttpError(400, 'VoidSync doesn’t know that about this character.')
    return { ...s.hints, traits: { ...s.hints.traits, [k]: what } }
  }
  // Someone would like a hint. Whether they get it is up to the host.
  r.post('/games/:id/asks', (req, res) => {
    const row = jointFor(db, 'game', idOf(req.params.id), req.user.id), me = req.user.id, s = stateOf(row)
    const p = parse(z.union([z.object({ ask: z.enum(['any', 'series', 'gender', 'letters', 'picture']) }), z.object({ ask: z.literal('looks'), trait })]), req.body), about = p.ask === 'looks' ? p.trait : undefined
    limit(String(me))
    if (!s.secret || s.open) throw new HttpError(409, 'This round is over. Wait for the next character.')
    if (s.host === me) throw new HttpError(400, 'You’re the host, so you know who it is.')
    if (s.guesses.length >= MAX_GUESSES) throw new HttpError(400, 'That’s a lot of guesses for one round. Ask the host to reveal it.')
    const open = s.guesses.filter(g => g.ask && !g.done)
    if (open.some(g => g.by === me)) throw new HttpError(409, 'You already asked for a hint. Wait for the host to answer.')
    if (open.some(g => g.ask === p.ask && g.trait === about)) throw new HttpError(409, 'Someone already asked for that. Wait for the host to answer.')
    change(row, { guesses: [...s.guesses, { id: randomBytes(6).toString('hex'), by: me, text: '', answer: null, ask: p.ask, ...(about && { trait: about }) }] })
    res.status(204).end()
  })
  r.post('/games/:id/asks/:ask/decline', (req, res) => {
    const { row, s } = hosted(req.params.id, req.user.id), g = s.guesses.find(x => x.id === req.params.ask && x.ask && !x.done)
    if (!g) throw new HttpError(404, 'That request is gone.')
    change(row, { guesses: s.guesses.map(x => (x === g ? { ...g, done: 'declined' } : x)) })
    res.status(204).end()
  })
  r.patch('/games/:id/guesses/:guess', (req, res) => {
    const { row, s } = hosted(req.params.id, req.user.id)
    const { answer } = parse(z.object({ answer: z.enum(['yes', 'no', 'partly', 'right']).nullable() }), req.body), g = s.guesses.find(x => x.id === req.params.guess && !x.hint && !x.ask)
    if (!g) throw new HttpError(404, 'That guess is gone.')
    change(row, { guesses: s.guesses.map(x => (x === g ? { ...g, answer, auto: undefined } : x)), ...(answer === 'right' && won(s, g.by)) })
    res.status(204).end()
  })
  r.post('/games/:id/hint', (req, res) => {
    const { row, s, secret } = hosted(req.params.id, req.user.id)
    const p = parse(z.union([
      z.object({ hint: z.enum(['series', 'gender', 'letters', 'picture']) }), z.object({ hint: z.literal('looks'), trait }),
      z.object({ hint: z.literal('own'), text: z.string().trim().min(1, 'Write the hint first.').max(200, 'Keep it under 200 characters.') }),
    ]), req.body), { hint } = p
    const hints: Hints = p.hint === 'looks' ? told(s, p.trait) : { ...s.hints }
    if (p.hint === 'own') {
      if ((hints.own?.length ?? 0) >= MAX_HINTS) throw new HttpError(400, `That’s ${MAX_HINTS} hints already. Time to reveal it?`)
      hints.own = [...(hints.own ?? []), p.text]
    }
    if (hint === 'series') hints.series = secret.series
    if (hint === 'gender') hints.gender = secret.gender || 'Unknown'
    if (hint === 'letters') hints.letters = secret.name.split(/\s+/).map(w => `${[...w][0]}${'_'.repeat(Math.max(0, [...w].length - 1))}`).join(' ')
    // Blurred at first, clearer each time.
    if (hint === 'picture') hints.picture = { src: secret.image, step: Math.min(3, (hints.picture?.step ?? 0) + 1) }
    // Everyone gets to hear about it, among the guesses.
    const [text, reply] = p.hint === 'looks' ? [TRAITS.find(t => t[0] === p.trait)![1], hints.traits![p.trait]] : p.hint === 'own' ? ['', p.text]
      : { series: ['Series', hints.series], gender: ['Gender', hints.gender], letters: ['First letters', hints.letters], picture: [hints.picture?.step === 1 ? 'A blurred picture' : 'A clearer picture', undefined] }[p.hint]
    // Whoever asked for this got it.
    const got = (g: Guess) => g.ask && !g.done && (g.ask === 'any' || (g.ask === p.hint && g.trait === (p.hint === 'looks' ? p.trait : undefined)))
    change(row, { hints, guesses: [...s.guesses.map(g => (got(g) ? { ...g, done: 'given' as const } : g)), { id: randomBytes(6).toString('hex'), by: req.user.id, text: text!, answer: null, hint: true, ...(reply && { reply }) }] })
    res.status(204).end()
  })
  r.post('/games/:id/reveal', (req, res) => { const { row } = hosted(req.params.id, req.user.id); change(row, { open: true, turn: null, side: null }); res.status(204).end() })
  // The host, or whoever was handed the next round, passes it on.
  r.put('/games/:id/next', (req, res) => {
    const row = jointFor(db, 'game', idOf(req.params.id), req.user.id), me = req.user.id, s = stateOf(row), { to } = parse(z.object({ to: z.number().int().positive().nullable() }), req.body)
    if (s.secret && !s.open) throw new HttpError(409, 'Finish this round first.')
    if (s.host !== me && s.next !== me) throw new HttpError(403, 'Only the last host can hand over the next round.')
    if (to && !people(row.id).includes(to)) throw new HttpError(404, 'They’re not part of this game anymore.')
    change(row, { next: to === me ? null : to })
    res.status(204).end()
  })
  // How it's played: one after the other or everyone at once, each for themselves or in two teams. Only between rounds.
  r.put('/games/:id/rules', (req, res) => {
    const row = jointFor(db, 'game', idOf(req.params.id), req.user.id), s = stateOf(row), p = parse(z.object({ turns: z.boolean(), teams: z.boolean(), shuffle: z.boolean() }).partial(), req.body)
    limit(String(req.user.id))
    if (s.secret && !s.open) throw new HttpError(409, 'Finish this round first.')
    const deal = (): State['teams'] => { const all = people(row.id).map(u => [Math.random(), u]).sort((a, b) => a[0] - b[0]).map(x => x[1]); return [all.filter((_, i) => i % 2 === 0), all.filter((_, i) => i % 2 === 1)] }
    const teams = p.teams === false ? null : p.shuffle || (p.teams && !s.teams) ? deal() : s.teams
    change(row, { turns: p.turns ?? s.turns, teams, ...(!!teams !== !!s.teams && { points: [0, 0] as [number, number] }) })
    res.status(204).end()
  })
  r.put('/games/:id/team', (req, res) => {
    const row = jointFor(db, 'game', idOf(req.params.id), req.user.id), s = stateOf(row), { to } = parse(z.object({ to: z.union([z.literal(0), z.literal(1)]) }), req.body), me = req.user.id
    if (!s.teams) throw new HttpError(409, 'Everyone plays for themselves right now.')
    if (s.secret && !s.open && s.host !== me && sideOf(s, me) !== null) throw new HttpError(409, 'Switch teams after this round.')
    change(row, { teams: joinTeam(s.teams, me, to) })
    res.status(204).end()
  })
  // Whoever has the turn can pass. Someone who's gone or takes too long can be skipped by anyone.
  r.post('/games/:id/skip', (req, res) => {
    const row = jointFor(db, 'game', idOf(req.params.id), req.user.id), s = stateOf(row), me = req.user.id
    if (!s.turns || !s.secret || s.open) return void res.status(204).end()
    if (s.host !== me && !mayGuess(s, me) && Date.now() - s.turnAt < TURN && !(s.turn && !hub.lookers(`games:${row.id}`).includes(s.turn))) throw new HttpError(409, 'Give them a moment. You can skip them after 45 seconds.')
    change(row, pass(row.id, s))
    res.status(204).end()
  })
  r.delete('/games/:id', (req, res) => {
    const row = jointFor(db, 'game', idOf(req.params.id), req.user.id), all = people(row.id)
    if (row.owner_id !== req.user.id) throw new HttpError(403, 'Only the game’s owner can close it for everyone.')
    db.prepare('DELETE FROM games WHERE id = ?').run(row.id)
    hub.send(all, { t: 'game-gone', id: row.id })
    res.status(204).end()
  })
  return r
}
