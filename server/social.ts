import { Router } from 'express'
import { z } from 'zod'
import { fold, tx, type DB } from './db.ts'
import { HttpError, parse, rateLimiter } from './http.ts'
import { friendIds, memberIds, type Hub } from './hub.ts'
import { asArt, asAway, filesOf, oneArt, oneAway, oneFile, stack, stacked } from './stack.ts'
import { gif } from './gifs.ts'
import { jointFor, newCode, NOUN, type JointKind } from './joint.ts'
import { ELSEWHERE, elsewhere, findUser, toUser, watcherIds } from './users.ts'
import { inWords, isEmote } from '../shared/emotes.ts'
import { meansEveryone, mentioned } from '../shared/mentions.ts'
import type { Attachment, Conversation, Friend, Message, Muted, Outsider, Quote, Reaction, Social, Suggested, User } from '../shared/types.ts'
import { onDiscord } from '../shared/types.ts'

const MAX_GROUP = 100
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
  attachment: z.union([oneFile, stack, z.object({ gif }), oneArt, oneAway, z.object({ list: z.number().int().positive() }), z.object({ room: z.number().int().positive() }), z.object({ album: z.number().int().positive() }), z.object({ drawing: z.number().int().positive() }), z.object({ countdown: z.number().int().positive() }), z.object({ game: z.number().int().positive() }), z.object({ tier: z.number().int().positive() }), z.object({ desk: z.number().int().positive() }), z.object({ poll }), z.object({ sticker: z.string().max(40) }), z.object({ tour: z.number().int().positive() })]).optional(),
  replyTo: z.number().int().positive().optional(),
}).refine(m => m.body || m.attachment, 'Write something first.')
const oneEmoji = new RegExp('^\\p{RGI_Emoji}$', 'v')
const emoji = z.string().max(64).refine(e => oneEmoji.test(e) || isEmote(e), 'That isn’t an emoji.')
const MAX_REACTIONS = 20

const outsideOf = (r: any) => (r.outside ? { outside: JSON.parse(r.outside) as Outsider } : {})
/** Pages from before 1.100.1 take what they don't know for a picture, and their whole chat stops when it has no address. So this one brings one along. */
const known = (a: Attachment): Attachment => (a.kind === 'focus' ? { ...a, ...{ src: '/logo.svg', w: 120, h: 120 } } : a)
/** Rows with what belongs to them: the message they answer, and reactions. */
function toMessages(db: DB, rows: any[]): Message[] {
  const among = (sql: string, ids: number[]) => (ids.length ? db.prepare(sql).all(JSON.stringify(ids)) as any[] : [])
  const quotes = new Map(among('SELECT * FROM messages WHERE id IN (SELECT value FROM json_each(?))', rows.map(r => r.reply_to).filter(Boolean)).map((q): [number, Quote] =>
    [q.id, { id: q.id, userId: q.user_id, body: inWords(q.body), kind: q.attachment ? JSON.parse(q.attachment).kind : null, ...outsideOf(q) }]))
  const reactions = new Map<number, Reaction[]>()
  for (const x of among('SELECT * FROM reactions WHERE message_id IN (SELECT value FROM json_each(?)) ORDER BY rowid', rows.map(r => r.id))) {
    const all = reactions.get(x.message_id) ?? [], same = all.find(r => r.emoji === x.emoji)
    if (same) same.users.push(x.user_id)
    else reactions.set(x.message_id, [...all, { emoji: x.emoji, users: [x.user_id] }])
  }
  const votes = new Map<number, any[]>()
  for (const v of among('SELECT * FROM votes WHERE message_id IN (SELECT value FROM json_each(?)) ORDER BY rowid', rows.filter(r => r.attachment?.startsWith('{"kind":"poll"')).map(r => r.id))) votes.set(v.message_id, [...(votes.get(v.message_id) ?? []), v])
  return rows.map(r => ({
    id: r.id, conversationId: r.conversation_id, userId: r.user_id, body: r.body, attachment: r.attachment ? known(JSON.parse(r.attachment)) : null, createdAt: r.created,
    reply: quotes.get(r.reply_to) ?? null, reactions: reactions.get(r.id) ?? [], mentions: r.mentions ? JSON.parse(r.mentions) : [], ...(r.everyone && { everyone: true as const }), edited: !!r.edited, pinned: !!r.pinned, ...outsideOf(r),
    ...(r.attachment?.startsWith('{"kind":"poll"') && { votes: (JSON.parse(r.attachment).options as string[]).map((_, i) => (votes.get(r.id) ?? []).filter(v => v.choice === i).map(v => v.user_id as number)) }),
  }))
}

export function social(db: DB, hub: Hub, files: Pick<ReturnType<typeof import('./files.ts').files>, 'claim' | 'release' | 'save' | 'drop'>, discordFriends: () => boolean) {
  const r = Router()
  const limitMessages = rateLimiter(15, 10_000, 'You’re sending messages very fast. Take a breath and try again.')
  const limitRequests = rateLimiter(30, 3600_000, 'That’s a lot of friend requests. Try again in an hour.')
  const limitCodes = rateLimiter(20, 10 * 60_000, 'That’s a lot of codes. Wait a few minutes and try again.')
  const limitReactions = rateLimiter(60, 30_000, 'That’s a lot of reactions. Wait a moment and try again.')
  const limitFinds = rateLimiter(60, 30_000, 'That’s a lot of searches. Wait a moment and try again.')
  /** Who of these a message can ping: nobody who blocked its author. */
  const pingable = (members: number[], me: number) => { return db.prepare('SELECT id, username FROM users WHERE id IN (SELECT value FROM json_each(?1)) AND id != ?2 AND id NOT IN (SELECT user_id FROM barred WHERE other = ?2)').all(JSON.stringify(members), me) as unknown as { id: number; username: string }[] }
  const ownerOf = (c: any): number | null => c.owner_id
  /** Who a message pings. Only the group's owner can ping everyone, `was` keeps that while editing. */
  function pings(c: any, body: string, me: number, members: number[], was = false) {
    const people = pingable(members, me)
    const everyone = c.type !== 'dm' && (was || ownerOf(c) === me) && meansEveryone(body), ids = everyone ? people.map(p => p.id) : mentioned(body, people)
    return { ids: ids.length ? JSON.stringify(ids) : null, everyone: everyone ? 1 : null }
  }
  const areFriends = (a: number, b: number) => friendIds(db, a).includes(b)

  function membership(conversationId: number, userId: number) {
    const c = db.prepare(`
      SELECT c.* FROM conversations c JOIN members m ON m.conversation_id = c.id
      WHERE c.id = ? AND m.user_id = ? AND c.desk_id IS NULL`).get(conversationId, userId) as any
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
    const friends: Friend[] = people(`SELECT * FROM users WHERE id IN (SELECT addressee FROM friendships WHERE requester = ?1 AND accepted = 1 UNION SELECT requester FROM friendships WHERE addressee = ?1 AND accepted = 1)`).map(u => ({ ...u, online: hub.online(u.id) }))
    // Everyone is looked up once, however many chats they share with this person.
    const known = new Map(people('SELECT * FROM users WHERE id IN (SELECT o.user_id FROM members m JOIN members o ON o.conversation_id = m.conversation_id WHERE m.user_id = ?)').map(u => [u.id, u]))
    const inChat = db.prepare('SELECT user_id FROM members WHERE conversation_id = ? ORDER BY user_id')
    const waiting = db.prepare(`SELECT count(*) n, count(CASE WHEN mentions IS NOT NULL AND EXISTS (SELECT 1 FROM json_each(mentions) WHERE value = ?3) THEN 1 END) pings
      FROM (SELECT mentions FROM messages WHERE conversation_id = ?1 AND id > ?2 AND user_id != ?3 AND user_id NOT IN (SELECT other FROM barred WHERE user_id = ?3) ORDER BY id DESC LIMIT 1000)`)
    const newest = db.prepare('SELECT * FROM messages WHERE conversation_id = ? AND user_id NOT IN (SELECT other FROM barred WHERE user_id = ?) ORDER BY id DESC LIMIT 1')
    const rows = db.prepare(`
      SELECT c.*, m.last_read, m.favorite, m.muted, (SELECT id FROM files WHERE id = c.picture) face FROM conversations c JOIN members m ON m.conversation_id = c.id WHERE m.user_id = ?1 AND c.desk_id IS NULL
        AND NOT (c.type = 'dm' AND EXISTS (SELECT 1 FROM members o JOIN barred b ON b.user_id = ?1 AND b.other = o.user_id WHERE o.conversation_id = c.id))`).all(me) as any[]
    const last = new Map(toMessages(db, rows.map(c => newest.get(c.id, me)).filter(Boolean)).map(m => [m.conversationId, m]))
    const all = rows.map((c): Conversation => {
      const { n, pings } = waiting.get(c.id, c.last_read, me) as any
      return {
        id: c.id, type: c.type, name: c.name, ownerId: c.owner_id,
        ...(c.type === 'group' && { picture: c.face ? `/api/files/${c.face}` : null }),
        ...(c.type === 'group' && { closed: !!c.closed, code: c.closed && c.owner_id !== me ? null : c.code }),
        ...(c.type === 'group' && { discord: hub.linked(c.id) }),
        members: (inChat.all(c.id) as any[]).flatMap(m => known.get(m.user_id) ?? []),
        last: last.get(c.id) ?? null,
        unread: n, pings, favorite: !!c.favorite, muted: MUTED[c.muted] ?? 'no', lastRead: c.last_read,
        // Pages still open from before 1.30 stop working without it.
        ...{ seen: {} },
      }
    })
    // Friends on Discord, and only as long as VoidSync may read friends lists there. It counts when either of the two lists says so.
    const suggested = req.user.discord === null || !discordFriends() ? [] : (db.prepare(`
      WITH pals AS (SELECT requester a, addressee b FROM friendships WHERE accepted = 1 UNION SELECT addressee, requester FROM friendships WHERE accepted = 1)
      SELECT u.*, (SELECT count(*) FROM pals p JOIN pals q ON q.a = p.b AND q.b = u.id WHERE p.a = ?1) mutual FROM users u
      WHERE u.id IN (SELECT other FROM discord_pals WHERE user_id = ?1 UNION SELECT user_id FROM discord_pals WHERE other = ?1) AND u.locked = 0
        AND NOT EXISTS (SELECT 1 FROM barred WHERE (user_id = ?1 AND other = u.id) OR (user_id = u.id AND other = ?1))
        AND NOT EXISTS (SELECT 1 FROM friendships f WHERE (f.requester = ?1 AND f.addressee = u.id) OR (f.requester = u.id AND f.addressee = ?1))
      ORDER BY mutual DESC, u.display_name`).all(me) as any[]).map((u): Suggested => ({ ...toUser(u), mutual: u.mutual }))
    res.json({
      friends, conversations: all, /* Pages still open from before 1.85 stop working without it. */ ...{ deskChats: [] }, suggested, blocked,
      askDiscord: req.user.discord !== null && discordFriends() && !findUser(db, me).discord_friends,
      notes: Object.fromEntries((db.prepare('SELECT other, nick, note FROM notes WHERE user_id = ?').all(me) as any[]).map(n => [n.other, { nick: n.nick, note: n.note }])),
      watching: Object.fromEntries(friends.flatMap(f => { const w = hub.watching(f.id); return w ? [[f.id, w]] : [] })),
      online: watcherIds(db, me).filter(id => hub.online(id)),
      incoming: people('SELECT u.* FROM friendships f JOIN users u ON u.id = f.requester WHERE f.addressee = ? AND f.accepted = 0'),
      outgoing: people('SELECT u.* FROM friendships f JOIN users u ON u.id = f.addressee WHERE f.requester = ? AND f.accepted = 0'),
    } satisfies Social)
  })

  /** Someone said yes to a request of `other`. */
  function befriended(me: number, other: number) {
    hub.circlesChanged()
    hub.unnotify(me, `friend:${other}`)
    hub.notify([other], { key: `friend:${me}`, kind: 'friend', by: me, go: 'friends' })
  }
  r.post('/friends', (req, res) => {
    const { username } = parse(z.object({ username: z.string().trim().min(1, 'Enter a username.').max(40) }), req.body)
    limitRequests(String(req.user.id))
    const other = db.prepare('SELECT * FROM users WHERE username = ?').get(username.replace(/^@/, '')) as any
    const bars = other ? (db.prepare('SELECT user_id FROM barred WHERE (user_id = ?1 AND other = ?2) OR (user_id = ?2 AND other = ?1)').all(req.user.id, other.id) as any[]).map(b => b.user_id) : []
    if (bars.includes(req.user.id)) throw new HttpError(400, `You blocked ${other.display_name}. Unblock them first, in your settings under Privacy and content.`)
    // Someone who blocked this person looks like nobody.
    if (!other || other.username === ELSEWHERE || bars.length) throw new HttpError(404, `Nobody here is called “${username}”. Check the spelling.`)
    const me = req.user.id
    if (other.id === me) throw new HttpError(400, 'That’s you. Enter someone else’s username.')
    if (areFriends(me, other.id)) throw new HttpError(409, `You’re already friends with ${other.display_name}.`)
    // If they already asked, adding them back accepts the request.
    const accepted = db.prepare('UPDATE friendships SET accepted = 1 WHERE requester = ? AND addressee = ?').run(other.id, me).changes > 0
    const asked = !accepted && db.prepare('INSERT OR IGNORE INTO friendships VALUES (?, ?, 0)').run(me, other.id).changes > 0
    if (accepted) befriended(me, other.id)
    if (asked) hub.notify([other.id], { key: `friend:${me}`, kind: 'request', by: me, go: 'friends' })
    hub.send([me, other.id], { t: 'social' })
    res.json({ accepted })
  })
  r.post('/friends/:id/accept', (req, res) => {
    const other = idOf(req.params.id)
    const done = db.prepare('UPDATE friendships SET accepted = 1 WHERE requester = ? AND addressee = ?').run(other, req.user.id).changes
    if (!done) throw new HttpError(404, 'That request was withdrawn.')
    befriended(req.user.id, other)
    hub.send([req.user.id, other], { t: 'social' })
    res.status(204).end()
  })
  // Declines, cancels or unfriends, depending on the current state.
  r.delete('/friends/:id', (req, res) => {
    const other = idOf(req.params.id), me = req.user.id
    db.prepare('DELETE FROM friendships WHERE (requester = ? AND addressee = ?) OR (requester = ? AND addressee = ?)').run(me, other, other, me)
    hub.unnotify(me, `friend:${other}`); hub.unnotify(other, `friend:${me}`)
    hub.send([me, other], { t: 'social' })
    hub.circlesChanged()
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
    hub.send(everyone, { t: 'social', only: 'chats' })
    if (body.type === 'group') hub.notify(everyone.filter(p => p !== me), { key: `group:${id}`, kind: 'group', by: me, what: body.name, go: `chat:${id}` })
    res.status(201).json({ id })
  })

  /** A group only its owner may change. */
  function owned(req: { params: any; user: { id: number } }, what: string) {
    const c = membership(idOf(req.params.id), req.user.id)
    if (c.type !== 'group' || c.owner_id !== req.user.id) throw new HttpError(403, `Only the group’s owner can ${what}.`)
    return c
  }
  const tellChats = (id: number, others: number[] = []) => { hub.groupBoard(id); hub.send([...memberIds(db, id), ...others], { t: 'social', only: 'chats' }) }
  // Its name, who may add people, and who owns it.
  r.patch('/conversations/:id', (req, res) => {
    const p = parse(z.object({ name: groupName.optional(), closed: z.boolean().optional(), owner: z.number().int().positive().optional() }), req.body)
    const c = owned(req, p.name !== undefined ? 'rename it' : 'change that')
    if (p.owner !== undefined && !memberIds(db, c.id).includes(p.owner)) throw new HttpError(404, 'They aren’t in this group anymore.')
    db.prepare('UPDATE conversations SET name = ?, closed = ?, owner_id = ? WHERE id = ?').run(p.name ?? c.name, Number(p.closed ?? c.closed), p.owner ?? c.owner_id, c.id)
    tellChats(c.id)
    res.status(204).end()
  })
  /** Its picture, which only people in the group can load. The one before is deleted. */
  async function setPicture(c: any, id: string | null) {
    const old = (db.prepare('SELECT picture FROM conversations WHERE id = ?').get(c.id) as any)?.picture
    db.prepare('UPDATE conversations SET picture = ? WHERE id = ?').run(id, c.id)
    if (old) await files.drop(old)
    tellChats(c.id)
  }
  r.put('/conversations/:id/picture', async (req, res) => {
    const c = owned(req, 'change its picture')
    await setPicture(c, await files.save(req, { conversation: c.id, role: 'group', max: 4 * 1024 * 1024, type: /^image\//, w: 1, h: 1, wrong: 'Pick a PNG, JPG, GIF, WebP or AVIF image.' }))
    res.status(204).end()
  })
  r.delete('/conversations/:id/picture', async (req, res) => { await setPicture(owned(req, 'change its picture'), null); res.status(204).end() })
  // POST makes a code others can join with, or a new one. DELETE ends it.
  r.post('/conversations/:id/code', (req, res) => {
    const c = owned(req, 'make a code'), code = newCode()
    db.prepare('UPDATE conversations SET code = ? WHERE id = ?').run(code, c.id)
    tellChats(c.id)
    res.json({ code })
  })
  r.delete('/conversations/:id/code', (req, res) => {
    const c = owned(req, 'turn off the code')
    db.prepare('UPDATE conversations SET code = NULL WHERE id = ?').run(c.id)
    tellChats(c.id)
    res.status(204).end()
  })
  r.post('/conversations/join', (req, res) => {
    limitCodes(String(req.user.id))
    const code = parse(z.object({ code: z.string().max(20) }), req.body).code.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^.{4}/, '$&-')
    const c = db.prepare("SELECT * FROM conversations WHERE code = ? AND type = 'group'").get(code) as any
    if (!c) throw new HttpError(404, 'No group has this code. Check it, or ask for a new one.')
    enter(c.id, [req.user.id])
    res.json({ id: c.id })
  })
  r.delete('/conversations/:id/members/:user', (req, res) => {
    const c = owned(req, 'remove people'), id = idOf(req.params.user)
    if (id === req.user.id) throw new HttpError(400, 'Leave the group instead.')
    // The code they may know stops working too.
    tx(db, () => {
      db.prepare('DELETE FROM members WHERE conversation_id = ? AND user_id = ?').run(c.id, id)
      if (c.code) db.prepare('UPDATE conversations SET code = ? WHERE id = ?').run(newCode(), c.id)
    })
    tellChats(c.id, [id])
    res.status(204).end()
  })
  function enter(id: number, people: number[]) {
    const current = memberIds(db, id)
    if (new Set([...current, ...people]).size > MAX_GROUP) throw new HttpError(400, `Groups hold up to ${MAX_GROUP} people.`)
    if (people.every(p => current.includes(p))) return
    // Newcomers start with a clean slate instead of a wall of unread messages.
    const add = db.prepare(`INSERT OR IGNORE INTO members (conversation_id, user_id, last_read) VALUES (?, ?, (SELECT coalesce(max(id), 0) FROM messages WHERE conversation_id = ?))`)
    tx(db, () => { for (const u of people) add.run(id, u, id) })
    tellChats(id)
  }
  r.post('/conversations/:id/members', (req, res) => {
    const c = membership(idOf(req.params.id), req.user.id)
    if (c.type !== 'group') throw new HttpError(400, c.type === 'desk' ? 'Only people on the shared board can be in this chat.' : 'Start a group to talk with more people.')
    const { members } = parse(z.object({ members: ids }), req.body)
    if (c.closed && c.owner_id !== req.user.id) throw new HttpError(403, 'In this group, only the owner adds people.')
    requireFriends(req.user.id, members)
    const current = memberIds(db, c.id)
    enter(c.id, members)
    hub.notify(members.filter(m => !current.includes(m)), { key: `group:${c.id}`, kind: 'group', by: req.user.id, what: c.name, go: `chat:${c.id}` })
    res.status(204).end()
  })
  r.post('/conversations/:id/leave', (req, res) => {
    const c = membership(idOf(req.params.id), req.user.id)
    if (c.type !== 'group') throw new HttpError(400, c.type === 'desk' ? 'This chat belongs to the shared board. Leave that instead.' : 'Private chats can’t be left. Remove the friend instead.')
    const board = (db.prepare('SELECT id FROM desks WHERE chat_id = ?').get(c.id) as any)?.id
    tx(db, () => {
      db.prepare('DELETE FROM members WHERE conversation_id = ? AND user_id = ?').run(c.id, req.user.id)
      // Whoever has been here longest.
      const heir = (db.prepare('SELECT user_id FROM members WHERE conversation_id = ? ORDER BY rowid LIMIT 1').get(c.id) as any)?.user_id
      if (heir === undefined) db.prepare('DELETE FROM conversations WHERE id = ?').run(c.id)
      else if (c.owner_id === req.user.id) db.prepare('UPDATE conversations SET owner_id = ? WHERE id = ?').run(heir, c.id)
    })
    tellChats(c.id, [req.user.id])
    // The last one took the board along.
    if (board && !db.prepare('SELECT 1 FROM desks WHERE id = ?').get(board)) hub.send([req.user.id], { t: 'desk-gone', id: board })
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
    const attachment: Attachment | null = !a ? null : 'stack' in a ? tx(db, () => stacked(a.stack, (file, thumb) => files.claim(file, me, c.id, thumb))) : 'file' in a ? { ...files.claim(a.file, me, c.id, a.thumb), ...(a.explicit && { explicit: true }) } : 'away' in a ? asAway(a) : 'gif' in a ? { kind: 'gif', ...a.gif } : 'list' in a ? invite('list', a.list, me) : 'room' in a ? invite('room', a.room, me) : 'album' in a ? invite('album', a.album, me) : 'drawing' in a ? invite('drawing', a.drawing, me) : 'countdown' in a ? invite('countdown', a.countdown, me) : 'game' in a ? invite('game', a.game, me) : 'tier' in a ? invite('tier', a.tier, me) : 'desk' in a ? invite('desk', a.desk, me) : 'poll' in a ? { kind: 'poll', ...a.poll } : 'sticker' in a ? hub.sticker(a.sticker, me) : 'tour' in a ? { ...invite('desk', a.tour, me), kind: 'tour', title: hub.startTour(a.tour, me) } as Attachment : asArt(a.art)
    res.status(201).json(put(c, me, members, body, attachment, replyTo))
  })
  function put(c: any, me: number, members: number[], body: string, attachment: Attachment | null = null, replyTo?: number, outside?: Outsider): Message {
    const to = pings(c, body, me, members)
    const [message] = toMessages(db, [db.prepare('INSERT INTO messages (conversation_id, user_id, body, attachment, reply_to, mentions, everyone, created, outside) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *')
      .get(c.id, me, body, attachment && JSON.stringify(attachment), replyTo ?? null, to.ids, to.everyone, Date.now(), outside ? JSON.stringify(outside) : null)])
    db.prepare('UPDATE members SET last_read = ? WHERE conversation_id = ? AND user_id = ?').run(message.id, c.id, me)
    const row = findUser(db, me), from = { ...toUser(row), ...(outside && row.username === ELSEWHERE && { displayName: outside.name, avatar: outside.avatar }) }
    hub.send(members, { t: 'message', message, from })
    tell(c, message, from)
    hub.sent(c, message)
    if (!outside) hub.wrote(c.id, message, from)
    return message
  }
  hub.say = (id, me, body, pics) => {
    const c = membership(id, me), members = memberIds(db, c.id)
    requireWritable(c, me, members)
    const mark = pics?.explicit && { explicit: true }, claim = (file: string) => files.claim(file, me, c.id)
    return put(c, me, members, body, !pics ? null : tx(db, () => (pics.files.length > 1 ? stacked(pics.files.map(file => ({ file, ...mark })), claim) : { ...claim(pics.files[0]), ...mark })))
  }
  hub.inviteTo = (me, friend, a) => {
    requireFriends(me, [friend])
    const key = [me, friend].sort((a, b) => a - b).join('-'), had = db.prepare('SELECT * FROM conversations WHERE dm_key = ?').get(key) as any
    const c = had ?? tx(db, () => {
      const c = db.prepare("INSERT INTO conversations (type, dm_key, created) VALUES ('dm', ?, ?) RETURNING *").get(key, Date.now()) as any
      for (const u of [me, friend]) db.prepare('INSERT INTO members (conversation_id, user_id) VALUES (?, ?)').run(c.id, u)
      return c
    })
    if (!had) hub.send([me, friend], { t: 'social', only: 'chats' })
    put(c, me, [me, friend], '', a)
  }
  hub.bring = (id, m) => {
    const c = db.prepare('SELECT * FROM conversations WHERE id = ?').get(id) as any
    return c ? put(c, m.userId ?? elsewhere(db), memberIds(db, id), m.body, m.attachment, m.replyTo, m.outside) : null
  }
  /** Tells those who may not be looking: a line under the bell for pings and invitations, and a notification for pings and private messages. */
  function tell(c: any, m: Message, from: User) {
    const go = `chat:${c.id}`, a = m.attachment, thing = a && a.kind in NOUN ? (a as { kind: JointKind; title: string }) : null
    const text = inWords(m.body).slice(0, 200) || (a ? `Sent ${thing ? `an invitation: ${thing.title}` : a.kind === 'poll' ? 'a poll' : a.kind === 'stack' ? `${a.items.length} ${a.items.some(i => i.kind === 'video') ? 'pictures and videos' : 'pictures'}` : a.kind === 'gif' ? 'a GIF' : a.kind === 'video' ? 'a video' : a.kind === 'sticker' ? 'a sticker' : a.kind === 'focus' ? `an invitation to focus${a.title && `: ${a.title}`}` : a.kind === 'tour' ? `an invitation to a tour: ${a.title}` : 'a picture'}` : '')
    const said = from.username === ELSEWHERE && m.outside ? `${onDiscord(m.outside)}: ${text}` : text, what = c.type === 'dm' ? '' : c.name
    for (const { id, muted } of db.prepare('SELECT user_id id, muted FROM members WHERE conversation_id = ?1 AND user_id != ?2 AND user_id NOT IN (SELECT user_id FROM barred WHERE other = ?2)').all(c.id, from.id) as any[]) {
      if (MUTED[muted] === 'all') continue
      if (m.mentions.includes(id)) hub.notify([id], { key: `chat:${c.id}`, kind: 'ping', by: from.id, what, text: said, go })
      else {
        if (thing) hub.notify([id], { key: `invite:${thing.kind}:${(thing as any)[thing.kind]}`, kind: 'invite', by: from.id, what: thing.title, text: NOUN[thing.kind].replace(/^./, l => l.toUpperCase()), go }, false)
        if (c.type === 'dm' && MUTED[muted] === 'no') hub.push([id], { title: from.displayName, body: text, tag: `chat:${c.id}`, go, ...(from.avatar && { icon: from.avatar }) })
      }
    }
  }
  /** A message that can still be changed, in a chat this person can write in. */
  function changing(req: { params: any; user: { id: number } }) {
    const c = membership(idOf(req.params.id), req.user.id), row = messageIn(c.id, idOf(req.params.message)), members = memberIds(db, c.id)
    if (!row) throw new HttpError(404, 'That message is gone.')
    requireWritable(c, req.user.id, members)
    const tell = () => hub.send(members, { t: 'message-changed', message: toMessages(db, [messageIn(c.id, row.id)])[0] })
    return { c, row, members, tell }
  }
  r.patch('/conversations/:id/messages/:message', (req, res) => {
    const { c, row, members } = changing(req), me = req.user.id
    if (row.user_id !== me) throw new HttpError(403, 'You can only edit your own messages.')
    if (row.outside) throw new HttpError(400, 'You wrote this on Discord. Edit it there, and it changes here too.')
    const { body } = parse(z.object({ body: words }), req.body)
    if (!body && !row.attachment) throw new HttpError(400, 'Write something, or delete the message instead.')
    limitMessages(String(me))
    if (body !== row.body) hub.rewrote(reword(c, row, members, body))
    res.status(204).end()
  })
  function reword(c: any, row: any, members: number[], body: string) {
    const to = pings(c, body, row.user_id, members, !!row.everyone)
    db.prepare('UPDATE messages SET body = ?, mentions = ?, everyone = ?, edited = ? WHERE id = ?').run(body, to.ids, to.everyone, Date.now(), row.id)
    const [message] = toMessages(db, [messageIn(c.id, row.id)])
    hub.send(members, { t: 'message-changed', message })
    return message
  }
  hub.rewrite = (id, body) => {
    const row = db.prepare('SELECT * FROM messages WHERE id = ?').get(id) as any
    if (row && row.body !== body) reword(db.prepare('SELECT * FROM conversations WHERE id = ?').get(row.conversation_id), row, memberIds(db, row.conversation_id), body)
  }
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
    const { q, what, before } = parse(z.object({ q: z.string().trim().max(100).default(''), what: z.enum(['all', 'media', 'links', 'pictures', 'videos', 'gifs']).default('all'), before: z.coerce.number().int().positive().default(Number.MAX_SAFE_INTEGER) }), req.query)
    if (!q && what === 'all') return void res.json([])
    limitFinds(String(req.user.id))
    const kind = { all: '1', media: "json_extract(attachment, '$.kind') IN ('image', 'video', 'gif', 'art', 'stack')", links: "(body LIKE '%http://%' OR body LIKE '%https://%')", pictures: "json_extract(attachment, '$.kind') IN ('image', 'art', 'stack')", gifs: "json_extract(attachment, '$.kind') = 'gif'",
      // Also among several, and works from sites that move. Quotes inside of titles are escaped, so these only find real fields.
      videos: "json_extract(attachment, '$.kind') IN ('video', 'art', 'stack') AND (attachment LIKE '%\"kind\":\"video\"%' OR attachment LIKE '%\"video\":\"http%')" }[what]
    const word = q ? "(holds(body, ?3) OR holds(json_extract(attachment, '$.title'), ?3) OR holds(json_extract(attachment, '$.options'), ?3))" : '?3 = ?3'
    res.json(toMessages(db, db.prepare(`SELECT * FROM messages WHERE conversation_id = ?1 AND id < ?2 AND ${kind} AND ${word} ORDER BY id DESC LIMIT 40`).all(c.id, before, fold(q))))
  })
  // For everyone, and for good. Your own, also in a chat you can't write in anymore, and any in a group you own.
  hub.unsay = (id, message, me) => {
    const c = membership(id, me), row = messageIn(c.id, message)
    if (!row) return
    if (row.user_id !== me && (c.type === 'dm' || ownerOf(c) !== me)) throw new HttpError(403, 'You can only delete your own messages.')
    erase(row)
  }
  hub.erase = id => { const row = db.prepare('SELECT * FROM messages WHERE id = ?').get(id); if (row) erase(row) }
  function erase(row: any) {
    hub.erasing(row.id)
    tx(db, () => {
      db.prepare('DELETE FROM messages WHERE id = ?').run(row.id)
      db.prepare('UPDATE messages SET reply_to = NULL WHERE reply_to = ?').run(row.id)
    })
    const a = row.attachment && JSON.parse(row.attachment) as Attachment
    for (const f of filesOf(a)) files.release(f)
    hub.send(memberIds(db, row.conversation_id), { t: 'message-gone', conversationId: row.conversation_id, messageId: row.id })
    // The bell shouldn't keep what it said.
    for (const id of JSON.parse(row.mentions ?? '[]')) hub.unnotify(id, `chat:${row.conversation_id}`)
  }
  r.delete('/conversations/:id/messages/:message', (req, res) => { hub.unsay(idOf(req.params.id), idOf(req.params.message), req.user.id); res.status(204).end() })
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
    hub.noticed(req.user.id, `chat:${c.id}`); hub.noticed(req.user.id, `group:${c.id}`)
    hub.send([req.user.id], { t: 'read', conversationId: c.id })
    res.status(204).end()
  })
  return r
}
