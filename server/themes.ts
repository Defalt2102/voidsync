/** Themes people made themselves: a whole look under a name. A code hands it to anyone, and friends see those that are open to them. */
import { Router } from 'express'
import { z } from 'zod'
import type { DB } from './db.ts'
import { HttpError, parse, rateLimiter } from './http.ts'
import { friendIds, type Hub } from './hub.ts'
import { idOf, newCode } from './joint.ts'
import { lookOf } from './auth.ts'
import { findUser, toUser } from './users.ts'
import type { OwnTheme } from '../shared/types.ts'

const MOST = 30
export function themes(db: DB, hub: Hub) {
  const r = Router(), limit = rateLimiter(30, 10 * 60_000, 'That’s a lot of codes. Wait a few minutes and try again.')
  const toTheme = (t: any, mine: boolean): OwnTheme => {
    const { theme, accent, look } = JSON.parse(t.data)
    return { id: t.id, name: t.name, open: !!t.open, theme, accent, look, ...(mine ? { code: t.code } : { by: toUser(findUser(db, t.user_id)) }) }
  }
  /** Friends who may see them hear about it, too. */
  const tell = (me: number, friends: boolean) => hub.send([me, ...(friends ? friendIds(db, me) : [])], { t: 'themes' })
  const own = (id: string, me: number) => { const t = db.prepare('SELECT * FROM themes WHERE id = ? AND user_id = ?').get(idOf(id), me) as any; if (!t) throw new HttpError(404, 'That theme is gone.'); return t }

  r.get('/themes', (req, res) => {
    const me = req.user.id, friends = friendIds(db, me)
    res.json({
      mine: (db.prepare('SELECT * FROM themes WHERE user_id = ? ORDER BY id DESC').all(me) as any[]).map(t => toTheme(t, true)),
      friends: (db.prepare('SELECT * FROM themes WHERE open = 1 AND user_id IN (SELECT value FROM json_each(?)) ORDER BY id DESC LIMIT 200').all(JSON.stringify(friends)) as any[]).map(t => toTheme(t, false)),
    })
  })
  r.post('/themes', (req, res) => {
    const me = req.user.id, p = parse(z.object({ name: z.string().trim().min(1, 'Give the theme a name.').max(24, 'Keep the name under 24 characters.'), open: z.boolean(), theme: z.enum(['dark', 'light']), accent: z.number().int().min(0).max(359), look: lookOf }), req.body)
    if ((db.prepare('SELECT count(*) n FROM themes WHERE user_id = ?').get(me) as any).n >= MOST) throw new HttpError(400, `You have ${MOST} themes. Delete one first.`)
    const { pic } = p.look, file = pic?.file && db.prepare("SELECT 1 FROM files WHERE id = ? AND user_id = ? AND role = 'back'").get(pic.file, me)
    // A folder of someone's collection isn't for others, and reading matters are each person's own.
    const kept = pic && p.look.back === 'picture' ? file ? { ...pic, folder: null } : null : null
    const look = { ...p.look, text: 1, calm: false, pic: kept, ...(p.look.back === 'picture' && !kept && { back: 'dots' as const }) }
    const t = db.prepare('INSERT INTO themes (user_id, name, code, data, open, created) VALUES (?, ?, ?, ?, ?, ?) RETURNING *').get(me, p.name, newCode(), JSON.stringify({ theme: p.theme, accent: p.accent, look }), p.open ? 1 : 0, Date.now())
    tell(me, p.open)
    res.status(201).json(toTheme(t, true))
  })
  r.patch('/themes/:id', (req, res) => {
    const t = own(req.params.id, req.user.id), { open } = parse(z.object({ open: z.boolean() }), req.body)
    db.prepare('UPDATE themes SET open = ? WHERE id = ?').run(open ? 1 : 0, t.id)
    tell(req.user.id, true)
    res.status(204).end()
  })
  r.delete('/themes/:id', (req, res) => {
    const t = own(req.params.id, req.user.id)
    db.prepare('DELETE FROM themes WHERE id = ?').run(t.id)
    tell(req.user.id, !!t.open)
    res.status(204).end()
  })
  r.post('/themes/find', (req, res) => {
    const raw = parse(z.object({ code: z.string().max(40) }), req.body).code.toUpperCase().replace(/[^A-Z0-9]/g, '')
    limit(String(req.user.id))
    const t = db.prepare('SELECT * FROM themes WHERE code = ?').get(`${raw.slice(0, 4)}-${raw.slice(4)}`) as any
    if (!t) throw new HttpError(404, 'No theme has this code. Check it, or ask for a new one.')
    res.json(toTheme(t, t.user_id === req.user.id))
  })
  return r
}
