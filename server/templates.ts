/** Board templates: a layout to start from. A code hands a copy to someone else. */
import { Router } from 'express'
import { z } from 'zod'
import { bare } from '../shared/own.ts'
import type { Block, Template } from '../shared/types.ts'
import { block, blocks, MAX_BLOCKS } from './board.ts'
import type { DB } from './db.ts'
import { HttpError, parse, rateLimiter } from './http.ts'
import type { Hub } from './hub.ts'
import { idOf, newCode } from './joint.ts'

const MAX_MINE = 30
/** What only works where it is. */
const STAYS = ['bot', 'diffusion']
export function templates(db: DB, hub: Hub) {
  const r = Router(), limit = rateLimiter(20, 10 * 60_000, 'That’s a lot of codes. Wait a few minutes and try again.')
  const toTemplate = (t: any): Template => ({ id: t.id, name: t.name, code: t.code, blocks: JSON.parse(t.data) })
  r.get('/templates', (req, res) => { res.json((db.prepare('SELECT * FROM templates WHERE user_id = ? ORDER BY id DESC').all(req.user.id) as any[]).map(toTemplate)) })
  r.post('/templates', (req, res) => {
    const me = req.user.id
    const p = parse(z.object({ name: z.string().trim().min(1, 'Give the template a name.').max(30, 'Keep the name under 30 characters.'), blocks: blocks(z.array(block).min(1, 'This board is empty. Add some blocks first.').max(MAX_BLOCKS)), notes: z.boolean() }), req.body)
    if ((db.prepare('SELECT count(*) n FROM templates WHERE user_id = ?').get(me) as any).n >= MAX_MINE) throw new HttpError(400, `You have ${MAX_MINE} templates. Delete one first.`)
    // Nothing personal gets in, whatever the browser sent.
    if (!p.blocks.some(b => !STAYS.includes(b.type))) throw new HttpError(400, 'This board is empty. Add some blocks first.')
    const data = JSON.stringify(p.blocks.filter(b => !STAYS.includes(b.type)).map(b => bare(b as Block, p.notes)))
    const made = db.prepare('INSERT INTO templates (user_id, name, code, data, created) VALUES (?, ?, ?, ?, ?) RETURNING *').get(me, p.name, newCode(), data, Date.now())
    hub.send([me], { t: 'templates' })
    res.status(201).json(toTemplate(made))
  })
  r.delete('/templates/:id', (req, res) => {
    db.prepare('DELETE FROM templates WHERE id = ? AND user_id = ?').run(idOf(req.params.id), req.user.id)
    hub.send([req.user.id], { t: 'templates' })
    res.status(204).end()
  })
  r.post('/templates/find', (req, res) => {
    const raw = parse(z.object({ code: z.string().max(40) }), req.body).code.toUpperCase().replace(/[^A-Z0-9]/g, '')
    limit(String(req.user.id))
    const t = db.prepare('SELECT t.*, u.display_name who FROM templates t JOIN users u ON u.id = t.user_id WHERE t.code = ?').get(`${raw.slice(0, 4)}-${raw.slice(4)}`) as any
    if (!t) throw new HttpError(404, 'No template has this code. Check it, or ask for a new one.')
    res.json({ ...toTemplate(t), by: t.who } satisfies Template)
  })
  return r
}
