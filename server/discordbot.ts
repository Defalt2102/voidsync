/**
 * The Discord Bot Connection block: posts a picture from a folder of the collection to a Discord channel, now and then.
 * Which folder is written in the arrow from the collection block, as `folder` (see shared/bots.ts), so removing the arrow or a block stops it.
 * Tokens stay on this server. Browsers only hear whether there is one.
 */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Router } from 'express'
import { z } from 'zod'
import { boardOfBlock, linksTo } from '../shared/bots.ts'
import type { Art, Block, Bot, SiteArt } from '../shared/types.ts'
import { YOUNG } from '../sources/gelbooru.ts'
import { MINORS } from '../sources/pixiv.ts'
import type { DB } from './db.ts'
import { svg } from './demo.ts'
import { HttpError, parse } from './http.ts'
import type { Hub } from './hub.ts'
import { danbooruImage, gelbooruImage, pinterestImage, pixivImage } from './image.ts'
import { jointPeople } from './joint.ts'

const API = 'https://discord.com/api/v10'
const MINUTE = 60_000, DAY = 24 * 60 * MINUTE
/** What a bot may upload to a server without boosts. */
const LIMIT = 10 * 1024 * 1024 - 64 * 1024
/** Seeing the channel, writing, embeds, files. */
const RIGHTS = (1 << 10) | (1 << 11) | (1 << 14) | (1 << 15)
/** VoidSync's violet, as in the dark theme. */
const VIOLET = 0xb688fe
const SITES = { danbooru: 'Danbooru', gelbooru: 'Gelbooru', pixiv: 'Pixiv', pinterest: 'Pinterest' } as const
const icon = new Blob([readFileSync(join(import.meta.dirname, 'voidsync.png'))], { type: 'image/png' })

/** `final`: trying again wouldn't help. `wait`: Discord said for how long. */
class Trouble extends HttpError {
  final: boolean
  wait?: number
  constructor(message: string, final = false, wait?: number) { super(final ? 400 : 502, message); this.final = final; this.wait = wait }
}
const said: Record<number, string> = {
  10003: 'Discord doesn’t know this channel. Check the channel ID.',
  50001: 'The bot can’t see this channel. Invite it to your Discord server, and let it see the channel.',
  50013: 'The bot isn’t allowed to post here. In this channel, it needs to send messages, embed links and attach files.',
  50008: 'Nobody can write in this channel. Pick a text channel.',
}

interface Row { user_id: number; block: string; token: string | null; app: string | null; bot: string | null; channel: string | null; channel_name: string | null; guild: string | null; every: number; sort: Bot['order']; again: number; running: number; last: number | null; next: number | null; trying: string | null; sent: number; post: string | null; error: string | null; gone: number | null }

export function discordBots(db: DB, hub: Hub, o: { /** The bot emotes come from. */ token?: string; demo?: boolean; api?: string }) {
  const r = Router(), base = o.api ?? API
  const find = (me: number, block: string) => db.prepare('SELECT * FROM discord_bots WHERE user_id = ? AND block = ?').get(me, block) as unknown as Row | undefined
  const set = (b: Pick<Row, 'user_id' | 'block'>, now: Partial<Row>) => {
    const keys = Object.keys(now) as (keyof Row)[]
    db.prepare(`UPDATE discord_bots SET ${keys.map(k => `${k} = ?`).join(', ')} WHERE user_id = ? AND block = ?`).run(...keys.map(k => now[k] as string | number | null), b.user_id, b.block)
  }

  /* ---------- What it posts from ---------- */

  const blocksOf = (me: number) => {
    const boards = new Set((db.prepare('SELECT id FROM boards WHERE user_id = ?').all(me) as any[]).map(b => b.id as string))
    // What was on a deleted board is shown on the first one.
    return (db.prepare('SELECT data FROM blocks WHERE user_id = ?').all(me) as any[]).map(b => JSON.parse(b.data) as Block).map(b => ({ ...b, board: boards.has(boardOfBlock(b)) ? boardOfBlock(b) : 'main' }))
  }
  /** Young characters are only ever fine in general pictures, as in the feeds. */
  const fine = (a: Art) => a.explicit === false || !a.tags.some(t => (a.source === 'pixiv' ? MINORS.test(t) : YOUNG.has(t)))
  /** Oldest first. Null for a folder that's gone. */
  function artsIn(me: number, folder: Bot['links'][number]['folder']): { name: string; arts: SiteArt[] } | null {
    const read = (rows: unknown[]) => (rows as any[]).map(x => JSON.parse(x.data) as Art).filter((a): a is SiteArt => a.source !== 'own' && fine(a))
    if (folder === 'all') return { name: 'Everything', arts: read(db.prepare('SELECT data FROM saves WHERE user_id = ? ORDER BY created, rowid').all(me)) }
    if (folder === 'none') return { name: 'Unsorted', arts: read(db.prepare('SELECT data FROM saves WHERE user_id = ? AND folder IS NULL ORDER BY created, rowid').all(me)) }
    if (typeof folder === 'number') {
      const f = db.prepare('SELECT name FROM folders WHERE id = ? AND user_id = ?').get(folder, me) as any
      return f ? { name: f.name, arts: read(db.prepare('SELECT data FROM saves WHERE user_id = ? AND folder = ? ORDER BY created, rowid').all(me, folder)) } : null
    }
    const id = folder ? +folder.slice(1) : 0, f = id && jointPeople(db, 'album', id).includes(me) ? db.prepare('SELECT name FROM albums WHERE id = ?').get(id) as any : null
    return f ? { name: f.name, arts: read(db.prepare('SELECT data FROM album_arts WHERE album_id = ? ORDER BY created, rowid').all(id)) } : null
  }
  function pool(b: Row, blocks = blocksOf(b.user_id)) {
    const arts = new Map<string, SiteArt>(), links = linksTo(b.block, blocks).map(l => {
      const f = artsIn(b.user_id, l.folder)
      for (const a of f?.arts ?? []) arts.set(a.key, a)
      return { ...l, name: f?.name ?? null, count: f?.arts.length ?? 0 }
    })
    const done = new Set((db.prepare('SELECT key FROM discord_posts WHERE user_id = ? AND block = ?').all(b.user_id, b.block) as any[]).map(p => p.key as string))
    return { links, here: blocks.some(x => x.id === b.block && x.type === 'bot'), arts: [...arts.values()], left: [...arts.values()].filter(a => !done.has(a.key)) }
  }

  /* ---------- What browsers see ---------- */

  const view = (b: Row, { links, arts, left }: ReturnType<typeof pool>): Bot => ({
    block: b.block, bot: b.bot, ownToken: !!b.token, channel: b.channel, channelName: b.channel_name, server: b.guild,
    invite: b.app && `https://discord.com/oauth2/authorize?${new URLSearchParams({ client_id: b.app, scope: 'bot', permissions: String(RIGHTS) })}`,
    every: b.every, order: b.sort, again: !!b.again, running: !!b.running, busy: busy.has(id(b)), last: b.last, next: b.next, error: b.error, post: b.post ? JSON.parse(b.post) : null,
    links, total: arts.length, left: left.length,
  })
  const id = (b: Pick<Row, 'user_id' | 'block'>) => `${b.user_id} ${b.block}`, busy = new Set<string>(), told = new Map<number, string>()
  /** Decides when the next one is due, as folders fill up and arrows come and go. */
  function settle(b: Row, now = Date.now()) {
    const p = pool(b), can = p.left.length > 0 || (!!b.again && p.arts.length > 0), next = b.running && can ? b.next ?? Math.max(now, (b.last ?? 0) + b.every * MINUTE) : null
    const gone = p.here ? null : b.gone ?? now
    if (next !== b.next || gone !== b.gone) set(b, { next, gone })
    return view({ ...b, next }, p)
  }
  const all = (me: number) => (db.prepare('SELECT * FROM discord_bots WHERE user_id = ? ORDER BY rowid').all(me) as unknown as Row[]).map(b => settle(b))
  function tell(me: number) {
    const bots = all(me), now = JSON.stringify(bots)
    if (told.get(me) === now) return
    told.set(me, now)
    hub.send([me], { t: 'bots', bots })
  }

  /* ---------- Discord ---------- */

  async function ask(token: string, path: string, init: RequestInit = {}) {
    let res: Response, body: any
    try {
      res = await fetch(base + path, { ...init, redirect: 'error', signal: AbortSignal.timeout(init.body ? 60_000 : 12_000), headers: { ...init.headers, Authorization: `Bot ${token}`, 'User-Agent': 'DiscordBot (VoidSync, 1.0)' } })
      body = await res.json().catch(() => null)
    } catch { throw new Trouble('Can’t reach Discord right now.') }
    if (res.ok) return body
    if (res.status === 401) throw new Trouble('Discord doesn’t accept this bot token. Copy it again from the Bot page of your Discord application.', true)
    if (res.status === 429) throw new Trouble('Discord asks to slow down.', false, Math.ceil(Number(body?.retry_after) || 60) * 1000)
    console.warn(`[Discord] HTTP ${res.status} for the bot, code ${body?.code ?? 'none'}`)
    if (said[body?.code]) throw new Trouble(said[body.code], true)
    if (res.status === 413 || body?.code === 40005) throw new Trouble('This picture is too large for Discord.')
    if (res.status === 403 || res.status === 404) throw new Trouble(said[res.status === 403 ? 50001 : 10003], true)
    throw new Trouble(`Discord refused the request (HTTP ${res.status}).`)
  }
  const TEXT = new Set([0, 2, 5, 10, 11, 12, 13])
  async function channelOf(token: string, channel: string) {
    const c = await ask(token, `/channels/${channel}`)
    if (!c?.guild_id || !TEXT.has(c.type)) throw new Trouble('That isn’t a text channel. Right-click a text channel in Discord and copy its ID.', true)
    const g = await ask(token, `/guilds/${c.guild_id}`).catch(() => null)
    return { name: String(c.name ?? channel).slice(0, 120), guild: g?.name ? String(g.name).slice(0, 120) : null }
  }

  /** Links saved long ago point at the server's copy. */
  const original = (u: string) => { const m = u.match(/^\/api\/(?:(?:pixiv|danbooru|gelbooru)\/image|relay)\?u=(.+)$/); return m ? decodeURIComponent(m[1]) : u }
  const smaller = (u: string) => u.replace(/^(https:\/\/img\d\.gelbooru\.com\/)(?:samples\/(.+)\/sample_|images\/(.+)\/(?=\w{32}\.jpg$))/, '$1thumbnails/$2$3/thumbnail_')
  const load = { danbooru: danbooruImage, gelbooru: gelbooruImage, pixiv: pixivImage, pinterest: pinterestImage }
  /** The picture, or a smaller one if it's too large. Null if the site doesn't have it anymore. */
  async function pictureOf(a: SiteArt): Promise<Blob | null> {
    const demo = o.demo && a.full.match(/^\/api\/demo\/art\/(\d+)-(\d{2,4})x(\d{2,4})\.svg$/)
    if (demo) return new Blob([svg(demo[1], +demo[2], +demo[3])], { type: 'image/svg+xml' })
    let last: unknown = null
    for (const u of new Set([original(a.full), original(a.thumb), smaller(original(a.full))])) try {
      const { type, body } = await load[a.source](u), parts: Uint8Array<ArrayBuffer>[] = []
      let size = 0
      if (!type.startsWith('image/')) { await body.cancel(); continue }
      for await (const part of body) { size += part.length; if (size > LIMIT) break; parts.push(new Uint8Array(part)) }
      if (size && size <= LIMIT) return new Blob(parts, { type })
    } catch (e) { if (!(e instanceof HttpError && [400, 404].includes(e.status))) last = e }
    if (last) throw new Trouble(last instanceof HttpError ? last.message : `Can’t reach ${SITES[a.source]} right now.`)
    return null
  }

  const plain = (s: string) => s.replace(/[\\*_~`|<>[\]]/g, '\\$&')
  const artistUrl = (a: SiteArt) => (a.source === 'pixiv' ? /^\d+$/.test(a.artistKey) && `https://www.pixiv.net/users/${a.artistKey}`
    : a.artistKey && `https://${a.source === 'danbooru' ? 'danbooru.donmai.us/posts?' : 'gelbooru.com/index.php?page=post&s=list&'}tags=${encodeURIComponent(a.artistKey).replace(/[()]/g, c => (c === '(' ? '%28' : '%29'))}`)
  function message(a: SiteArt, picture: Blob, nonce: string) {
    const site = SITES[a.source], file = `voidsync-${a.key.replace(/\W+/g, '-')}.${({ 'image/jpeg': 'jpg', 'image/svg+xml': 'svg' } as Record<string, string>)[picture.type] ?? picture.type.slice(6)}`
    const artist = a.artist.trim().slice(0, 200), url = artistUrl(a), button = (label: string, url: string) => ({ type: 2, style: 5, label, url })
    const form = new FormData()
    form.set('payload_json', JSON.stringify({
      embeds: [{
        color: VIOLET, author: { name: 'VoidSync', icon_url: 'attachment://voidsync.png' },
        title: plain(a.title.trim() || 'Untitled').slice(0, 256), url: a.url,
        ...(artist && { description: `by ${url ? `**[${plain(artist)}](${url})**` : `**${plain(artist)}**`}` }),
        image: { url: `attachment://${file}` }, footer: { text: `From ${site}` },
      }],
      components: [{ type: 1, components: [button(`Open on ${site}`, a.url), ...(a.video ? [button('Watch the video', a.video)] : [])] }],
      attachments: [{ id: 0, filename: file, description: `${a.title} by ${a.artist}`.slice(0, 1000) }, { id: 1, filename: 'voidsync.png' }],
      allowed_mentions: { parse: [] }, nonce, enforce_nonce: true,
    }))
    form.set('files[0]', picture, file); form.set('files[1]', icon, 'voidsync.png')
    return form
  }

  /* ---------- Posting ---------- */

  async function post(b: Row) {
    const token = b.token ?? o.token, key = id(b), forget = db.prepare('DELETE FROM discord_posts WHERE user_id = ? AND block = ?')
    if (!token || !b.channel) throw new Trouble('Set the bot token and channel first.', true)
    if (busy.has(key)) throw new HttpError(409, 'It’s posting right now.')
    busy.add(key)
    // One posted by hand in between leaves the next one's time alone.
    const now = Date.now(), due = b.next && b.next > now ? b.next : (b.next && now - b.next < MINUTE ? b.next : now) + b.every * MINUTE
    tell(b.user_id)
    try {
      for (let i = 0; ; i++) {
        const { arts, left, links } = pool(b), before = b.post ? (JSON.parse(b.post) as Bot['post'])!.art.key : ''
        if (!links.length) throw new Trouble('Connect a collection first.', true)
        if (!arts.length) throw new Trouble('There’s nothing in this folder yet.')
        let from = left
        if (!from.length) {
          if (!b.again) throw new Trouble('Everything in this folder was posted.')
          forget.run(b.user_id, b.block)
          // Not the same one twice in a row.
          from = arts.length > 1 ? arts.filter(a => a.key !== before) : arts
        }
        // One that didn't get through goes first. Discord then recognises it, should it have arrived after all.
        const art = from.find(a => a.key === b.trying) ?? (b.sort === 'oldest' ? from[0] : from[Math.floor(Math.random() * from.length)])
        const mark = () => db.prepare('INSERT OR IGNORE INTO discord_posts VALUES (?, ?, ?)').run(b.user_id, b.block, art.key)
        set(b, { trying: (b.trying = art.key) })
        const picture = await pictureOf(art)
        // Deleted on its site. The next one takes its turn.
        if (!picture) { mark(); set(b, { trying: (b.trying = null) }); if (i < 9) continue; throw new Trouble(`${SITES[art.source]} doesn’t have the last ten pictures anymore.`) }
        const nonce = createHash('sha256').update(`${key} ${art.key} ${b.sent}`).digest('hex').slice(0, 24)
        await ask(token, `/channels/${b.channel}/messages`, { method: 'POST', body: message(art, picture, nonce) })
        mark()
        // Paused or changed meanwhile, so only what's new is written.
        const at = Date.now(), fresh = find(b.user_id, b.block)
        if (fresh) set(b, { last: at, next: fresh.running ? (fresh.next === b.next ? due : fresh.next) : null, trying: null, sent: b.sent + 1, post: JSON.stringify({ art, at }), error: null })
        return
      }
    } finally { busy.delete(key); tell(b.user_id) }
  }
  /** By itself. What goes wrong is written down, and tried again unless that's pointless. */
  async function turn(b: Row) {
    try { await post(b) } catch (e) {
      if (!(e instanceof HttpError)) console.error(e)
      else if (e.status === 409) return
      const t = e instanceof Trouble ? e : new Trouble('Something broke on our side.')
      if (find(b.user_id, b.block)?.running) set(b, { error: t.message, ...(t.final ? { running: 0, next: null } : { next: Date.now() + Math.max(t.wait ?? 0, 2 * MINUTE) }) })
      tell(b.user_id)
    }
  }
  function look() {
    const due = db.prepare('SELECT b.* FROM discord_bots b JOIN users u ON u.id = b.user_id WHERE b.running = 1 AND b.next <= ? AND u.admin = 1 AND u.locked = 0').all(Date.now()) as unknown as Row[]
    for (const b of due) if (!busy.has(id(b)) && settle(b).next !== null) void turn(b)
  }
  /** After an Undo, a removed block goes on as before. A day later, its token is deleted too. */
  function sweep() { db.prepare('DELETE FROM discord_bots WHERE gone < ?').run(Date.now() - DAY) }

  /* ---------- Requests ---------- */

  r.use('/admin/bots', (req, _res, next) => { if (!req.user.admin) throw new HttpError(403, 'Only admins can do this.'); next() })
  const mine = (me: number, block: string) => { const b = find(me, block); if (!b) throw new HttpError(404, 'Set the bot token and channel first.'); return b }
  r.get('/admin/bots', (req, res) => { res.json({ bots: all(req.user.id), shared: !!o.token }) })
  r.put('/admin/bots/:block', async (req, res) => {
    const me = req.user.id, { block } = req.params, now = Date.now()
    const p = parse(z.object({
      token: z.string().trim().transform(t => t.replace(/^Bot\s+/i, '')).pipe(z.string().regex(/^([\w-]{18,}\.[\w-]{4,}\.[\w-]{20,})?$/, 'That doesn’t look like a bot token. It’s on the Bot page of your Discord application, under Reset Token.').max(200)).optional(),
      // A link to the channel works too.
      channel: z.string().trim().max(200).transform(c => c.match(/(\d+)\/?$/)?.[1] ?? c).pipe(z.string().regex(/^\d{15,22}$/, 'A channel ID is a long number. In Discord, turn on developer mode, then right-click the channel and pick “Copy channel ID”.')).optional(),
      every: z.number().int().min(1, 'Once a minute is the most.').max(43_200, 'Once in 30 days is the least.').optional(),
      order: z.enum(['random', 'oldest']).optional(), again: z.boolean().optional(), running: z.boolean().optional(),
    }), req.body)
    if (!find(me, block)) {
      if (!blocksOf(me).some(b => b.id === block && b.type === 'bot')) throw new HttpError(404, 'That block doesn’t exist anymore.')
      db.prepare('INSERT OR IGNORE INTO discord_bots (user_id, block) VALUES (?, ?)').run(me, block)
    }
    const b = mine(me, block)
    if (p.token !== undefined || p.channel !== undefined) {
      const own = p.token === undefined ? b.token : p.token || null, token = own ?? o.token, channel = p.channel ?? b.channel
      if (!token) throw new HttpError(400, 'Paste a bot token first.')
      const app = await ask(token, '/applications/@me')
      // Kept even if the channel is wrong, so the bot can be invited.
      set(b, { token: own, app: /^\d+$/.test(app?.id) ? app.id : null, bot: String(app?.bot?.username ?? app?.name ?? 'Your bot').slice(0, 120) })
      if (channel) try {
        const c = await channelOf(token, channel)
        set(b, { channel, channel_name: c.name, guild: c.guild, error: null })
      } catch (e) { if ((e as Trouble).final && channel === b.channel) set(b, { running: 0, next: null, error: (e as Error).message }); tell(me); throw e }
    }
    const it = mine(me, block)
    if (p.running && !it.channel) throw new HttpError(400, 'Set the bot token and channel first.')
    const every = p.every ?? it.every
    set(it, { every, sort: p.order ?? it.sort, again: +(p.again ?? !!it.again),
      ...(p.every !== undefined && it.next && { next: Math.max(now, (it.last ?? now) + every * MINUTE) }),
      ...(p.running !== undefined && { running: +p.running, error: null, ...(!p.running || !it.running ? { next: null } : {}) }) })
    tell(me)
    if (p.running) look()
    res.status(204).end()
  })
  r.post('/admin/bots/:block/post', async (req, res) => { await post(mine(req.user.id, req.params.block)); res.status(204).end() })
  /** Everything counts as new again. */
  r.post('/admin/bots/:block/reset', (req, res) => {
    const b = mine(req.user.id, req.params.block)
    db.prepare('DELETE FROM discord_posts WHERE user_id = ? AND block = ?').run(b.user_id, b.block)
    tell(b.user_id)
    res.status(204).end()
  })

  // What's saved, sorted or connected changes what's left.
  const matters = new Set(['board', 'boards', 'save', 'folders', 'place', 'places', 'album', 'album-gone', 'album-art', 'album-out']), waiting = new Set<number>()
  let soon: NodeJS.Timeout | undefined
  hub.heard = (ids, e) => {
    if (!matters.has(e.t)) return
    for (const me of ids) waiting.add(me)
    soon ??= setTimeout(() => { soon = undefined; const now = [...waiting]; waiting.clear(); for (const me of now) if (db.prepare('SELECT 1 FROM discord_bots WHERE user_id = ?').get(me)) tell(me) }, 200)
    soon.unref()
  }
  for (const b of db.prepare('SELECT * FROM discord_bots').all() as unknown as Row[]) settle(b)
  sweep()
  const clock = setInterval(look, 5000), broom = setInterval(sweep, 60 * MINUTE)
  clock.unref(); broom.unref()
  return { router: r, stop() { clearInterval(clock); clearInterval(broom); clearTimeout(soon) } }
}
