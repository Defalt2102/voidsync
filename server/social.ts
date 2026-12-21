import { Router } from 'express'
import { z } from 'zod'
import { tx, type DB } from './db.ts'
import { HttpError, parse, rateLimiter } from './http.ts'
import { friendIds, memberIds, type Hub } from './hub.ts'
import { art } from './board.ts'
import { gif } from './gifs.ts'
import { findUser, toUser } from './users.ts'
import type { Attachment, Conversation, Friend, Message, Social, Suggested } from '../shared/types.ts'

const MAX_GROUP = 50
/** Artwork is shared as the whole post, from the sites the blocks show and from nowhere else. */
const picture = z.string().max(500).regex(/^(https:\/\/(cdn\.donmai\.us|i\.pximg\.net)\/|\/api\/demo\/art\/)[^\s"'\\]*$/, 'That artwork can’t be shared.')
const size = z.number().int().min(1).max(50_000)
const shared = art.extend({
  thumb: picture, full: picture, w: size, h: size,
  url: z.string().max(500).regex(/^https:\/\/(danbooru\.donmai\.us|www\.pixiv\.net)\//, 'That artwork can’t be shared.'),
})
const outgoing = z.object({
  body: z.string().trim().max(2000, 'Messages can be up to 2,000 characters.').default(''),
  attachment: z.union([z.object({ file: z.string().max(40) }), z.object({ gif }), z.object({ art: shared })]).optional(),
}).refine(m => m.body || m.attachment, 'Write something first.')
const toMessage = (r: any): Message => ({ id: r.id, conversationId: r.conversation_id, userId: r.user_id, body: r.body, attachment: r.attachment ? JSON.parse(r.attachment) : null, createdAt: r.created })

export function social(db: DB, hub: Hub, claim: (file: string, userId: number, conversationId: number) => Attachment) {
  const r = Router()
  const limitMessages = rateLimiter(15, 10_000, 'You’re sending messages very fast. Take a breath and try again.')
  const limitRequests = rateLimiter(30, 3600_000, 'That’s a lot of friend requests. Try again in an hour.')
  const areFriends = (a: number, b: number) => friendIds(db, a).includes(b)

  function membership(conversationId: number, userId: number) {
    const c = db.prepare(`
      SELECT c.* FROM conversations c JOIN members m ON m.conversation_id = c.id
      WHERE c.id = ? AND m.user_id = ?`).get(conversationId, userId) as any
    if (!c) throw new HttpError(404, 'That chat doesn’t exist, or you’re not in it.')
    return c
  }
  function requireFriends(me: number, ids: number[]) {
    const mine = new Set(friendIds(db, me))
    if (!ids.every(id => mine.has(id))) throw new HttpError(403, 'You can only add people from your friends list.')
  }
  const idOf = (v: string) => parse(z.coerce.number().int().positive(), v)

  r.get('/social', (req, res) => {
    const me = req.user.id
    const people = (sql: string) => (db.prepare(sql).all(me) as any[]).map(toUser)
    const friends: Friend[] = friendIds(db, me).map(id => ({
      ...toUser(findUser(db, id)), online: hub.online(id),
    }))
    const conversations = (db.prepare(`
      SELECT c.*, m.last_read FROM conversations c JOIN members m ON m.conversation_id = c.id WHERE m.user_id = ?`).all(me) as any[])
      .map((c): Conversation => {
        const last = db.prepare('SELECT * FROM messages WHERE conversation_id = ? ORDER BY id DESC LIMIT 1').get(c.id)
        return {
          id: c.id, type: c.type, name: c.name, ownerId: c.owner_id,
          members: (db.prepare('SELECT u.* FROM members m JOIN users u ON u.id = m.user_id WHERE m.conversation_id = ?').all(c.id) as any[]).map(toUser),
          last: last ? toMessage(last) : null,
          unread: (db.prepare('SELECT count(*) n FROM messages WHERE conversation_id = ? AND id > ? AND user_id != ?').get(c.id, c.last_read, me) as any).n,
        }
      })
    // Only people who linked Discord see each other here.
    const suggested = req.user.discord === null ? [] : (db.prepare(`
      WITH pals AS (SELECT requester a, addressee b FROM friendships WHERE accepted = 1 UNION SELECT addressee, requester FROM friendships WHERE accepted = 1)
      SELECT u.*, (SELECT count(*) FROM pals p JOIN pals q ON q.a = p.b AND q.b = u.id WHERE p.a = ?1) mutual FROM users u
      WHERE u.discord_id IS NOT NULL AND u.id != ?1
        AND NOT EXISTS (SELECT 1 FROM friendships f WHERE (f.requester = ?1 AND f.addressee = u.id) OR (f.requester = u.id AND f.addressee = ?1))
      ORDER BY mutual DESC, u.created DESC LIMIT 30`).all(me) as any[]).map((u): Suggested => ({ ...toUser(u), mutual: u.mutual }))
    res.json({
      friends, conversations, suggested,
      incoming: people('SELECT u.* FROM friendships f JOIN users u ON u.id = f.requester WHERE f.addressee = ? AND f.accepted = 0'),
      outgoing: people('SELECT u.* FROM friendships f JOIN users u ON u.id = f.addressee WHERE f.requester = ? AND f.accepted = 0'),
    } satisfies Social)
  })

  r.post('/friends', (req, res) => {
    const { username } = parse(z.object({ username: z.string().trim().min(1, 'Enter a username.').max(40) }), req.body)
    limitRequests(String(req.user.id))
    const other = db.prepare('SELECT * FROM users WHERE username = ?').get(username.replace(/^@/, '')) as any
    if (!other) throw new HttpError(404, `Nobody here is called “${username}”. Check the spelling.`)
    const me = req.user.id
    if (other.id === me) throw new HttpError(400, 'That’s you. Enter someone else’s username.')
    if (areFriends(me, other.id)) throw new HttpError(409, `You’re already friends with ${other.display_name}.`)
    // If they already asked, adding them back accepts the request.
    const accepted = db.prepare('UPDATE friendships SET accepted = 1 WHERE requester = ? AND addressee = ?').run(other.id, me).changes > 0
    if (!accepted) db.prepare('INSERT OR IGNORE INTO friendships VALUES (?, ?, 0)').run(me, other.id)
    hub.send([me, other.id], { t: 'social' })
    res.json({ accepted })
  })
  r.post('/friends/:id/accept', (req, res) => {
    const other = idOf(req.params.id)
    const done = db.prepare('UPDATE friendships SET accepted = 1 WHERE requester = ? AND addressee = ?').run(other, req.user.id).changes
    if (!done) throw new HttpError(404, 'That request was withdrawn.')
    hub.send([req.user.id, other], { t: 'social' })
    res.status(204).end()
  })
  // Declines, cancels or unfriends, depending on the current state.
  r.delete('/friends/:id', (req, res) => {
    const other = idOf(req.params.id), me = req.user.id
    db.prepare('DELETE FROM friendships WHERE (requester = ? AND addressee = ?) OR (requester = ? AND addressee = ?)').run(me, other, other, me)
    hub.send([me, other], { t: 'social' })
    res.status(204).end()
  })

  const ids = z.array(z.number().int().positive()).min(1, 'Pick at least one friend.').max(MAX_GROUP - 1)
  const groupName = z.string().trim().min(1, 'Give the group a name.').max(50, 'Keep the name under 50 characters.')

  r.post('/conversations', (req, res) => {
    const me = req.user.id
    const body = parse(z.union([
      z.object({ type: z.literal('dm'), userId: z.number().int().positive() }),
      z.object({ type: z.literal('group'), name: groupName, members: ids }),
    ]), req.body)
    const everyone = [...new Set([me, ...(body.type === 'dm' ? [body.userId] : body.members)])]
    requireFriends(me, everyone.filter(id => id !== me))
    if (everyone.length < 2) throw new HttpError(400, 'Pick at least one friend.')
    const dmKey = body.type === 'dm' ? everyone.toSorted((a, b) => a - b).join('-') : null
    const id = tx(db, () => {
      const existing = dmKey && (db.prepare('SELECT id FROM conversations WHERE dm_key = ?').get(dmKey) as any)
      if (existing) return existing.id as number
      const c = db.prepare('INSERT INTO conversations (type, name, owner_id, dm_key, created) VALUES (?, ?, ?, ?, ?) RETURNING id')
        .get(body.type, body.type === 'group' ? body.name : null, body.type === 'group' ? me : null, dmKey, Date.now()) as any
      const add = db.prepare('INSERT INTO members (conversation_id, user_id) VALUES (?, ?)')
      for (const u of everyone) add.run(c.id, u)
      return c.id as number
    })
    hub.send(everyone, { t: 'social' })
    res.status(201).json({ id })
  })

  r.patch('/conversations/:id', (req, res) => {
    const c = membership(idOf(req.params.id), req.user.id)
    if (c.type !== 'group' || c.owner_id !== req.user.id) throw new HttpError(403, 'Only the group’s owner can rename it.')
    db.prepare('UPDATE conversations SET name = ? WHERE id = ?').run(parse(z.object({ name: groupName }), req.body).name, c.id)
    hub.send(memberIds(db, c.id), { t: 'social' })
    res.status(204).end()
  })
  r.post('/conversations/:id/members', (req, res) => {
    const c = membership(idOf(req.params.id), req.user.id)
    if (c.type !== 'group') throw new HttpError(400, 'Start a group to talk with more people.')
    const { members } = parse(z.object({ members: ids }), req.body)
    requireFriends(req.user.id, members)
    const current = memberIds(db, c.id)
    if (new Set([...current, ...members]).size > MAX_GROUP) throw new HttpError(400, `Groups hold up to ${MAX_GROUP} people.`)
    // Newcomers start with a clean slate instead of a wall of unread messages.
    const add = db.prepare(`INSERT OR IGNORE INTO members VALUES (?, ?, (SELECT coalesce(max(id), 0) FROM messages WHERE conversation_id = ?))`)
    tx(db, () => { for (const u of members) add.run(c.id, u, c.id) })
    hub.send([...current, ...members], { t: 'social' })
    res.status(204).end()
  })
  r.post('/conversations/:id/leave', (req, res) => {
    const c = membership(idOf(req.params.id), req.user.id)
    if (c.type !== 'group') throw new HttpError(400, 'Private chats can’t be left. Remove the friend instead.')
    tx(db, () => {
      db.prepare('DELETE FROM members WHERE conversation_id = ? AND user_id = ?').run(c.id, req.user.id)
      const heir = memberIds(db, c.id)[0]
      if (heir === undefined) db.prepare('DELETE FROM conversations WHERE id = ?').run(c.id)
      else if (c.owner_id === req.user.id) db.prepare('UPDATE conversations SET owner_id = ? WHERE id = ?').run(heir, c.id)
    })
    hub.send([req.user.id, ...memberIds(db, c.id)], { t: 'social' })
    res.status(204).end()
  })

  r.get('/conversations/:id/messages', (req, res) => {
    const c = membership(idOf(req.params.id), req.user.id)
    const before = parse(z.coerce.number().int().positive().default(Number.MAX_SAFE_INTEGER), req.query.before)
    const rows = db.prepare('SELECT * FROM messages WHERE conversation_id = ? AND id < ? ORDER BY id DESC LIMIT 40').all(c.id, before) as any[]
    res.json(rows.map(toMessage).reverse())
  })
  r.post('/conversations/:id/messages', (req, res) => {
    const me = req.user.id
    const c = membership(idOf(req.params.id), me)
    const { body, attachment: a } = parse(outgoing, req.body)
    limitMessages(String(me))
    const members = memberIds(db, c.id)
    if (c.type === 'dm' && !members.every(id => id === me || areFriends(me, id))) {
      throw new HttpError(403, 'You’re no longer friends, so this chat is read-only.')
    }
    const attachment: Attachment | null = !a ? null : 'file' in a ? claim(a.file, me, c.id) : 'gif' in a ? { kind: 'gif', ...a.gif } : { kind: 'art', src: a.art.thumb, link: a.art.url, w: a.art.w, h: a.art.h, title: `${a.art.title} by ${a.art.artist}`.slice(0, 300), art: a.art }
    const message = toMessage(db.prepare('INSERT INTO messages (conversation_id, user_id, body, attachment, created) VALUES (?, ?, ?, ?, ?) RETURNING *')
      .get(c.id, me, body, attachment && JSON.stringify(attachment), Date.now()))
    db.prepare('UPDATE members SET last_read = ? WHERE conversation_id = ? AND user_id = ?').run(message.id, c.id, me)
    const { theme: _t, discord: _d, seen: _s, ...from } = req.user
    hub.send(members, { t: 'message', message, from })
    res.status(201).json(message)
  })
  r.post('/conversations/:id/read', (req, res) => {
    const c = membership(idOf(req.params.id), req.user.id)
    db.prepare(`UPDATE members SET last_read = (SELECT coalesce(max(id), 0) FROM messages WHERE conversation_id = ?)
      WHERE conversation_id = ? AND user_id = ?`).run(c.id, c.id, req.user.id)
    hub.send([req.user.id], { t: 'read', conversationId: c.id })
    res.status(204).end()
  })
  return r
}
