/**
 * What people suggest for VoidSync. Kept in a file of its own next to the database, one suggestion per line as JSON,
 * so it can be read, copied and handed on without any tools.
 */
import { randomBytes } from 'node:crypto'
import { appendFileSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { Router } from 'express'
import { z } from 'zod'
import type { DB } from './db.ts'
import { HttpError, parse, rateLimiter } from './http.ts'
import type { Hub } from './hub.ts'
import type { issues } from './issues.ts'
import type { Suggestion } from '../shared/types.ts'

const MAX_EACH = 200
export function suggestions(db: DB, hub: Hub, file: string, github: ReturnType<typeof issues>) {
  const r = Router(), limit = rateLimiter(20, 60 * 60_000, 'That’s a lot of suggestions for one hour. Thank you! Come back a little later.')
  const read = (): Suggestion[] => (existsSync(file) ? readFileSync(file, 'utf8').split('\n').flatMap(l => { try { return l.trim() ? [JSON.parse(l) as Suggestion] : [] } catch { return [] } }) : [])
  /** In one go, so a crash in the middle never leaves half a file. */
  function write(all: Suggestion[]) { writeFileSync(`${file}.new`, all.map(s => `${JSON.stringify(s)}\n`).join('')); renameSync(`${file}.new`, file) }
  const tell = (by: number) => hub.send([by, ...(db.prepare('SELECT id FROM users WHERE admin = 1').all() as any[]).map(u => u.id as number)], { t: 'suggestions' })
  const find = (id: string) => { const all = read(), s = all.find(x => x.id === id); if (!s) throw new HttpError(404, 'That suggestion is gone.'); return { all, s } }

  github.use({ read, keep: (id, more) => { const all = read(), s = all.find(x => x.id === id); if (s) { Object.assign(s, more); write(all); tell(s.by) } } })

  r.get('/suggestions', (req, res) => { res.json(read().filter(s => s.by === req.user.id).reverse()) })
  r.post('/suggestions', (req, res) => {
    const p = parse(z.object({ kind: z.enum(['idea', 'change', 'bug']), about: z.string().trim().max(60).default(''), text: z.string().trim().min(3, 'Write a little more.').max(4000, 'Keep it under 4,000 characters.'), version: z.string().max(20).default('') }), req.body), me = req.user
    if (read().filter(s => s.by === me.id).length >= MAX_EACH) throw new HttpError(400, `You’ve sent ${MAX_EACH} suggestions. Take back some old ones first.`)
    limit(String(me.id))
    const s: Suggestion = { id: randomBytes(6).toString('hex'), at: Date.now(), by: me.id, name: me.displayName, ...p, state: 'new', ...(github.on() && { wanted: true as const }) }
    // A file that was edited by hand may not end with a new line.
    const now = existsSync(file) ? readFileSync(file, 'utf8') : ''
    appendFileSync(file, `${now && !now.endsWith('\n') ? '\n' : ''}${JSON.stringify(s)}\n`)
    tell(me.id)
    void github.sync()
    res.status(201).json(s)
  })
  r.delete('/suggestions/:id', (req, res) => {
    const { all, s } = find(req.params.id)
    if (s.by !== req.user.id && !req.user.admin) throw new HttpError(403, 'Only whoever wrote it can take it back.')
    write(all.filter(x => x !== s))
    if (s.issue !== undefined) github.drop(s.issue)
    tell(s.by)
    res.status(204).end()
  })
  // Everything below /admin is only for admins, see admin.ts.
  r.get('/admin/suggestions', (_req, res) => { res.json(read().reverse()) })
  r.put('/admin/suggestions/:id', (req, res) => {
    const { state } = parse(z.object({ state: z.enum(['new', 'planned', 'done', 'declined']) }), req.body), { all, s } = find(req.params.id)
    const planned = state === 'planned' && s.state !== state
    s.state = state
    write(all)
    void github.sync()
    if (planned) hub.planned(s, req.user.id)
    tell(s.by)
    res.status(204).end()
  })
  /** For those from before it was set up. */
  r.post('/admin/suggestions/issues', async (_req, res) => {
    const all = read()
    for (const s of all) if (s.issue === undefined && (s.state === 'new' || s.state === 'planned')) s.wanted = true
    write(all)
    await github.sync()
    res.status(204).end()
  })
  return r
}
