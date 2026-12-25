/** Stickers people made out of pictures, in packs. Whoever is sent one can keep its whole pack. Only its owner changes it. */
import { Router } from 'express'
import { z } from 'zod'
import type { DB } from './db.ts'
import type { files } from './files.ts'
import { HttpError, parse } from './http.ts'
import type { Hub } from './hub.ts'
import { idOf } from './joint.ts'
import { findUser, toUser } from './users.ts'
import type { Attachment, StickerPack } from '../shared/types.ts'

const MAX_PACKS = 20, MAX_KEPT = 60, MAX_IN = 60
const packName = z.object({ name: z.string().trim().min(1, 'Give the pack a name.').max(30, 'Keep the name under 30 characters.') })
const fileId = z.string().regex(/^[0-9a-f]{32}$/)

export function stickers(db: DB, hub: Hub, uploads: Pick<ReturnType<typeof files>, 'save'>) {
  const r = Router()
  const toPack = (p: any): StickerPack => ({ id: p.id, name: p.name, by: toUser(findUser(db, p.user_id)), stickers: (db.prepare('SELECT id, name, w, h FROM stickers WHERE pack_id = ? AND gone = 0 ORDER BY rowid').all(p.id) as any[]).map(s => ({ id: s.id, name: s.name, w: s.w, h: s.h })) })
  const having = (id: number): number[] => (db.prepare('SELECT user_id FROM sticker_packs WHERE id = ?1 UNION SELECT user_id FROM sticker_keeps WHERE pack_id = ?1').all(id) as any[]).map(x => x.user_id)
  const told = (id: number) => hub.send(having(id), { t: 'sticker-pack', pack: toPack(db.prepare('SELECT * FROM sticker_packs WHERE id = ?').get(id)) })
  function own(id: string, me: number) {
    const p = db.prepare('SELECT * FROM sticker_packs WHERE id = ? AND user_id = ?').get(idOf(id), me) as any
    if (!p) throw new HttpError(404, 'That pack is gone, or it isn’t yours.')
    return p
  }
  const packOf = (file: unknown) => {
    const p = db.prepare('SELECT p.* FROM sticker_packs p JOIN stickers s ON s.pack_id = p.id WHERE s.id = ?').get(parse(fileId, file)) as any
    if (!p) throw new HttpError(404, 'This sticker’s pack is gone.')
    return p
  }

  r.get('/stickers', (req, res) => {
    res.json((db.prepare('SELECT p.*, k.created kept FROM sticker_packs p LEFT JOIN sticker_keeps k ON k.pack_id = p.id AND k.user_id = ?1 WHERE p.user_id = ?1 OR k.user_id = ?1 ORDER BY p.user_id != ?1, coalesce(k.created, p.created)').all(req.user.id) as any[]).map(toPack))
  })
  r.post('/stickers/packs', (req, res) => {
    const me = req.user.id, { name } = parse(packName, req.body)
    if ((db.prepare('SELECT count(*) n FROM sticker_packs WHERE user_id = ?').get(me) as any).n >= MAX_PACKS) throw new HttpError(400, `You have ${MAX_PACKS} packs. Delete one first.`)
    const { id } = db.prepare('INSERT INTO sticker_packs (user_id, name, created) VALUES (?, ?, ?) RETURNING id').get(me, name, Date.now()) as any
    told(id)
    res.status(201).json({ id })
  })
  r.patch('/stickers/packs/:id', (req, res) => {
    const p = own(req.params.id, req.user.id)
    db.prepare('UPDATE sticker_packs SET name = ? WHERE id = ?').run(parse(packName, req.body).name, p.id)
    told(p.id)
    res.status(204).end()
  })
  r.delete('/stickers/packs/:id', (req, res) => {
    const p = own(req.params.id, req.user.id), all = having(p.id)
    db.prepare('DELETE FROM sticker_packs WHERE id = ?').run(p.id)
    hub.send(all, { t: 'sticker-pack-gone', id: p.id })
    res.status(204).end()
  })
  r.post('/stickers/packs/:id/files', async (req, res) => {
    const me = req.user.id, p = own(req.params.id, me), side = z.coerce.number().int().min(1).max(1000)
    const { w, h, name } = parse(z.object({ w: side, h: side, name: z.string().trim().max(60).default('') }), req.query), full = () => (db.prepare('SELECT count(*) n FROM stickers WHERE pack_id = ? AND gone = 0').get(p.id) as any).n >= MAX_IN
    if (full()) throw new HttpError(400, `A pack holds up to ${MAX_IN} stickers.`)
    const id = await uploads.save(req, { conversation: null, role: 'sticker', max: 1024 * 1024, type: /^image\//, w, h, wrong: 'Stickers are made of PNG, JPG, GIF, WebP or AVIF pictures.' })
    // The pack may have been deleted or filled up in the meantime. The file is then cleaned up by itself.
    own(req.params.id, me)
    if (full()) throw new HttpError(400, `A pack holds up to ${MAX_IN} stickers.`)
    db.prepare('INSERT INTO stickers (id, pack_id, name, w, h) VALUES (?, ?, ?, ?, ?)').run(id, p.id, name || 'Sticker', w, h)
    told(p.id)
    res.status(201).json({ id })
  })
  r.delete('/stickers/packs/:id/files/:file', (req, res) => {
    const p = own(req.params.id, req.user.id)
    // It stays in messages it was sent in.
    db.prepare('UPDATE stickers SET gone = 1 WHERE id = ? AND pack_id = ?').run(parse(fileId, req.params.file), p.id)
    told(p.id)
    res.status(204).end()
  })
  /** The pack a sticker is from. Whoever has seen one may look at the rest. */
  r.get('/stickers/of/:file', (req, res) => { res.json(toPack(packOf(req.params.file))) })
  r.put('/stickers/of/:file', (req, res) => {
    const me = req.user.id, p = packOf(req.params.file)
    if (p.user_id !== me) {
      if ((db.prepare('SELECT count(*) n FROM sticker_keeps WHERE user_id = ?').get(me) as any).n >= MAX_KEPT) throw new HttpError(400, `You’ve kept ${MAX_KEPT} packs. Remove one first.`)
      db.prepare('INSERT OR IGNORE INTO sticker_keeps VALUES (?, ?, ?)').run(me, p.id, Date.now())
      hub.send([me], { t: 'sticker-pack', pack: toPack(p) })
    }
    res.status(204).end()
  })
  r.delete('/stickers/packs/:id/keep', (req, res) => {
    const id = idOf(req.params.id)
    if (db.prepare('DELETE FROM sticker_keeps WHERE user_id = ? AND pack_id = ?').run(req.user.id, id).changes) hub.send([req.user.id], { t: 'sticker-pack-gone', id })
    res.status(204).end()
  })

  /** For a message: only from packs this person has. */
  hub.sticker = (id, me): Attachment => {
    const s = db.prepare('SELECT s.* FROM stickers s JOIN sticker_packs p ON p.id = s.pack_id WHERE s.id = ?1 AND s.gone = 0 AND (p.user_id = ?2 OR EXISTS (SELECT 1 FROM sticker_keeps k WHERE k.pack_id = p.id AND k.user_id = ?2))').get(id, me) as any
    if (!s) throw new HttpError(404, 'That sticker is gone.')
    return { kind: 'sticker', src: `/api/files/${s.id}`, w: s.w, h: s.h, title: s.name }
  }
  return r
}
