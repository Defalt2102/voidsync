/**
 * Guest links: whoever opens one sees a single board for a day, without an account. They can only look.
 * What a guest gets is put together here, block by block. A block that isn't in `SHOWN` is only a closed door: neither its content nor its settings leave the server.
 */
import { createHash, randomBytes } from 'node:crypto'
import { Router, type Response } from 'express'
import { z } from 'zod'
import type { DB } from './db.ts'
import { HttpError, parse, rateLimiter } from './http.ts'
import type { Hub } from './hub.ts'
import { jointPeople } from './joint.ts'
import { findUser, toUser } from './users.ts'
import type { Block, BlockType, GuestBlock, GuestLink, GuestPic, GuestView } from '../shared/types.ts'

const DAY = 86_400_000, HERE = 15_000, FILE = /^\/api\/files\/([0-9a-f]{32})$/
interface Row { token: string; user_id: number; board: string; until: number }
/** The pictures a note's text shows, as web/src/lib/note.ts writes them. */
const picsIn = (text: string) => [...text.matchAll(/!\[[^\]\n]*\]\(pic:([\w-]{8,64})/g)].map(m => m[1])
const GONE = 'This link is over. Ask for a new one.'

export function guests(db: DB, hub: Hub, give: (id: string, res: Response) => void) {
  db.prepare('DELETE FROM guest_links WHERE until < ?').run(Date.now())
  const watching = new Map<string, Map<string, number>>(), recent = new Map<string, { at: number; tag: string; body: string; files: Set<string> }>()
  const deskOf = (board: string) => Number(board.match(/^desk:(\d+)$/)?.[1]) || null
  const here = (token: string) => { const m = watching.get(token), now = Date.now(); let n = 0; for (const [k, at] of m ?? []) if (now - at < HERE) n++; else m!.delete(k); return n }
  const toLink = (l: Row): GuestLink => ({ board: l.board, token: l.token, until: l.until, by: l.user_id, watching: here(l.token) })

  /** A link that still counts: in time, its maker still there and still on that board. */
  function alive(token: string): Row {
    const l = /^[\w-]{22}$/.test(token) ? db.prepare('SELECT * FROM guest_links WHERE token = ?').get(token) as unknown as Row | undefined : undefined, desk = l && deskOf(l.board)
    if (!l || l.until < Date.now() || findUser(db, l.user_id)?.locked || (desk && !jointPeople(db, 'desk', desk).includes(l.user_id))) throw new HttpError(404, GONE)
    return l
  }
  const pics = (block: string, desk: number | null, me: number): (GuestPic & { id: string })[] => {
    const g = (desk ? db.prepare('SELECT id FROM gallerys WHERE desk_id = ? AND block = ?').get(desk, block) : db.prepare('SELECT id FROM gallerys WHERE desk_id IS NULL AND owner_id = ? AND block = ?').get(me, block)) as any
    return !g ? [] : (db.prepare('SELECT id, data FROM gallery_pics WHERE gallery_id = ? ORDER BY pos, id').all(g.id) as any[]).flatMap(r => {
      const p = JSON.parse(r.data)
      // Nobody asked a guest whether they want to see those.
      return p.explicit ? [] : [{ id: r.id, src: p.src, thumb: p.thumb, w: p.w, h: p.h, title: p.title ?? '', ...(p.video && { video: true as const }) }]
    })
  }
  const text = (v: unknown, max = 5000) => String(v ?? '').slice(0, max)
  /** Something of the maker's, or that they're on. */
  const their = (kind: 'list' | 'countdown' | 'tier' | 'drawing', id: unknown, me: number) => (Number.isInteger(id) && jointPeople(db, kind, id as number).includes(me) ? db.prepare(`SELECT * FROM ${kind}s WHERE id = ?`).get(id as number) as any : null)
  const SHOWN: Partial<Record<BlockType, (b: Block, me: number, desk: number | null) => GuestBlock['shows']>> = {
    group: () => ({}),
    note: (b, me, desk) => { const t = text(b.config.text, 40_000), used = picsIn(t); return { text: t, pics: used.length ? pics(b.id, desk, me).filter(p => used.includes(p.id)) : [] } },
    gallery: (b, me, desk) => ({ pics: pics(b.id, desk, me) }),
    frame: (b, me, desk) => ({ pics: pics(b.id, desk, me).slice(0, 1) }),
    // Watching together stays among those in the room. What someone plays for themselves is on their own board.
    room: b => { const url = text(b.config.film ?? b.config.url, 1000); return b.config.solo ? { url: /^https:\/\//.test(url) ? url : '' } : null },
    palette: b => ({ shades: (Array.isArray(b.config.shades) ? b.config.shades : []).map((s: any) => text(s?.hex, 9)).filter((h: string) => /^#[0-9a-f]{6}$/i.test(h)).slice(0, 12) }),
    checklist: (b, me) => { const l = their('list', b.config.list, me); return l && { name: l.name, items: (db.prepare('SELECT text, done FROM list_items WHERE list_id = ? ORDER BY pos, id').all(l.id) as any[]).map(i => ({ text: i.text, done: !!i.done })) } },
    countdown: (b, me) => { const c = their('countdown', b.config.id, me); return c && { name: c.name, at: c.at, yearly: !!c.yearly } },
    tiers: (b, me) => { const t = their('tier', b.config.id, me); return t && { name: t.name, rows: t.rows ? JSON.parse(t.rows) : null, items: (db.prepare('SELECT data, row FROM tier_items WHERE tier_id = ? AND row IS NOT NULL ORDER BY pos, id').all(t.id) as any[]).flatMap(r => { const d = JSON.parse(r.data); return d.explicit || (d.art?.rating && !['g', 's'].includes(d.art.rating)) ? [] : [{ title: d.title, src: d.src, row: r.row }] }) } },
    draw: (b, me) => { const d = their('drawing', b.config.id, me); return d && { name: d.name, strokes: (db.prepare('SELECT data FROM strokes WHERE drawing_id = ? ORDER BY n').all(d.id) as any[]).map(s => JSON.parse(s.data)) } },
  }
  const usual = [['S', 15], ['A', 45], ['B', 85], ['C', 150], ['D', 230], ['F', 300]].map(([name, hue]) => ({ id: String(name).toLowerCase(), name, hue }))

  function view(l: Row) {
    const had = recent.get(l.token)
    if (had && Date.now() - had.at < 2000) return had
    const desk = deskOf(l.board), name = (desk ? db.prepare('SELECT name FROM desks WHERE id = ?').get(desk) : db.prepare('SELECT name FROM boards WHERE user_id = ? AND id = ?').get(l.user_id, l.board)) as any
    const all = ((desk ? db.prepare('SELECT data FROM desk_blocks WHERE desk_id = ? ORDER BY rowid').all(desk) : db.prepare('SELECT data FROM blocks WHERE user_id = ? ORDER BY rowid').all(l.user_id)) as any[]).map(r => JSON.parse(r.data) as Block).filter(b => desk || (b.board ?? 'main') === l.board)
    const blocks = all.map((b): GuestBlock => {
      const { id, type, x, y, w, h, z } = b, show = Object.hasOwn(SHOWN, type) ? SHOWN[type]!(b, l.user_id, desk) : null
      if (type === 'tiers' && show) show.rows ??= usual as any
      return { id, type, x, y, w, h, z, shows: show ?? null, ...(show && { title: b.title && text(b.title, 100), accent: b.accent && text(b.accent, 20) }) }
    })
    const who = toUser(findUser(db, l.user_id)), body = JSON.stringify({ name: name?.name ?? 'Home', by: who.displayName, until: l.until, blocks } satisfies GuestView)
    const files = new Set(blocks.flatMap(b => (b.shows?.pics ?? []).flatMap(p => [p.src, p.thumb].flatMap(u => u?.match(FILE)?.[1] ?? []))))
    const now = { at: Date.now(), tag: `"${createHash('sha256').update(body).digest('base64url').slice(0, 20)}"`, body, files }
    recent.set(l.token, now)
    return now
  }

  /** For everyone, so before the check who someone is. */
  const open = Router(), looks = rateLimiter(400, 60_000, 'That’s a lot at once. Wait a moment.'), loads = rateLimiter(2000, 60_000, 'That’s a lot of pictures at once. Wait a moment.')
  open.get('/guest/:token', (req, res) => {
    looks(String(req.ip))
    const l = alive(req.params.token), v = view(l), at = watching.get(l.token) ?? new Map<string, number>(), page = String(req.query.page ?? '').slice(0, 24)
    if (at.size < 500) at.set(`${req.ip} ${page}`, Date.now())
    watching.set(l.token, at)
    res.set({ ETag: v.tag, 'Cache-Control': 'private, no-cache', 'X-Robots-Tag': 'noindex' })
    if (req.headers['if-none-match'] === v.tag) return void res.status(304).end()
    res.type('json').send(v.body)
  })
  open.get('/guest/:token/files/:id', (req, res) => {
    loads(String(req.ip))
    const l = alive(req.params.token)
    if (!view(l).files.has(req.params.id)) throw new HttpError(404, 'There’s nothing at this address.')
    give(req.params.id, res)
  })

  const r = Router(), board = z.string().max(40)
  /** Everyone on a shared board gets to know that somebody may be looking. */
  const audience = (b: string, me: number) => { const d = deskOf(b); return d ? jointPeople(db, 'desk', d) : [me] }
  function own(b: string, me: number) {
    const d = deskOf(b)
    if (d ? !jointPeople(db, 'desk', d).includes(me) : b !== 'main' && !db.prepare('SELECT 1 FROM boards WHERE user_id = ? AND id = ?').get(me, b)) throw new HttpError(404, 'This board isn’t there anymore.')
    if (d && (db.prepare('SELECT owner_id FROM desks WHERE id = ?').get(d) as any).owner_id !== me) throw new HttpError(403, 'Only the owner of a shared board can let guests in.')
  }
  const mine = (b: string, me: number) => (deskOf(b) ? db.prepare('SELECT * FROM guest_links WHERE board = ? AND until > ?').get(b, Date.now()) : db.prepare('SELECT * FROM guest_links WHERE board = ? AND user_id = ? AND until > ?').get(b, me, Date.now())) as unknown as Row | undefined
  const drop = (l: Row) => { db.prepare('DELETE FROM guest_links WHERE token = ?').run(l.token); watching.delete(l.token); recent.delete(l.token) }
  r.get('/guests', (req, res) => {
    const b = parse(board, req.query.board), d = deskOf(b)
    if (d && !jointPeople(db, 'desk', d).includes(req.user.id)) throw new HttpError(404, 'This board isn’t there anymore.')
    const l = mine(b, req.user.id)
    res.json(l ? toLink(l) : null)
  })
  r.post('/guests', (req, res) => {
    const me = req.user.id, { board: b } = parse(z.object({ board }), req.body)
    own(b, me)
    const had = mine(b, me)
    if (had) drop(had)
    const l: Row = { token: randomBytes(16).toString('base64url'), user_id: me, board: b, until: Date.now() + DAY }
    db.prepare('INSERT INTO guest_links (token, user_id, board, until) VALUES (?, ?, ?, ?)').run(l.token, me, b, l.until)
    hub.send(audience(b, me), { t: 'guests', board: b, link: toLink(l) })
    res.status(201).json(toLink(l))
  })
  r.delete('/guests', (req, res) => {
    const me = req.user.id, b = parse(board, req.query.board)
    own(b, me)
    const l = mine(b, me)
    if (l) drop(l)
    hub.send(audience(b, me), { t: 'guests', board: b, link: null })
    res.status(204).end()
  })
  return { open, router: r }
}
