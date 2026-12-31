/**
 * “Send to VoidSync” inside Discord: right-click a message, Apps, and pick a chat, the notes or a folder. An official message command of the bot's application.
 * Beside it stands “/watch”, see discordwatch.ts.
 * People add them to their Discord account, or they're there because the bot is on the server. Discord hands over only the one message, and says who picked it.
 * Whoever that is here, their linked Discord account tells. All answers can be seen by them alone.
 */
import { randomBytes } from 'node:crypto'
import { jot } from './captures.ts'
import { latestChats } from './couriers.ts'
import type { DB } from './db.ts'
import { discordWatch, WATCH } from './discordwatch.ts'
import type { files } from './files.ts'
import { linkedUser, loadMedia, mediaOf, nameOf, wordsOf, type Media } from './fromdiscord.ts'
import type { Line } from './gateway.ts'
import { HttpError, rateLimiter } from './http.ts'
import type { Hub } from './hub.ts'

const NAME = 'Send to VoidSync', MINUTE = 60_000
/** Discord takes answers for this long. */
const WAITS = 14 * MINUTE
/** A list holds 25. */
const CHATS = 10, FOLDERS = 13
/** Counts up when what's registered with Discord changes. */
const EDITION = 2
interface Held { user: number; discord: string; at: number; text: string; media: Media[]; by: string; link: string; adult: boolean; sent?: { chat: number; message: number } }

export function discordMenu(db: DB, hub: Hub, line: Line, uploads: Pick<ReturnType<typeof files>, 'bring' | 'drop'>, load: typeof fetch = fetch, wait?: number) {
  const held = new Map<string, Held>(), limit = rateLimiter(20, MINUTE, 'That’s a lot at once. Wait a moment and try again.')
  let open: boolean | null = null, home: string | null = null
  const app = () => ((db.prepare("SELECT value FROM settings WHERE key = 'discord-app'").get() as any)?.value as string | undefined)?.split(' ') ?? []

  /** Tells Discord about the commands, and that people may add them to their account. Once for each application. */
  async function register() {
    const it = await line.ask('GET', '/applications/@me')
    open = typeof it.bot_public === 'boolean' ? it.bot_public : null
    // Linking accounts only works with this server's address on that list, so it's one the owner entered.
    const back = '/api/discord/callback', known = ((it.redirect_uris ?? []) as unknown[]).filter((u): u is string => typeof u === 'string' && u.endsWith(back))
    home = (known.find(u => u.startsWith('https:')) ?? known[0])?.slice(0, -back.length) ?? null
    if (it.interactions_endpoint_url) return console.warn('[Discord] “Send to VoidSync” and /watch can’t work: this application sends what people click to an “Interactions Endpoint URL”. Clear that field in its settings.')
    if (app()[0] === line.app && app()[1] === String(EDITION)) return
    const types = it.integration_types_config ?? {}
    // Kept as it is for servers. "1" stands for people's own accounts.
    if (!types['1']) await line.ask('PATCH', '/applications/@me', { integration_types_config: { '0': {}, ...types, '1': { oauth2_install_params: { scopes: ['applications.commands'], permissions: '0' } } } })
    // The same name again replaces it. In servers, private chats with the bot, and everywhere else.
    await line.ask('POST', `/applications/${line.app}/commands`, { name: NAME, type: 3, integration_types: [0, 1], contexts: [0, 1, 2] })
    await line.ask('POST', `/applications/${line.app}/commands`, WATCH)
    db.prepare("INSERT OR REPLACE INTO settings VALUES ('discord-app', ?)").run(`${line.app} ${EDITION}`)
  }

  const PRIVATE = 64
  /** Discord waits three seconds for the first answer. */
  const answer = (d: any, type: number, data?: unknown) => line.ask('POST', `/interactions/${d.id}/${d.token}/callback`, { type, ...(data !== undefined && { data }) })
  const only = (content: string, components: unknown[] = []) => ({ content, components, flags: PRIVATE, allowed_mentions: { parse: [] } })
  const plain = (s: string) => s.replace(/[\\*_~`|<>[\]]/g, '\\$&')
  const row = (...components: unknown[]) => [{ type: 1, components }]

  function whose(d: any) {
    const id = String(d.member?.user?.id ?? d.user?.id), u = linkedUser(db, id)
    if (!u) throw new HttpError(403, 'VoidSync doesn’t know you yet. Link your Discord account there first: open your profile, then Settings, Useful Settings. This is only for people with an account.')
    if (u.locked) throw new HttpError(403, 'Your VoidSync account is locked.')
    if (u.must_change) throw new HttpError(403, 'Sign in to VoidSync and choose a new password first.')
    if (!hub.welcome(u.id)) throw new HttpError(503, 'VoidSync is closed right now. Try again later.')
    return { id: u.id as number, discord: id }
  }
  async function chosen(d: any) {
    const me = whose(d), m = d.data.resolved?.messages?.[d.data.target_id]
    if (!m) throw new HttpError(400, 'Discord didn’t send this message along.')
    limit(String(me.id))
    const text = wordsOf(m) || (m.embeds ?? []).map((e: any) => e.url).find((u: unknown) => typeof u === 'string' && /^https?:\/\//.test(u)) || '', media = mediaOf(m)
    if (!text && !media.length) throw new HttpError(400, 'There’s nothing in this message that VoidSync can take.')
    for (const [k, h] of held) if (h.at < Date.now() - WAITS) held.delete(k)
    const key = randomBytes(12).toString('base64url'), pictures = media.filter(f => !/\.(mp4|mov|webm|mkv)$/i.test(f.name))
    held.set(key, { user: me.id, discord: me.discord, at: Date.now(), text, media, by: nameOf(m.author), adult: !!d.channel?.nsfw, link: `https://discord.com/channels/${d.guild_id ?? '@me'}/${d.channel?.id ?? d.channel_id}/${m.id}` })
    const one = (label: string, value: string, name: string, description?: string) => ({ label: label.slice(0, 100), value, emoji: { name }, ...(description && { description }) })
    const folders = pictures.length ? db.prepare('SELECT id, name FROM folders WHERE user_id = ? AND sfw = 0 ORDER BY id LIMIT ?').all(me.id, FOLDERS) as any[] : []
    const options = [
      ...latestChats(db, me.id, CHATS).map(c => one(c.name ?? 'Chat', `c:${c.id}`, '💬')),
      ...(text ? [one('Your notes', 'n', '📝', 'Waits in Note Delivery')] : []),
      ...(pictures.length ? [one('Your collection', 's:0', '⭐'), ...folders.map(f => one(f.name, `s:${f.id}`, '📁', 'Folder'))] : []),
    ]
    if (!options.length) throw new HttpError(400, 'You don’t have a chat in VoidSync yet.')
    await answer(d, 4, only('Where should it go?', row({ type: 3, custom_id: `to:${key}`, placeholder: 'Pick a chat, your notes or a folder', options })))
  }
  /** What's in a message mustn't ping anyone here. */
  const calm = (s: string) => s.replace(/@(?=\w)/g, '@\u200b')
  async function picked(d: any) {
    const [what, key] = String(d.data.custom_id).split(':'), h = held.get(key), me = whose(d)
    if (!h || h.at < Date.now() - WAITS || h.user !== me.id) throw new HttpError(410, 'That took too long. Pick “Send to VoidSync” on the message again.')
    if (what === 'undo') {
      if (h.sent) hub.unsay(h.sent.chat, h.sent.message, me.id)
      held.delete(key)
      return void await answer(d, 7, only('Taken back.'))
    }
    const to = String(d.data.values?.[0]), id = Number(to.slice(2))
    if (h.sent || (to !== 'n' && !Number.isSafeInteger(id))) return
    limit(String(me.id))
    // Loading a video takes longer than Discord waits.
    await answer(d, 7, only('Sending…'))
    const say = (data: unknown) => line.ask('PATCH', `/webhooks/${d.application_id}/${d.token}/messages/@original`, data)
    try { await say(await deliver(h, to, id, key)) } catch (e) {
      if (!(e instanceof HttpError)) console.error(e)
      await say(only(e instanceof HttpError ? e.message : 'Something broke on our side. Try again.'))
    }
  }
  async function deliver(h: Held, to: string, id: number, key: string) {
    if (to === 'n') { jot(db, hub, h.user, `${h.text.slice(0, 3700)}\n— ${h.by} on Discord`); held.delete(key); return only('It’s in your notes.') }
    if (to[0] === 's') {
      const got = await loadMedia(h.media, uploads, { user: h.user, conversation: null, role: 'saved' }, load), pics = got.filter(g => g.type.startsWith('image/'))
      for (const g of got) if (!pics.includes(g)) await uploads.drop(g.id)
      if (!pics.length) throw new HttpError(502, 'The picture didn’t get through. Try again.')
      for (const g of pics) try { hub.collect(h.user, { file: g.id, w: g.media.w, h: g.media.h, title: `From ${h.by} on Discord`, by: h.by, url: h.link, explicit: h.adult || g.media.covered }, id || null) } catch (e) { await uploads.drop(g.id); throw e }
      held.delete(key)
      return only(pics.length > 1 ? `${pics.length} pictures are in your collection.` : 'It’s in your collection.')
    }
    const chat = latestChats(db, h.user, 1000).find(c => c.id === id)
    if (!chat) throw new HttpError(404, 'You can’t write in this chat anymore.')
    const got = await loadMedia(h.media, uploads, { user: h.user, conversation: id }, load)
    if (!h.text && !got.length) throw new HttpError(502, 'The picture didn’t get through. Try again.')
    // Who wrote it belongs to words, so nobody takes them for the sender's own.
    const body = h.text ? `${calm(h.text.slice(0, 1900))}\n— ${calm(h.by)} on Discord` : ''
    const m = hub.say(id, h.user, body, got.length ? { files: got.map(g => g.id), explicit: h.adult || got.some(g => g.media.covered) } : undefined)
    h.sent = { chat: id, message: m.id }
    const lost = h.media.length - got.length
    return only(`Sent to **${plain(chat.name)}**.${lost ? ` ${lost === 1 ? 'One file' : `${lost} files`} didn’t get through.` : ''}`, row({ type: 2, style: 2, label: 'Undo', custom_id: `undo:${key}` }))
  }

  const rooms = discordWatch(db, hub, line, { answer, plain, wait, home: () => process.env.PUBLIC_URL?.replace(/\/+$/, '') || home || hub.home })
  /** Someone wrote “/watch”. */
  const watch = async (d: any) => { const me = whose(d); limit(String(me.id)); await rooms.open(d, me.id) }

  line.listen((type, d) => {
    if (type === 'READY') void register().catch(e => console.warn('[Discord] “Send to VoidSync” couldn’t be set up:', (e as Error).message))
    if (type !== 'INTERACTION_CREATE') return
    const job = d.type === 2 && d.data?.type === 3 && d.data.name === NAME ? chosen(d) : d.type === 2 && d.data?.type === 1 && d.data.name === WATCH.name ? watch(d) : d.type === 3 ? picked(d) : null
    job?.catch(e => {
      if (!(e instanceof HttpError)) console.error(e)
      return answer(d, 4, only(e instanceof HttpError ? e.message : 'Something broke on our side. Try again.')).catch(() => {})
    })
  })
  return { app: () => (line.on ? app()[0] ?? null : null), open: () => open, stop: rooms.stop }
}
