/** Guess the character. The host's browser picks one, only the host gets to see it, everyone else guesses. Codes and members are in joint.ts. */
import { randomBytes } from 'node:crypto'
import { z } from 'zod'
import type { DB } from './db.ts'
import { HttpError, parse, rateLimiter } from './http.ts'
import type { Hub } from './hub.ts'
import { idOf, joint, jointFor, type JointRow } from './joint.ts'
import { names } from '../shared/guess.ts'
import type { Character, Game, Guess, Hints } from '../shared/types.ts'

interface State { round: number; host: number | null; secret: Character | null; open: boolean; winner: number | null; hints: Hints; guesses: Guess[]; wins: Record<string, number>; used: number[] }
const EMPTY: State = { round: 0, host: null, secret: null, open: false, winner: null, hints: {}, guesses: [], wins: {}, used: [] }
const MAX_GUESSES = 500
const line = z.string().trim().max(300)
const character = z.object({
  id: z.number().int().positive(), name: line.min(1), first: line, native: line, others: z.array(line).max(40),
  image: z.string().max(300).regex(/^(https:\/\/s4\.anilist\.co\/|\/api\/demo\/art\/)[^\s"'\\]+$/), url: z.string().max(300).regex(/^https:\/\/anilist\.co\//),
  series: line, kind: line, gender: line, fans: z.number().int().min(0),
})

export function games(db: DB, hub: Hub) {
  const stateOf = (row: JointRow): State => ({ ...EMPTY, ...(row.state && JSON.parse(row.state)) })
  const { router: r, changed } = joint<Game>(db, hub, 'game', {
    personal: true,
    full: (base, row, me) => {
      const { secret, used, ...s } = stateOf(row)
      return { ...base, ...s, on: !!secret, used: s.host === me ? used : [], secret: s.open || s.host === me ? secret : null }
    },
    event: game => ({ t: 'game', game }), gone: id => ({ t: 'game-gone', id }),
    // Nobody is left who knows the answer.
    left: (id, user) => { const row = db.prepare('SELECT * FROM games WHERE id = ?').get(id) as JointRow | undefined, s = row && stateOf(row); if (s && s.host === user) save(id, { ...s, open: true }) },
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
  const won = (s: State, by: number): Partial<State> => ({ open: true, winner: by, wins: { ...s.wins, [by]: (s.wins[by] ?? 0) + 1 } })

  // Whoever does this hosts the round.
  r.put('/games/:id/character', (req, res) => {
    const row = jointFor(db, 'game', idOf(req.params.id), req.user.id), secret = parse(character, req.body), s = stateOf(row), me = req.user.id
    limit(String(me))
    if (s.secret && !s.open && s.host !== me && s.host && hub.online(s.host)) throw new HttpError(409, 'Someone is hosting a round right now. Guess along, or wait until it’s over.')
    change(row, { round: s.round + 1, host: me, secret, open: false, winner: null, hints: {}, guesses: [], used: [...s.used, secret.id].slice(-300) })
    res.status(204).end()
  })
  r.post('/games/:id/guesses', (req, res) => {
    const row = jointFor(db, 'game', idOf(req.params.id), req.user.id), me = req.user.id, s = stateOf(row)
    const { text } = parse(z.object({ text: line.min(1, 'Write a guess first.').max(200, 'Keep it under 200 characters.') }), req.body)
    limit(String(me))
    if (!s.secret || s.open) throw new HttpError(409, 'This round is over. Wait for the next character.')
    if (s.host === me) throw new HttpError(400, 'You’re the host, so you know who it is.')
    if (s.guesses.length >= MAX_GUESSES) throw new HttpError(400, 'That’s a lot of guesses for one round. Ask the host to reveal it.')
    const right = names(text, s.secret), guess: Guess = { id: randomBytes(6).toString('hex'), by: me, text, answer: right ? 'right' : null }
    change(row, { guesses: [...s.guesses, guess], ...(right && won(s, me)) })
    res.status(204).end()
  })
  r.patch('/games/:id/guesses/:guess', (req, res) => {
    const { row, s } = hosted(req.params.id, req.user.id)
    const { answer } = parse(z.object({ answer: z.enum(['yes', 'no', 'partly', 'right']).nullable() }), req.body), g = s.guesses.find(x => x.id === req.params.guess)
    if (!g) throw new HttpError(404, 'That guess is gone.')
    change(row, { guesses: s.guesses.map(x => (x === g ? { ...g, answer } : x)), ...(answer === 'right' && won(s, g.by)) })
    res.status(204).end()
  })
  r.post('/games/:id/hint', (req, res) => {
    const { row, s, secret } = hosted(req.params.id, req.user.id)
    const { hint } = parse(z.object({ hint: z.enum(['series', 'gender', 'letters', 'picture']) }), req.body)
    const hints: Hints = { ...s.hints }
    if (hint === 'series') hints.series = secret.series
    if (hint === 'gender') hints.gender = secret.gender || 'Unknown'
    if (hint === 'letters') hints.letters = secret.name.split(/\s+/).map(w => `${[...w][0]}${'_'.repeat(Math.max(0, [...w].length - 1))}`).join(' ')
    // Blurred at first, clearer each time.
    if (hint === 'picture') hints.picture = { src: secret.image, step: Math.min(3, (hints.picture?.step ?? 0) + 1) }
    change(row, { hints })
    res.status(204).end()
  })
  r.post('/games/:id/reveal', (req, res) => { const { row } = hosted(req.params.id, req.user.id); change(row, { open: true }); res.status(204).end() })
  return r
}
