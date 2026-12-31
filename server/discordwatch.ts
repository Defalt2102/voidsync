/**
 * “/watch” inside Discord: opens the watchroom of a channel, the same one VoidSync has there as an Activity (discordroom.ts), and posts a card with what's on, who's there and a button to join.
 * The card stays up to date. For the first quarter of an hour the command itself allows that, afterwards the bot has to be able to see the channel. Where it can't, the card stops saying what changes.
 * Only titles from sites people know get onto it, never those of other files: nobody in the channel asked for what may be behind them.
 */
import type { DB } from './db.ts'
import { channelRoom } from './discordroom.ts'
import { Refused, type Line } from './gateway.ts'
import { HttpError } from './http.ts'
import type { Hub } from './hub.ts'
import type { JointRow } from './joint.ts'
import type { RoomState, RoomVideo } from '../shared/types.ts'

export const WATCH = { name: 'watch', type: 1, description: 'Open a watchroom for this channel and post a card to join it', integration_types: [0, 1], contexts: [0, 1, 2],
  options: [{ type: 3, name: 'link', description: 'What to put on: YouTube, Twitch, Kick, Vimeo, Bilibili, Niconico, SoundCloud or a file', max_length: 1000 }] }

const MINUTE = 60_000, HOUR = 60 * MINUTE
/** The command's own way to change its card ends after 15 minutes. */
const WAITS = 14 * MINUTE
/** Between two changes. Discord is stricter with messages older than an hour. */
const GAP = 8000, GAP_LATER = MINUTE
/** With nobody there for this long, the card isn't kept up anymore. */
const QUIET = 12 * HOUR
const VIOLET = 0x8b5cf6, NAMES = 8

const SITES: Record<string, string> = { 'youtube.com': 'YouTube', 'youtu.be': 'YouTube', 'music.youtube.com': 'YouTube', 'youtube-nocookie.com': 'YouTube', 'twitch.tv': 'Twitch', 'clips.twitch.tv': 'Twitch', 'kick.com': 'Kick', 'vimeo.com': 'Vimeo', 'bilibili.com': 'Bilibili', 'nicovideo.jp': 'Niconico', 'nico.ms': 'Niconico', 'soundcloud.com': 'SoundCloud' }
/** A link as the watchroom takes it, and what's known about it from the address alone. */
export function readLink(link: string) {
  let u: URL
  try { u = new URL(/^https?:/i.test(link.trim()) ? link.trim() : `https://${link.trim()}`) } catch { return null }
  const host = u.hostname.replace(/^(www|m)\./, ''), site = SITES[host], path = u.pathname.split('/').filter(Boolean)
  const v = site !== 'YouTube' ? null : host === 'youtu.be' ? path[0] : u.searchParams.get('v') ?? (['shorts', 'live', 'embed'].includes(path[0]) ? path[1] : null), youtube = v && /^[\w-]{11}$/.test(v) ? v : null
  if (site ? !(site === 'YouTube' ? youtube : path[0]) : !(u.protocol === 'https:' && /\.(mp4|webm|ogv|mov|mp3|m4a|aac|ogg|oga|opus|wav|flac)$/i.test(u.pathname))) return null
  return { url: u.href, site, youtube }
}

interface Card { channel: string; message: string; room_id: number; app: string; token: string; made: number; at: number; said: string }

export function discordWatch(db: DB, hub: Hub, line: Line, o: { answer: (d: any, type: number, data?: unknown) => Promise<unknown>; plain: (s: string) => string; home: () => string | null; wait?: number }) {
  /** Next changes, the last ones, and when the bot takes over, by channel. */
  const soon = new Map<string, NodeJS.Timeout>(), last = new Map<string, number>(), turns = new Map<string, NodeJS.Timeout>()
  const cards = () => db.prepare('SELECT * FROM discord_cards').all() as unknown as Card[]
  const cardOf = (channel: string) => db.prepare('SELECT * FROM discord_cards WHERE channel = ?').get(channel) as unknown as Card | undefined
  const roomOf = (id: number) => db.prepare('SELECT * FROM rooms WHERE id = ?').get(id) as JointRow | undefined

  const shown = (description: string, room?: JointRow, image?: string) => ({
    embeds: [{ title: room ? room.name : 'Watchroom', description, color: VIOLET, footer: { text: 'VoidSync' }, ...(room && { url: linkOf(room) }), ...(image && { image: { url: image } }) }],
    components: room ? [{ type: 1, components: [{ type: 2, style: 5, label: 'Join', url: linkOf(room) }] }] : [], allowed_mentions: { parse: [] },
  })
  const linkOf = (room: JointRow) => `${o.home()}/?go=room:${room.code}`
  function named(v: RoomVideo) {
    const it = readLink(v.url)
    return { text: it?.site ? (v.title ? `**${o.plain(v.title)}** on ${it.site}` : `A video on ${it.site}`) : 'A file', image: it?.youtube ? `https://i.ytimg.com/vi/${it.youtube}/hqdefault.jpg` : undefined }
  }
  /** What's on and who's there. People who don't show friends which watchroom they're in are only counted. */
  function live(room: JointRow) {
    const video = (room.state ? (JSON.parse(room.state) as RoomState).video : null), on = video && named(video), more = (JSON.parse(room.queue) as RoomVideo[]).length
    const here = hub.inRoom(room.id), names = here.flatMap(id => (db.prepare('SELECT display_name FROM users WHERE id = ? AND watching = 1').get(id) as any)?.display_name ?? []).slice(0, NAMES).map(o.plain), rest = here.length - names.length
    const people = [...names, ...(rest ? [names.length ? `${rest} more` : rest === 1 ? 'One person' : `${rest} people`] : [])]
    const who = people.length ? `${people.length > 1 ? `${people.slice(0, -1).join(', ')} and ${people.at(-1)}` : people[0]} ${here.length === 1 ? 'is' : 'are'} there` : 'Nobody’s there right now'
    return shown(`${on ? `▶ ${on.text}` : 'Nothing’s on yet'}${on && more ? `\n${more === 1 ? 'One more' : `${more} more`} after this` : ''}\n\n${who}`, room, on?.image)
  }
  const still = (c: Card, why = 'Join to see what’s on and who’s there.') => { const room = roomOf(c.room_id); return room ? shown(why, room) : gone }
  const gone = shown('This watchroom is closed. /watch opens a new one.')

  const forget = (c: Card) => { db.prepare('DELETE FROM discord_cards WHERE channel = ? AND message = ?').run(c.channel, c.message); if (!cardOf(c.channel)) { clearTimeout(turns.get(c.channel)); turns.delete(c.channel) } }
  const byCommand = (c: Card, data: unknown) => line.ask('PATCH', `/webhooks/${c.app}/${c.token}/messages/@original`, data)
  const byBot = (c: Card, data: unknown) => line.ask('PATCH', `/channels/${c.channel}/messages/${c.message}`, data)
  const edit = (c: Card, data: unknown) => (Date.now() - c.made < WAITS ? byCommand(c, data) : byBot(c, data))

  async function update(channel: string) {
    const c = cardOf(channel)
    if (!c || !o.home()) return
    const room = roomOf(c.room_id), next = room ? live(room) : gone, said = JSON.stringify(next)
    if (said === c.said) return
    last.set(channel, Date.now())
    try {
      await edit(c, next)
      if (room) db.prepare('UPDATE discord_cards SET said = ?, at = ? WHERE channel = ? AND message = ?').run(said, Date.now(), channel, c.message); else forget(c)
    } catch (e) {
      // Deleted, or the bot isn't in this channel.
      if (e instanceof Refused && e.final) return forget(c)
      last.set(channel, Date.now() + 5 * MINUTE); plan(c)
    }
  }
  function plan(c: Card) {
    if (soon.has(c.channel)) return
    const gap = Date.now() - c.made > HOUR ? GAP_LATER : GAP, wait = o.wait ?? Math.max(1500, (last.get(c.channel) ?? 0) + gap - Date.now())
    soon.set(c.channel, setTimeout(() => { soon.delete(c.channel); void update(c.channel).catch(e => console.warn('[Discord] A watchroom’s card:', (e as Error).message)) }, wait).unref())
  }
  /** Before the command's own way ends: from here on the bot does it, if it can. */
  async function turn(channel: string) {
    turns.delete(channel)
    const c = cardOf(channel), room = c && roomOf(c.room_id)
    if (!c || !room) return
    try { await byBot(c, live(room)) } catch (e) { if (e instanceof Refused && e.final) { forget(c); await byCommand(c, still(c)).catch(() => {}) } }
  }
  function keepUp(c: Card) {
    const left = c.made + WAITS - MINUTE - Date.now()
    if (left > 0 && !turns.has(c.channel)) turns.set(c.channel, setTimeout(() => void turn(c.channel), left).unref())
  }
  hub.roomed = id => { for (const c of db.prepare('SELECT * FROM discord_cards WHERE room_id = ?').all(id) as unknown as Card[]) plan(c) }
  line.listen(type => { if (type === 'READY') for (const c of cards()) { keepUp(c); plan(c) } })
  const sweep = setInterval(() => { for (const c of cards()) if (c.at < Date.now() - QUIET && !hub.inRoom(c.room_id).length) { forget(c); void edit(c, still(c)).catch(() => {}) } }, 10 * MINUTE).unref()

  /** Someone wrote “/watch”. */
  async function open(d: any, me: number) {
    if (!o.home()) throw new HttpError(503, 'VoidSync doesn’t know its own address yet. Whoever runs it can set PUBLIC_URL for that.')
    const channel = String(d.channel?.id ?? d.channel_id), said = d.data.options?.find((x: any) => x.name === 'link')?.value, link = said ? readLink(String(said)) : null
    if (!/^\d+$/.test(channel)) throw new HttpError(400, 'Discord didn’t say which channel this is.')
    if (said && !link) throw new HttpError(400, 'A watchroom can’t play this link. It takes videos from YouTube, Twitch, Kick, Vimeo, Bilibili, Niconico and SoundCloud, and links to video or sound files. Playlists go into the watchroom itself.')
    const id = channelRoom(db, channel, d.channel?.name, me)
    hub.adders.room(id, me)
    hub.putOn(id, me, link?.url ?? null)
    const old = cardOf(channel), next = live(roomOf(id)!), made = Date.now()
    await o.answer(d, 4, next)
    const m = await line.ask('GET', `/webhooks/${d.application_id}/${d.token}/messages/@original`)
    if (!m?.id) return
    clearTimeout(turns.get(channel)); turns.delete(channel)
    db.prepare('INSERT OR REPLACE INTO discord_cards (channel, message, room_id, app, token, made, at, said) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(channel, String(m.id), id, String(d.application_id), String(d.token), made, made, JSON.stringify(next))
    last.set(channel, made); keepUp(cardOf(channel)!)
    // Someone may have come in since.
    plan(cardOf(channel)!)
    if (old) await edit(old, still(old, 'There’s a newer card further down.')).catch(() => {})
  }
  return { open, stop: () => { clearInterval(sweep); for (const t of [...soon.values(), ...turns.values()]) clearTimeout(t) } }
}
