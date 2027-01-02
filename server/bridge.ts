/**
 * Linked chats: a group here and a channel on a Discord server show the same messages. Admins set them up.
 * What's written here goes out through a webhook, under the name of whoever wrote it. What's written there comes over the bot's connection (gateway.ts),
 * and after a pause everything missed is fetched. In the channel, a message says so when it's linked. In the group, it stands above the messages.
 */
import { openAsBlob, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Router } from 'express'
import { z } from 'zod'
import { tx, type DB } from './db.ts'
import type { files } from './files.ts'
import { avatarOf, linkedUser, loadMedia, mediaOf, nameOf, wordsOf } from './fromdiscord.ts'
import { faces } from './faces.ts'
import { Refused, type Line } from './gateway.ts'
import { HttpError, parse } from './http.ts'
import { memberIds, type Hub } from './hub.ts'
import { idOf } from './joint.ts'
import { stacked } from './stack.ts'
import { elsewhere } from './users.ts'
import type { Attachment, DiscordView, Linked, Message, Piece, User } from '../shared/types.ts'

/** Seeing the channel, writing, links, files, what was written before, webhooks. */
const RIGHTS = 2 ** 10 + 2 ** 11 + 2 ** 14 + 2 ** 15 + 2 ** 16 + 2 ** 29
/** Whether the application may read messages: for large bots, and for all others. */
const READS = 1 << 18, READS_LIMITED = 1 << 19
/** What a webhook may upload. */
const LIMIT = 10 * 1024 * 1024 - 64 * 1024
const TEXT = new Set([0, 5])
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'video/quicktime': 'mov', 'video/x-matroska': 'mkv' }
const icon = `data:image/png;base64,${readFileSync(join(import.meta.dirname, 'voidsync.png')).toString('base64')}`
interface Row { conversation_id: number; channel: string; name: string; guild: string; guild_name: string; hook: string; hook_token: string; nsfw: number; last: string | null; trouble: string | null }
interface Channel { id: string; name: string; nsfw: boolean }

export function bridge(db: DB, hub: Hub, line: Line, uploads: Pick<ReturnType<typeof files>, 'bring' | 'claim' | 'pathOf'>, load: typeof fetch = fetch) {
  db.exec(`CREATE TABLE IF NOT EXISTS discord_links (
    conversation_id INTEGER PRIMARY KEY REFERENCES conversations(id) ON DELETE CASCADE,
    channel TEXT NOT NULL UNIQUE, name TEXT NOT NULL, guild TEXT NOT NULL, guild_name TEXT NOT NULL,
    hook TEXT NOT NULL, hook_token TEXT NOT NULL, nsfw INTEGER NOT NULL, last TEXT, trouble TEXT);
    -- Which message here is which there. Those that came from Discord have no \`hook\`.
    CREATE TABLE IF NOT EXISTS discord_twins (discord TEXT PRIMARY KEY, message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE, hook INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS discord_twins_message ON discord_twins(message_id);`)
  const r = Router(), pictures = faces(db, line, uploads.pathOf), all = () => db.prepare('SELECT * FROM discord_links').all() as unknown as Row[]
  const byChat = (id: number) => db.prepare('SELECT * FROM discord_links WHERE conversation_id = ?').get(id) as unknown as Row | undefined
  const byChannel = (id: string) => db.prepare('SELECT * FROM discord_links WHERE channel = ?').get(id) as unknown as Row | undefined
  const twin = (discord: string) => (db.prepare('SELECT message_id id FROM discord_twins WHERE discord = ?').get(discord) as any)?.id as number | undefined
  const twins = (message: number) => db.prepare('SELECT discord, hook FROM discord_twins WHERE message_id = ? ORDER BY rowid').all(message) as unknown as { discord: string; hook: number }[]
  const tell = (chat: number) => { hub.send(memberIds(db, chat), { t: 'social', only: 'chats' }); admins() }
  const admins = () => hub.send((db.prepare('SELECT id FROM users WHERE admin = 1').all() as any[]).map(a => a.id), { t: 'admin' })
  const shown = (l: Row): Linked => { const trouble = l.trouble ?? (line.refused ? CANT_READ : null); return { channel: l.name, server: l.guild_name, ...(trouble && { trouble }) } }
  hub.linked = id => { const l = byChat(id); return l && shown(l) }
  const CANT_READ = 'Discord doesn’t let the bot read messages. Turn on “Message Content Intent” on the Bot page of your Discord application, then link the channel again.'

  /** One thing at a time for each chat, so everything arrives in order. */
  const lanes = new Map<number, Promise<void>>()
  function next(chat: number, job: () => Promise<void>) {
    const now = (lanes.get(chat) ?? Promise.resolve()).then(job).catch(e => { if (!(e instanceof HttpError)) console.error('[Discord] Linked chat:', e) }).finally(() => { if (lanes.get(chat) === now) lanes.delete(chat) })
    lanes.set(chat, now)
  }
  function trouble(l: Row, text: string | null) {
    if (byChat(l.conversation_id)?.trouble === text) return
    if (db.prepare('UPDATE discord_links SET trouble = ? WHERE conversation_id = ?').run(text, l.conversation_id).changes) tell(l.conversation_id)
  }

  /* ---------- From here to Discord ---------- */

  const plain = (s: string) => s.replace(/[\\*_~`|<>[\]()#]/g, '\\$&')
  /** Up to 80 characters in all. Discord doesn't take these words in names. */
  const signed = (u: Pick<User, 'displayName'>) => `${u.displayName.replace(/discord/gi, w => `${w.slice(0, 3)} ${w.slice(3)}`).replace(/clyde/gi, w => `${w.slice(0, 2)} ${w.slice(2)}`).slice(0, 69).trim() || 'Someone'} - VoidSync`
  /** Emotes count as their names here, but not there. */
  function pieces(text: string): string[] {
    const out: string[] = []
    while (text.length > 2000) { const line = text.lastIndexOf('\n', 2000), cut = line > 1000 ? line : text.lastIndexOf(' ', 2000), at = cut > 1000 ? cut : 2000; out.push(text.slice(0, at)); text = text.slice(at).trimStart() }
    return [...out, text]
  }
  /** The whole message this one answers, in small print, with a link to it. */
  function quoteOf(l: Row, m: Message): string {
    if (!m.reply) return ''
    const { id, outside, userId, body, kind } = m.reply, to = twins(id)[0], name = plain(outside?.name ?? (db.prepare('SELECT display_name FROM users WHERE id = ?').get(userId) as any)?.display_name ?? 'someone')
    // Addresses stay as they are, only without another preview. Every line needs its own mark, so long ones are split well below what fits into one message.
    const lines = (body.trim() || (kind === 'image' ? 'a picture' : kind === 'video' ? 'a video' : 'a message')).split(/\n+/).flatMap(t => t.match(/\S.{0,600}(?=\s|$)|\S{1,600}/g) ?? [])
      .map(t => t.split(/(https?:\/\/[^\s<>]+)/).map((x, i) => (i % 2 ? `<${x}>` : plain(x))).join(''))
    return [`Reply to ${to ? `[${name}](<https://discord.com/channels/${l.guild}/${l.channel}/${to.discord}>)` : name}: ${lines[0]}`, ...lines.slice(1)].map(t => `-# ${t}`).join('\n')
  }
  /** Explicit things only go to channels for adults, and are covered there. */
  async function carried(a: Attachment | null, nsfw: boolean) {
    const words: string[] = [], added: { blob: Blob; name: string }[] = []
    let room = LIMIT
    const one = async (p: Piece | Extract<Attachment, { kind: 'sticker' | 'gif' }>) => {
      const covered = 'explicit' in p && !!p.explicit, what = p.kind === 'video' ? 'video' : 'picture'
      if (covered && !nsfw) return void words.push(`-# (explicit ${what}, only shown in VoidSync)`)
      const id = p.src.match(/^\/api\/files\/([0-9a-f]{32})$/)?.[1], address = p.kind === 'art' ? p.link : p.src
      if (!id) return void (/^https:\/\//.test(address) && words.push(covered ? `|| ${address} ||` : address))
      const f = db.prepare('SELECT type, size FROM files WHERE id = ?').get(id) as any
      if (!f) return
      if (f.size > room) return void words.push(`-# (${what}, too large for Discord)`)
      room -= f.size
      added.push({ blob: await openAsBlob(uploads.pathOf(id), { type: f.type }), name: `${covered ? 'SPOILER_' : ''}voidsync-${added.length + 1}.${EXT[f.type] ?? f.type.split('/')[1]}` })
    }
    if (!a) return { words, added }
    if (a.kind === 'stack') for (const p of a.items) await one(p)
    else if (a.kind === 'image' || a.kind === 'video' || a.kind === 'art' || a.kind === 'sticker' || a.kind === 'gif') await one(a)
    else if (a.kind === 'poll') words.push(`**${plain(a.title)}**`, ...a.options.map(o => `- ${plain(o)}`), '-# (poll in VoidSync)')
    else if (a.kind === 'focus') words.push('-# (invitation to focus in VoidSync)')
    // Never the code, which would let anyone in.
    else words.push(`-# (invitation in VoidSync: ${plain(a.title)})`)
    return { words, added }
  }
  /** Tries again when Discord can't be reached. `null` if there's no point. */
  async function deliver(l: Row, method: string, path: string, body?: unknown) {
    for (let n = 0; ; n++) try {
      const said = await line.ask(method, `/webhooks/${l.hook}/${l.hook_token}${path}`, body)
      trouble(l, null)
      return said
    } catch (e) {
      const lost = e instanceof Refused && e.final
      if (lost && (e.code === 10015 || e.code === 10003 || e.code === 50027)) { trouble(l, 'The connection to this channel was removed on Discord. An admin can link it again.'); return null }
      if (lost || n >= 3) return null
      await new Promise(done => setTimeout(done, 2000 * 4 ** n).unref())
    }
  }
  hub.wrote = (chat, m, from) => { if (byChat(chat)) next(chat, () => send(chat, m, from)) }
  async function send(chat: number, m: Message, from: User) {
    const l = byChat(chat)
    if (!l || !db.prepare('SELECT 1 FROM messages WHERE id = ?').get(m.id)) return
    const { words, added } = await carried(m.attachment, !!l.nsfw)
    const avatar_url = await pictures.of(from)
    const parts = pieces([quoteOf(l, m), m.body, ...words].filter(Boolean).join('\n'))
    for (const [i, content] of parts.entries()) {
      const payload = { content, username: signed(from), ...(avatar_url && { avatar_url }), allowed_mentions: { parse: [] } }, files = i === parts.length - 1 ? added : []
      let body: unknown = payload
      if (files.length) {
        const form = new FormData()
        form.set('payload_json', JSON.stringify({ ...payload, attachments: files.map((f, id) => ({ id, filename: f.name })) }))
        files.forEach((f, n) => form.set(`files[${n}]`, f.blob, f.name))
        body = form
      } else if (!content) continue
      const said = await deliver(l, 'POST', '?wait=true', body)
      if (!said?.id) return
      // Deleted here in the meantime.
      if (!db.prepare('SELECT 1 FROM messages WHERE id = ?').get(m.id)) { await deliver(l, 'DELETE', `/messages/${said.id}`); return }
      db.prepare('INSERT OR IGNORE INTO discord_twins VALUES (?, ?, 1)').run(said.id, m.id)
    }
  }
  hub.rewrote = m => next(m.conversationId, async () => {
    const l = byChat(m.conversationId), [first, ...more] = twins(m.id).filter(t => t.hook)
    if (!l || !first) return
    // Long ones stay in as many parts as they were sent in.
    const { words } = await carried(m.attachment, !!l.nsfw), parts = pieces([quoteOf(l, m), m.body, ...words].filter(Boolean).join('\n'))
    for (const [i, t] of [first, ...more].entries()) await deliver(l, 'PATCH', `/messages/${t.discord}`, { content: parts[i] ?? '…', allowed_mentions: { parse: [] } })
  })
  hub.erasing = id => {
    const there = twins(id).filter(t => t.hook), chat = (db.prepare('SELECT conversation_id id FROM messages WHERE id = ?').get(id) as any)?.id, l = byChat(chat)
    if (l && there.length) next(chat, async () => { for (const t of there) await deliver(l, 'DELETE', `/messages/${t.discord}`) })
  }

  /* ---------- From Discord to here ---------- */

  /** IDs count up with time. */
  const later = (a: string, b: string | null) => !b || BigInt(a) > BigInt(b)
  async function take(d: any) {
    const l = byChannel(d.channel_id)
    if (!l || twin(d.id) !== undefined || !later(d.id, l.last)) return
    const seen = () => { if (later(d.id, byChannel(l.channel)?.last ?? null)) db.prepare('UPDATE discord_links SET last = ? WHERE channel = ?').run(d.id, l.channel) }
    // Bots and webhooks stay out, our own among them. So do “joined the server” and the like.
    if (d.author?.bot || d.webhook_id || ![0, 19].includes(d.type ?? 0)) return void seen()
    const names = (id: string) => { const u = linkedUser(db, id); return u && memberIds(db, l.conversation_id).includes(u.id) ? u.username as string : undefined }
    const known = linkedUser(db, d.author.id), userId = known && !known.locked && memberIds(db, l.conversation_id).includes(known.id) ? known.id as number : null
    const body = wordsOf(d, names), media = mediaOf(d), owner = userId ?? elsewhere(db)
    const got = await loadMedia(media, uploads, { user: owner, conversation: l.conversation_id }, load)
    // Unlinked while a video was loading.
    if (!byChannel(l.channel) || twin(d.id) !== undefined) return
    const missing = media.length - got.length, text = [body, missing > 0 && `(${missing === 1 ? 'a file' : `${missing} files`} only on Discord)`].filter(Boolean).join('\n')
    if (!text && !got.length) return void seen()
    const mark = (covered: boolean) => ((l.nsfw || covered) && { explicit: true })
    const attachment = !got.length ? null : tx(db, () => got.length > 1 ? stacked(got.map(g => ({ file: g.id, ...mark(g.media.covered) })), f => uploads.claim(f, owner, l.conversation_id)) : { ...uploads.claim(got[0].id, owner, l.conversation_id), ...mark(got[0].media.covered) } as Attachment)
    const m = hub.bring(l.conversation_id, { userId, outside: { name: nameOf({ ...d.author, global_name: d.member?.nick || d.author.global_name }), avatar: avatarOf(d.author) }, body: text, attachment, replyTo: d.message_reference?.message_id && twin(d.message_reference.message_id) })
    if (m) db.prepare('INSERT OR IGNORE INTO discord_twins VALUES (?, ?, 0)').run(d.id, m.id)
    seen()
  }
  /** What was written while the connection was gone. */
  async function catchUp(chat: number) {
    for (let page = 0; page < 5; page++) {
      const l = byChat(chat)
      if (!l?.last) return
      let list: any[]
      try { list = await line.ask('GET', `/channels/${l.channel}/messages?after=${l.last}&limit=100`) } catch (e) {
        if (e instanceof Refused && [10003, 50001, 50013].includes(e.code)) trouble(l, 'The bot can’t see this channel anymore. Let it in on Discord, then link the channel again.')
        return
      }
      for (const d of list.sort((a, b) => (later(a.id, b.id) ? 1 : -1))) await take({ ...d, channel_id: l.channel })
      if (list.length < 100) return
    }
  }

  /** For people without a picture, VoidSync's own stands in. Some connections have none, and then show Discord's logo. */
  async function dressed(l: Row) {
    const path = `/webhooks/${l.hook}/${l.hook_token}`
    try { if ((await line.ask('GET', path))?.avatar === null) await line.ask('PATCH', path, { avatar: icon }) } catch { /* messages get through all the same */ }
  }
  const servers = new Map<string, { name: string; channels: Map<string, Channel> }>()
  const asChannel = (c: any): Channel => ({ id: String(c.id), name: String(c.name).slice(0, 100), nsfw: !!c.nsfw })
  line.listen((type, d) => {
    if (type === 'READY') {
      const now = new Set(d.guilds.map((g: any) => g.id))
      for (const id of servers.keys()) if (!now.has(id)) servers.delete(id)
      for (const l of all()) next(l.conversation_id, () => catchUp(l.conversation_id))
      void pictures.sweep()
      for (const l of all()) void dressed(l)
      admins()
    } else if (type === 'REFUSED') for (const l of all()) tell(l.conversation_id)
    else if (type === 'GUILD_CREATE') {
      servers.set(d.id, { name: String(d.name).slice(0, 100), channels: new Map((d.channels ?? []).filter((c: any) => TEXT.has(c.type)).map((c: any) => [String(c.id), asChannel(c)])) })
      for (const l of all().filter(l => l.guild === d.id)) moved(l, servers.get(d.id)!.channels.get(l.channel))
      admins()
    } else if (type === 'GUILD_DELETE' && !d.unavailable) {
      servers.delete(d.id)
      for (const l of all().filter(l => l.guild === d.id)) trouble(l, 'The bot was removed from this Discord server.')
      admins()
    } else if (type === 'CHANNEL_CREATE' || type === 'CHANNEL_UPDATE') {
      if (TEXT.has(d.type)) servers.get(d.guild_id)?.channels.set(String(d.id), asChannel(d))
      const l = byChannel(String(d.id))
      if (l) moved(l, asChannel(d))
    } else if (type === 'CHANNEL_DELETE') {
      servers.get(d.guild_id)?.channels.delete(String(d.id))
      const l = byChannel(String(d.id))
      if (l) trouble(l, 'This channel was deleted on Discord.')
    } else if (type === 'MESSAGE_CREATE') { const l = byChannel(d.channel_id); if (l) next(l.conversation_id, () => take(d)) }
    else if (type === 'MESSAGE_UPDATE') {
      const l = byChannel(d.channel_id)
      // Also comes when Discord adds a preview to a link.
      if (l && d.edited_timestamp && !d.author?.bot && !d.webhook_id && typeof d.content === 'string') next(l.conversation_id, async () => {
        const row = db.prepare('SELECT m.id FROM discord_twins t JOIN messages m ON m.id = t.message_id WHERE t.discord = ? AND t.hook = 0').get(d.id) as any
        if (row) hub.rewrite(row.id, wordsOf(d, id => linkedUser(db, id)?.username))
      })
    } else if (type === 'MESSAGE_DELETE' || type === 'MESSAGE_DELETE_BULK') {
      const l = byChannel(d.channel_id)
      if (l) next(l.conversation_id, async () => {
        for (const id of d.ids ?? [d.id]) { const row = db.prepare('SELECT message_id id FROM discord_twins WHERE discord = ? AND hook = 0').get(id) as any; if (row) hub.erase(row.id) }
      })
    }
  })
  /** A new name, or now only for adults. */
  function moved(l: Row, c?: Channel) {
    if (c && (c.name !== l.name || +c.nsfw !== l.nsfw)) { db.prepare('UPDATE discord_links SET name = ?, nsfw = ? WHERE channel = ?').run(c.name, +c.nsfw, l.channel); tell(l.conversation_id) }
  }

  /* ---------- Linking ---------- */

  const invite = () => line.app && `https://discord.com/oauth2/authorize?${new URLSearchParams({ client_id: line.app, scope: 'bot applications.commands', permissions: String(RIGHTS) })}`
  /** Set by discordmenu.ts. */
  const more = { open: (): boolean | null => null }
  const guard = (req: any) => { if (!req.user.admin) throw new HttpError(403, 'Only admins can do this.') }
  r.get('/admin/discord', (req, res) => {
    guard(req)
    const links = all()
    res.json({
      on: line.on, connected: !!line.app, invite: invite(), open: more.open(),
      servers: [...servers].map(([id, s]) => ({ id, name: s.name, channels: [...s.channels.values()].map(c => ({ id: c.id, name: c.name, taken: links.some(l => l.channel === c.id) })).sort((a, b) => a.name.localeCompare(b.name)) })).sort((a, b) => a.name.localeCompare(b.name)),
      links: links.map(l => ({ chat: l.conversation_id, name: (db.prepare('SELECT name FROM conversations WHERE id = ?').get(l.conversation_id) as any).name, people: memberIds(db, l.conversation_id).length, ...shown(l) })),
    } satisfies DiscordView)
  })
  /** Reading what people write has to be turned on in the application's settings. The bot may do that itself. */
  async function mayRead() {
    const app = await line.ask('GET', '/applications/@me'), flags = Number(app?.flags) || 0
    if (flags & (READS | READS_LIMITED)) return
    // Of all the flags, only this kind can be changed.
    await line.ask('PATCH', '/applications/@me', { flags: flags | READS_LIMITED }).catch(() => { throw new HttpError(400, CANT_READ) })
  }
  const linking = new Set<number>()
  r.put('/conversations/:id/discord', async (req, res) => {
    guard(req)
    const id = idOf(req.params.id), { channel } = parse(z.object({ channel: z.string().regex(/^\d{5,25}$/) }), req.body), chat = db.prepare('SELECT * FROM conversations WHERE id = ?').get(id) as any
    if (!chat || !memberIds(db, id).includes(req.user.id)) throw new HttpError(404, 'That chat doesn’t exist, or you’re not in it.')
    if (chat.type !== 'group') throw new HttpError(400, 'Only groups can be linked with Discord.')
    const [guild, server] = [...servers].find(([, s]) => s.channels.has(channel)) ?? [], c = server?.channels.get(channel)
    if (!guild || !server || !c) throw new HttpError(404, 'The bot can’t see this channel.')
    const other = byChannel(channel)
    if (other && other.conversation_id !== id) throw new HttpError(409, 'This channel is linked with another group already.')
    if (linking.has(id)) throw new HttpError(409, 'It’s being linked right now.')
    linking.add(id)
    try {
      await mayRead()
      let hook: any
      try { hook = await line.ask('POST', `/channels/${channel}/webhooks`, { name: 'VoidSync', avatar: icon }) } catch (e) {
        if (!(e instanceof Refused)) throw e
        throw new HttpError(400, e.code === 30007 ? 'This channel has as many webhooks as Discord allows. Delete one in its settings under Integrations.' : e.code === 50013 || e.code === 50001 ? 'The bot isn’t allowed to do this here. Invite it again, which gives it what it needs, and let it see this channel.' : e.message)
      }
      const old = byChat(id)
      if (old) await cut(old)
      const said = await line.ask('POST', `/webhooks/${hook.id}/${hook.token}?wait=true`, { allowed_mentions: { parse: [] }, content: `This channel is now linked with the group **${plain(chat.name)}** in VoidSync, a chat app someone here runs. Everyone in that group sees what’s written here from now on, and what they write shows up here. VoidSync keeps a copy of these messages and pictures.` }).catch(() => null)
      db.prepare('INSERT INTO discord_links VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)').run(id, channel, c.name, guild, server.name, String(hook.id), String(hook.token), +c.nsfw, said?.id ?? String(hook.id))
    } finally { linking.delete(id) }
    line.read(true)
    tell(id)
    res.status(204).end()
  })
  async function cut(l: Row, bye = false) {
    db.prepare('DELETE FROM discord_links WHERE conversation_id = ?').run(l.conversation_id)
    if (bye) await line.ask('POST', `/webhooks/${l.hook}/${l.hook_token}`, { content: 'This channel is no longer linked with VoidSync.' }).catch(() => {})
    await line.ask('DELETE', `/webhooks/${l.hook}/${l.hook_token}`).catch(() => {})
  }
  // Also for the group's owner, admin or not. It's their group.
  r.delete('/conversations/:id/discord', async (req, res) => {
    const l = byChat(idOf(req.params.id)), chat = l && db.prepare('SELECT owner_id FROM conversations WHERE id = ?').get(l.conversation_id) as any
    if (!l || (!req.user.admin && !memberIds(db, l.conversation_id).includes(req.user.id))) throw new HttpError(404, 'This chat isn’t linked.')
    if (!req.user.admin && chat.owner_id !== req.user.id) throw new HttpError(403, 'Only the group’s owner and admins can do this.')
    await cut(l, true)
    if (!all().length) line.read(false)
    tell(l.conversation_id)
    res.status(204).end()
  })
  if (all().length) line.read(true)
  return { router: r, more, idle: () => Promise.all(lanes.values()) }
}
