import { Router } from 'express'
import { z } from 'zod'
import { fold, tx, type DB } from './db.ts'
import { HttpError, parse, rateLimiter } from './http.ts'
import { friendIds, memberIds, type Hub } from './hub.ts'
import { sharedArt } from './board.ts'
import { gif } from './gifs.ts'
import { jointFor, type JointKind } from './joint.ts'
import { findUser, toUser, watcherIds } from './users.ts'
import { inWords, isEmote } from '../shared/emotes.ts'
import { meansEveryone, mentioned } from '../shared/mentions.ts'
import type { Attachment, Conversation, Friend, Message, Muted, Quote, Reaction, Social, Suggested } from '../shared/types.ts'

const MAX_GROUP = 50
const TOO_LONG = 'Messages can be up to 2,000 characters.'
const words = z.string().trim().max(9000, TOO_LONG).refine(b => inWords(b).length <= 2000, TOO_LONG)
const poll = z.object({
  title: z.string().trim().min(1, 'Ask something first.').max(200, 'Keep the question under 200 characters.'),
  options: z.array(z.string().trim().min(1, 'An answer is empty.').max(100, 'Keep answers under 100 characters.')).min(2, 'A poll needs at least two answers.').max(10, 'A poll can have up to 10 answers.')
    .refine(o => new Set(o.map(fold)).size === o.length, 'Two answers are the same.'),
  multi: z.boolean(),
})
const MUTED: Muted[] = ['no', 'pings', 'all']
const MAX_PINS = 50
const outgoing = z.object({
  body: words.default(''),
  attachment: z.union([z.object({ file: z.string().max(40), explicit: z.boolean().optional() }), z.object({ gif }), z.object({ art: sharedArt }), z.object({ list: z.number().int().positive() }), z.object({ room: z.number().int().positive() }), z.object({ album: z.number().int().positive() }), z.object({ drawing: z.number().int().positive() }), z.object({ countdown: z.number().int().positive() }), z.object({ game: z.number().int().positive() }), z.object({ tier: z.number().int().positive() }), z.object({ duel: z.number().int().positive() }), z.object({ desk: z.number().int().positive() }), z.object({ poll })]).optional(),
  replyTo: z.number().int().positive().optional(),
}).refine(m => m.body || m.attachment, 'Write something first.')
const oneEmoji = new RegExp('^\\p{RGI_Emoji}$', 'v')
const emoji = z.string().max(64).refine(e => oneEmoji.test(e) || isEmote(e), 'That isn’t an emoji.')
const MAX_REACTIONS = 20

/** Rows with what belongs to them: the message they answer, and reactions. */
function toMessages(db: DB, rows: any[]): Message[] {
  const among = (sql: string, ids: number[]) => (ids.length ? db.prepare(sql).all(JSON.stringify(ids)) as any[] : [])
  const quotes = new Map(among('SELECT * FROM messages WHERE id IN (SELECT value FROM json_each(?))', rows.map(r => r.reply_to).filter(Boolean)).map((q): [number, Quote] =>
    [q.id, { id: q.id, userId: q.user_id, body: inWords(q.body).slice(0, 160), kind: q.attachment ? JSON.parse(q.attachment).kind : null }]))
  const reactions = new Map<number, Reaction[]>()
  for (const x of among('SELECT * FROM reactions WHERE message_id IN (SELECT value FROM json_each(?)) ORDER BY rowid', rows.map(r => r.id))) {
    const all = reactions.get(x.message_id) ?? [], same = all.find(r => r.emoji === x.emoji)
    if (same) same.users.push(x.user_id)
    else reactions.set(x.message_id, [...all, { emoji: x.emoji, users: [x.user_id] }])
  }
  const votes = new Map<number, any[]>()
  for (const v of among('SELECT * FROM votes WHERE message_id IN (SELECT value FROM json_each(?)) ORDER BY rowid', rows.filter(r => r.attachment?.startsWith('{"kind":"poll"')).map(r => r.id))) votes.set(v.message_id, [...(votes.get(v.message_id) ?? []), v])
  return rows.map(r => ({
    id: r.id, conversationId: r.conversation_id, userId: r.user_id, body: r.body, attachment: r.attachment ? JSON.parse(r.attachment) : null, createdAt: r.created,
    reply: quotes.get(r.reply_to) ?? null, reactions: reactions.get(r.id) ?? [], mentions: r.mentions ? JSON.parse(r.mentions) : [], ...(r.everyone && { everyone: true as const }), edited: !!r.edited, pinned: !!r.pinned,
    ...(r.attachment?.startsWith('{"kind":"poll"') && { votes: (JSON.parse(r.attachment).options as string[]).map((_, i) => (votes.get(r.id) ?? []).filter(v => v.choice === i).map(v => v.user_id as number)) }),
  }))
}

export function social(db: DB, hub: Hub, files: { claim: (file: string, userId: number, conversationId: number) => Attachment; release: (src: string) => void }) {
  const r = Router()
  const limitMessages = rateLimiter(15, 10_000, 'You’re sending messages very fast. Take a breath and try again.')
  const limitRequests = rateLimiter(30, 3600_000, 'That’s a lot of friend requests. Try again in an hour.')
  const limitReactions = rateLimiter(60, 30_000, 'That’s a lot of reactions. Wait a moment and try again.')
  const limitFinds = rateLimiter(60, 30_000, 'That’s a lot of searches. Wait a moment and try again.')
  /** Who of these a message can ping: nobody who blocked its author. */
  const pingable = (members: number[], me: number) => { const no = new Set((db.prepare('SELECT user_id FROM barred WHERE other = ?').all(me) as any[]).map(b => b.user_id)); return members.filter(id => id !== me && !no.has(id)).map(id => findUser(db, id)) }
  /** Who a message pings. Only the group's owner (or the shared board's) can ping everyone, `was` keeps that while editing. */
  function pings(c: any, body: string, me: number, members: number[], was = false) {
    const people = pingable(members, me), owner = c.desk_id ? (db.prepare('SELECT owner_id FROM desks WHERE id = ?').get(c.desk_id) as any)?.owner_id : c.owner_id
    const everyone = c.type !== 'dm' && (was || owner === me) && meansEveryone(body), ids = everyone ? people.map(p => p.id) : mentioned(body, people)
    return { ids: ids.length ? JSON.stringify(ids) : null, everyone: everyone ? 1 : null }
  }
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
  function requireWritable(c: any, me: number, members: number[]) {
    if (c.type === 'dm' && !members.every(id => id === me || areFriends(me, id))) throw new HttpError(403, 'You’re no longer friends, so this chat is read-only.')
  }
  const messageIn = (conversationId: number, id: number) => db.prepare('SELECT * FROM messages WHERE id = ? AND conversation_id = ?').get(id, conversationId) as any
  function invite(kind: JointKind, id: number, me: number): Attachment {
    const { code, name: title, radio } = jointFor(db, kind, id, me)
    return { kind, [kind]: id, code, title, ...(radio && { radio: true }) } as Attachment
  }
  const idOf = (v: string) => parse(z.coerce.number().int().positive(), v)

  r.get('/social', (req, res) => {
    const me = req.user.id
    const people = (sql: string) => (db.prepare(sql).all(me) as any[]).map(toUser)
    const blocked = people('SELECT u.* FROM barred b JOIN users u ON u.id = b.other WHERE b.user_id = ? ORDER BY b.rowid')
    const friends: Friend[] = friendIds(db, me).map(id => ({
      ...toUser(findUser(db, id)), online: hub.online(id),
    }))
    const all = (db.prepare(`
      SELECT c.*, m.last_read, m.favorite, m.muted, d.name desk_name, d.owner_id desk_owner FROM conversations c JOIN members m ON m.conversation_id = c.id LEFT JOIN desks d ON d.id = c.desk_id WHERE m.user_id = ?1
        AND (c.desk_id IS NULL OR EXISTS (SELECT 1 FROM desk_blocks b WHERE b.desk_id = c.desk_id AND json_extract(b.data, '$.type') = 'deskchat'))
        AND NOT (c.type = 'dm' AND EXISTS (SELECT 1 FROM members o JOIN barred b ON b.user_id = ?1 AND b.other = o.user_id WHERE o.conversation_id = c.id))`).all(me) as any[])
      .map((c): Conversation => {
        const { n, pings } = db.prepare(`SELECT count(*) n, count(CASE WHEN EXISTS (SELECT 1 FROM json_each(mentions) WHERE value = ?3) THEN 1 END) pings
          FROM messages WHERE conversation_id = ?1 AND id > ?2 AND user_id != ?3 AND user_id NOT IN (SELECT other FROM barred WHERE user_id = ?3)`).get(c.id, c.last_read, me) as any
        const last = db.prepare('SELECT * FROM messages WHERE conversation_id = ? AND user_id NOT IN (SELECT other FROM barred WHERE user_id = ?) ORDER BY id DESC LIMIT 1').get(c.id, me)
        return {
          id: c.id, type: c.type, name: c.desk_name ?? c.name, ownerId: c.desk_owner ?? c.owner_id, ...(c.desk_id && { desk: c.desk_id }),
          members: (db.prepare('SELECT u.* FROM members m JOIN users u ON u.id = m.user_id WHERE m.conversation_id = ?').all(c.id) as any[]).map(toUser),
          last: last ? toMessages(db, [last])[0] : null,
          unread: n, pings, favorite: !!c.favorite, muted: MUTED[c.muted] ?? 'no', lastRead: c.last_read,
          // Pages still open from before 1.30 stop working without it.
          ...{ seen: {} },
        }
      })
    // Only people who linked Discord see each other here.
    const suggested = req.user.discord === null ? [] : (db.prepare(`
      WITH pals AS (SELECT requester a, addressee b FROM friendships WHERE accepted = 1 UNION SELECT addressee, requester FROM friendships WHERE accepted = 1)
      SELECT u.*, (SELECT count(*) FROM pals p JOIN pals q ON q.a = p.b AND q.b = u.id WHERE p.a = ?1) mutual FROM users u
      WHERE u.discord_id IS NOT NULL AND u.id != ?1 AND NOT EXISTS (SELECT 1 FROM barred WHERE (user_id = ?1 AND other = u.id) OR (user_id = u.id AND other = ?1))
        AND NOT EXISTS (SELECT 1 FROM friendships f WHERE (f.requester = ?1 AND f.addressee = u.id) OR (f.requester = u.id AND f.addressee = ?1))
      ORDER BY mutual DESC, u.created DESC LIMIT 30`).all(me) as any[]).map((u): Suggested => ({ ...toUser(u), mutual: u.mutual }))
    res.json({
      friends, conversations: all.filter(c => !c.desk), deskChats: all.filter(c => c.desk), suggested, blocked,
      notes: Object.fromEntries((db.prepare('SELECT other, nick, note FROM notes WHERE user_id = ?').all(me) as any[]).map(n => [n.other, { nick: n.nick, note: n.note }])),
      watching: Object.fromEntries(friends.flatMap(f => { const w = hub.watching(f.id); return w ? [[f.id, w]] : [] })),
      online: watcherIds(db, me).filter(id => hub.online(id)),
      incoming: people('SELECT u.* FROM friendships f JOIN users u ON u.id = f.requester WHERE f.addressee = ? AND f.accepted = 0'),
      outgoing: people('SELECT u.* FROM friendships f JOIN users u ON u.id = f.addressee WHERE f.requester = ? AND f.accepted = 0'),
    } satisfies Social)
  })

  r.post('/friends', (req, res) => {
    const { username } = parse(z.object({ username: z.string().trim().min(1, 'Enter a username.').max(40) }), req.body)
    limitRequests(String(req.user.id))
    const other = db.prepare('SELECT * FROM users WHERE username = ?').get(username.replace(/^@/, '')) as any
    const bars = other ? (db.prepare('SELECT user_id FROM barred WHERE (user_id = ?1 AND other = ?2) OR (user_id = ?2 AND other = ?1)').all(req.user.id, other.id) as any[]).map(b => b.user_id) : []
    if (bars.includes(req.user.id)) throw new HttpError(400, `You blocked ${other.display_name}. Unblock them first, in your settings under Privacy and content.`)
    // Someone who blocked this person looks like nobody.
    if (!other || bars.length) throw new HttpError(404, `Nobody here is called “${username}”. Check the spelling.`)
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
    if (c.type !== 'group') throw new HttpError(400, c.type === 'desk' ? 'Only people on the shared board can be in this chat.' : 'Start a group to talk with more people.')
    const { members } = parse(z.object({ members: ids }), req.body)
    requireFriends(req.user.id, members)
    const current = memberIds(db, c.id)
    if (new Set([...current, ...members]).size > MAX_GROUP) throw new HttpError(400, `Groups hold up to ${MAX_GROUP} people.`)
    // Newcomers start with a clean slate instead of a wall of unread messages.
    const add = db.prepare(`INSERT OR IGNORE INTO members (conversation_id, user_id, last_read) VALUES (?, ?, (SELECT coalesce(max(id), 0) FROM messages WHERE conversation_id = ?))`)
    tx(db, () => { for (const u of members) add.run(c.id, u, c.id) })
    hub.send([...current, ...members], { t: 'social' })
    res.status(204).end()
  })
  r.post('/conversations/:id/leave', (req, res) => {
    const c = membership(idOf(req.params.id), req.user.id)
    if (c.type !== 'group') throw new HttpError(400, c.type === 'desk' ? 'This chat belongs to the shared board. Leave that instead.' : 'Private chats can’t be left. Remove the friend instead.')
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
    // With `from`, everything back to that message, so a quote can be followed.
    const from = parse(z.coerce.number().int().positive().optional(), req.query.from)
    const rows = db.prepare('SELECT * FROM messages WHERE conversation_id = ? AND id < ? AND id >= ? ORDER BY id DESC LIMIT ?').all(c.id, before, from ?? 0, from ? 2000 : 40) as any[]
    res.json(toMessages(db, rows.reverse()))
  })
  r.post('/conversations/:id/messages', (req, res) => {
    const me = req.user.id
    const c = membership(idOf(req.params.id), me)
    const { body, attachment: a, replyTo } = parse(outgoing, req.body)
    limitMessages(String(me))
    const members = memberIds(db, c.id)
    requireWritable(c, me, members)
    if (replyTo && !messageIn(c.id, replyTo)) throw new HttpError(404, 'The message you’re replying to is gone.')
    const attachment: Attachment | null = !a ? null : 'file' in a ? { ...files.claim(a.file, me, c.id), ...(a.explicit && { explicit: true }) } : 'gif' in a ? { kind: 'gif', ...a.gif } : 'list' in a ? invite('list', a.list, me) : 'room' in a ? invite('room', a.room, me) : 'album' in a ? invite('album', a.album, me) : 'drawing' in a ? invite('drawing', a.drawing, me) : 'countdown' in a ? invite('countdown', a.countdown, me) : 'game' in a ? invite('game', a.game, me) : 'tier' in a ? invite('tier', a.tier, me) : 'duel' in a ? invite('duel', a.duel, me) : 'desk' in a ? invite('desk', a.desk, me) : 'poll' in a ? { kind: 'poll', ...a.poll } : { kind: 'art', src: a.art.thumb, link: a.art.url, w: a.art.w, h: a.art.h, title: `${a.art.title} by ${a.art.artist}`.slice(0, 300), art: a.art, ...(a.art.explicit && { explicit: true }) }
    const to = pings(c, body, me, members)
    const [message] = toMessages(db, [db.prepare('INSERT INTO messages (conversation_id, user_id, body, attachment, reply_to, mentions, everyone, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING *')
      .get(c.id, me, body, attachment && JSON.stringify(attachment), replyTo ?? null, to.ids, to.everyone, Date.now())])
    db.prepare('UPDATE members SET last_read = ? WHERE conversation_id = ? AND user_id = ?').run(message.id, c.id, me)
    hub.send(members, { t: 'message', message, from: toUser(findUser(db, me)) })
    res.status(201).json(message)
  })
  /** A message that can still be changed, in a chat this person can write in. */
  function changing(req: { params: any; user: { id: number } }) {
    const c = membership(idOf(req.params.id), req.user.id), row = messageIn(c.id, idOf(req.params.message)), members = memberIds(db, c.id)
    if (!row) throw new HttpError(404, 'That message is gone.')
    requireWritable(c, req.user.id, members)
    const tell = () => hub.send(members, { t: 'message-changed', message: toMessages(db, [messageIn(c.id, row.id)])[0] })
    return { c, row, members, tell }
  }
  r.patch('/conversations/:id/messages/:message', (req, res) => {
    const { c, row, members, tell } = changing(req), me = req.user.id
    if (row.user_id !== me) throw new HttpError(403, 'You can only edit your own messages.')
    const { body } = parse(z.object({ body: words }), req.body)
    if (!body && !row.attachment) throw new HttpError(400, 'Write something, or delete the message instead.')
    limitMessages(String(me))
    if (body !== row.body) {
      const to = pings(c, body, me, members, !!row.everyone)
      db.prepare('UPDATE messages SET body = ?, mentions = ?, everyone = ?, edited = ? WHERE id = ?').run(body, to.ids, to.everyone, Date.now(), row.id)
      tell()
    }
    res.status(204).end()
  })
  // PUT pins it for everyone in the chat, DELETE takes it down.
  r.all('/conversations/:id/messages/:message/pin', (req, res, next) => {
    if (req.method !== 'PUT' && req.method !== 'DELETE') return next()
    const { c, row, tell } = changing(req), on = req.method === 'PUT'
    limitReactions(String(req.user.id))
    if (on && !row.pinned && (db.prepare('SELECT count(*) n FROM messages WHERE conversation_id = ? AND pinned IS NOT NULL').get(c.id) as any).n >= MAX_PINS) throw new HttpError(400, `A chat can have ${MAX_PINS} pinned messages. Unpin one first.`)
    if (on !== !!row.pinned) { db.prepare('UPDATE messages SET pinned = ? WHERE id = ?').run(on ? Date.now() : null, row.id); tell() }
    res.status(204).end()
  })
  r.get('/conversations/:id/pins', (req, res) => {
    const c = membership(idOf(req.params.id), req.user.id)
    res.json(toMessages(db, db.prepare('SELECT * FROM messages WHERE conversation_id = ? AND pinned IS NOT NULL ORDER BY pinned DESC').all(c.id)))
  })
  // Your whole vote at once. An empty list takes it back.
  r.put('/conversations/:id/messages/:message/vote', (req, res) => {
    const { row, tell } = changing(req), me = req.user.id, a = row.attachment && JSON.parse(row.attachment) as Attachment
    if (a?.kind !== 'poll') throw new HttpError(400, 'That isn’t a poll.')
    const { choices } = parse(z.object({ choices: z.array(z.number().int().min(0).max(a.options.length - 1)).max(a.multi ? a.options.length : 1, 'This poll takes one answer.') }), req.body)
    limitReactions(String(me))
    tx(db, () => {
      db.prepare('DELETE FROM votes WHERE message_id = ? AND user_id = ?').run(row.id, me)
      for (const i of new Set(choices)) db.prepare('INSERT INTO votes VALUES (?, ?, ?)').run(row.id, me, i)
    })
    tell()
    res.status(204).end()
  })
  // Words, or everything of a kind. Newest first.
  r.get('/conversations/:id/find', (req, res) => {
    const c = membership(idOf(req.params.id), req.user.id)
    const { q, what, before } = parse(z.object({ q: z.string().trim().max(100).default(''), what: z.enum(['all', 'media', 'links']).default('all'), before: z.coerce.number().int().positive().default(Number.MAX_SAFE_INTEGER) }), req.query)
    if (!q && what === 'all') return void res.json([])
    limitFinds(String(req.user.id))
    const kind = { all: '1', media: "json_extract(attachment, '$.kind') IN ('image', 'video', 'gif', 'art')", links: "(body LIKE '%http://%' OR body LIKE '%https://%')" }[what]
    const word = q ? "(holds(body, ?3) OR holds(json_extract(attachment, '$.title'), ?3) OR holds(json_extract(attachment, '$.options'), ?3))" : '?3 = ?3'
    res.json(toMessages(db, db.prepare(`SELECT * FROM messages WHERE conversation_id = ?1 AND id < ?2 AND ${kind} AND ${word} ORDER BY id DESC LIMIT 40`).all(c.id, before, fold(q))))
  })
  // For everyone, and for good. Only your own, also in a chat you can't write in anymore.
  r.delete('/conversations/:id/messages/:message', (req, res) => {
    const c = membership(idOf(req.params.id), req.user.id), row = messageIn(c.id, idOf(req.params.message))
    if (!row) return void res.status(204).end()
    if (row.user_id !== req.user.id) throw new HttpError(403, 'You can only delete your own messages.')
    tx(db, () => {
      db.prepare('DELETE FROM messages WHERE id = ?').run(row.id)
      db.prepare('UPDATE messages SET reply_to = NULL WHERE reply_to = ?').run(row.id)
    })
    const a = row.attachment && JSON.parse(row.attachment) as Attachment
    if (a && (a.kind === 'image' || a.kind === 'video')) files.release(a.src)
    hub.send(memberIds(db, c.id), { t: 'message-gone', conversationId: c.id, messageId: row.id })
    res.status(204).end()
  })
  // PUT adds a reaction, DELETE takes it back.
  r.all('/conversations/:id/messages/:message/reactions', (req, res, next) => {
    if (req.method !== 'PUT' && req.method !== 'DELETE') return next()
    const me = req.user.id, on = req.method === 'PUT'
    const c = membership(idOf(req.params.id), me), id = idOf(req.params.message)
    const { emoji: e } = parse(z.object({ emoji }), req.body)
    limitReactions(String(me))
    const members = memberIds(db, c.id), row = messageIn(c.id, id)
    if (!row) throw new HttpError(404, 'That message is gone.')
    requireWritable(c, me, members)
    if (on) {
      const { n, known } = db.prepare('SELECT count(DISTINCT emoji) n, count(CASE WHEN emoji = ? THEN 1 END) known FROM reactions WHERE message_id = ?').get(e, id) as any
      if (!known && n >= MAX_REACTIONS) throw new HttpError(400, 'This message has as many different reactions as it can hold.')
      db.prepare('INSERT OR IGNORE INTO reactions VALUES (?, ?, ?)').run(id, me, e)
    } else db.prepare('DELETE FROM reactions WHERE message_id = ? AND user_id = ? AND emoji = ?').run(id, me, e)
    hub.send(members, { t: 'reactions', conversationId: c.id, messageId: id, reactions: toMessages(db, [row])[0].reactions })
    res.status(204).end()
  })
  r.put('/conversations/:id/favorite', (req, res) => {
    const c = membership(idOf(req.params.id), req.user.id), { on } = parse(z.object({ on: z.boolean() }), req.body)
    db.prepare('UPDATE members SET favorite = ? WHERE conversation_id = ? AND user_id = ?').run(on ? 1 : 0, c.id, req.user.id)
    hub.send([req.user.id], { t: 'favorite', conversationId: c.id, on })
    res.status(204).end()
  })
  r.put('/conversations/:id/mute', (req, res) => {
    const c = membership(idOf(req.params.id), req.user.id), { muted } = parse(z.object({ muted: z.enum(['no', 'pings', 'all']) }), req.body)
    db.prepare('UPDATE members SET muted = ? WHERE conversation_id = ? AND user_id = ?').run(MUTED.indexOf(muted), c.id, req.user.id)
    hub.send([req.user.id], { t: 'muted', conversationId: c.id, muted })
    res.status(204).end()
  })
  r.post('/conversations/:id/read', (req, res) => {
    const c = membership(idOf(req.params.id), req.user.id)
    const { upTo } = db.prepare('SELECT coalesce(max(id), 0) upTo FROM messages WHERE conversation_id = ?').get(c.id) as any
    db.prepare('UPDATE members SET last_read = ? WHERE conversation_id = ? AND user_id = ?').run(upTo, c.id, req.user.id)
    hub.send([req.user.id], { t: 'read', conversationId: c.id })
    res.status(204).end()
  })
  return r
}
