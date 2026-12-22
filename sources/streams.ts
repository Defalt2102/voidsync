/**
 * Channels on YouTube, Twitch and Kick: who is live, what comes next, and recent videos.
 * None of it needs a key. With a Holodex key, every VTuber can be listed at once.
 * Channels are named "UC…" for YouTube, "twitch:name" and "kick:name".
 */
import type { Page, Stream } from '../shared/types.ts'
import { HttpError } from '../shared/error.ts'
import { keys } from './keys.ts'
import { cached, gather, getJson, getText, uniqueBy } from './upstream.ts'
import { iso, list, stripHtml, text, xml } from './xml.ts'

const watch = (id: string) => `https://www.youtube.com/watch?v=${id}`
const still = (id: string) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`
const unquote = (s?: string) => { try { return s === undefined ? '' : JSON.parse(`"${s}"`) as string } catch { return '' } }

export function parseHolodex(raw: any[]): Stream[] {
  return raw.map((v): Stream => ({
    id: v.id, url: watch(v.id), title: v.title, channel: v.channel.english_name || v.channel.name, channelId: v.channel.id, avatar: v.channel.photo,
    thumb: still(v.id), status: v.status === 'live' ? 'live' : 'upcoming',
    start: v.start_actual ?? v.start_scheduled ?? v.available_at, viewers: v.live_viewers || undefined,
  }))
}
export function parseYoutube(body: string): Stream[] {
  return list(xml.parse(body).feed?.entry).map((e): Stream => {
    const id = text(e['yt:videoId'])
    return { id, url: watch(id), title: text(e.title), channel: text(e.author?.name), channelId: text(e['yt:channelId']), thumb: still(id), status: 'video', start: iso(e.published) }
  }).filter(s => s.id)
}
/** A channel's /live address leads to its running or next stream, or back to the channel when there is none. */
export function parseYoutubeLive(page: string, channelId: string): Stream[] {
  const id = page.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})"/)?.[1]
  const live = /"isLiveNow":true/.test(page)
  const start = page.match(/"startTimestamp":"([^"]+)"/)?.[1]
  if (!id || (!live && (!/"isUpcoming":true/.test(page) || !start))) return []
  return [{
    id, url: watch(id), title: stripHtml(page.match(/<meta name="title" content="([^"]*)"/)?.[1] ?? ''), channel: unquote(page.match(/"ownerChannelName":"((?:[^"\\]|\\.)*)"/)?.[1]), channelId,
    thumb: still(id), status: live ? 'live' : 'upcoming', start: start ? new Date(start).toISOString() : '', viewers: live ? Number(page.match(/"originalViewCount":"(\d+)"/)?.[1]) || undefined : undefined,
  }]
}
/** Twitch describes a running stream to search engines, right in the page. */
export function parseTwitch(page: string, login: string): Stream {
  const meta = (name: string) => stripHtml(page.match(new RegExp(`<meta[^>]+property="og:${name}"[^>]+content="([^"]*)"`))?.[1] ?? page.match(new RegExp(`<meta[^>]+content="([^"]*)"[^>]+property="og:${name}"`))?.[1] ?? '')
  let live: any
  const look = (o: any): void => { if (o && typeof o === 'object') { if (o.publication?.isLiveBroadcast) live = o; else Object.values(o).forEach(look) } }
  try { look(JSON.parse(page.match(/<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/)?.[1] ?? 'null')) } catch { /* no description, so not live */ }
  const channel = meta('title').replace(/ - Twitch$/, '') || login
  return {
    id: `twitch:${login}`, url: `https://www.twitch.tv/${login}`, channelId: `twitch:${login}`, channel, title: live ? String(live.description || meta('description') || channel) : channel,
    // A new address every few minutes, or the browser would keep an old picture.
    thumb: live ? `https://static-cdn.jtvnw.net/previews-ttv/live_user_${login}-440x248.jpg?t=${Math.floor(Date.now() / 300_000)}` : /^https:/.test(meta('image')) ? meta('image') : '',
    status: live ? 'live' : 'channel', start: live?.publication.startDate ?? live?.uploadDate ?? '',
  }
}
export function parseKick(raw: any, slug: string): Stream {
  const l = raw.livestream?.is_live ? raw.livestream : null, channel = raw.user?.username || slug
  const https = (u: unknown) => (typeof u === 'string' && u.startsWith('https:') ? u : '')
  return {
    id: `kick:${slug}`, url: `https://kick.com/${slug}`, channelId: `kick:${slug}`, channel, title: l?.session_title || channel, thumb: https(l?.thumbnail?.url) || https(raw.user?.profile_pic),
    status: l ? 'live' : 'channel', start: l ? new Date(`${String(l.start_time ?? l.created_at).replace(' ', 'T').replace(/Z?$/, 'Z')}`).toISOString() : '', viewers: l?.viewer_count || undefined,
  }
}

const holodex = (params: Record<string, string>, path = 'live', keep = 25_000) => {
  const qs = new URLSearchParams(params).toString()
  return cached(`holodex:${path}${qs}`, keep, async () =>
    parseHolodex(await getJson('Holodex', `https://holodex.net/api/v2/${path}?${qs}`, { 'X-APIKEY': keys.holodex! })))
}
const english = { 'Accept-Language': 'en', Cookie: 'SOCS=CAI' }
async function youtube(id: string, many: boolean): Promise<Stream[]> {
  const parts = await Promise.allSettled([
    cached(`yt:${id}`, 170_000, async () => parseYoutube(await getText('YouTube', `https://www.youtube.com/feeds/videos.xml?channel_id=${id}`))),
    // These pages are big, so long lists are checked less often.
    cached(`yt-live:${id}`, many ? 300_000 : 110_000, async () => parseYoutubeLive(await getText('YouTube', `https://www.youtube.com/channel/${id}/live`, english), id)),
  ])
  if (parts.every(p => p.status === 'rejected')) throw (parts[0] as PromiseRejectedResult).reason
  return parts.flatMap(p => (p.status === 'fulfilled' ? p.value : []))
}
function channel(key: string, many: boolean): Promise<Stream[]> {
  const [site, name] = key.split(':')
  if (site === 'twitch') return cached(key, 55_000, async () => [parseTwitch(await getText('Twitch', `https://www.twitch.tv/${name}`, { 'Accept-Language': 'en' }), name)])
  if (site === 'kick') return cached(key, 55_000, async () => [parseKick(await getJson('Kick', `https://kick.com/api/v2/channels/${name}`), name)])
  return youtube(key, many)
}

const rank = { live: 0, upcoming: 1, video: 2, channel: 3 }
/** `everyone` lists all VTubers Holodex knows, next to the given channels. */
export async function streams(o: { org: string; everyone: boolean; channels: string[]; week?: boolean }): Promise<Page<Stream>> {
  const tubers = keys.holodex && (o.everyone || o.channels.some(c => c.startsWith('UC')))
    ? await holodex({ status: 'live,upcoming', type: 'stream', max_upcoming_hours: o.week ? '168' : '48', limit: '100', ...(o.everyone && o.org ? { org: o.org } : {}) }).catch(e => { if (!o.channels.length) throw e; return [] }) : []
  // Everything these channels have planned. Companions before 1.7 don't ask this, then YouTube names only the next stream of each.
  const ours = o.channels.filter(c => c.startsWith('UC'))
  if (o.week && keys.holodex && ours.length) tubers.push(...await holodex({ channels: ours.join(',') }, 'users/live', 110_000).catch(() => []))
  const { results, failed } = await gather(o.channels, c => channel(c, o.channels.length > 15)).catch(e => { if (!tubers.length) throw e; return { results: [], failed: o.channels } })
  // What comes later wins: a stream is also in the list of videos, where it doesn't say that it's live.
  const all = uniqueBy([...results.flat().sort((a, b) => rank[b.status] - rank[a.status]), ...tubers.filter(s => o.everyone || o.channels.includes(s.channelId))], s => s.url)
  const time = (s: Stream) => Date.parse(s.start) || 0
  const videos = all.filter(s => s.status === 'video').sort((a, b) => time(b) - time(a)).slice(0, 80)
  const rest = all.filter(s => s.status !== 'video').sort((a, b) => rank[a.status] - rank[b.status] ||
    (a.status === 'live' ? (b.viewers ?? 0) - (a.viewers ?? 0) : a.status === 'upcoming' ? time(a) - time(b) : a.channel.localeCompare(b.channel)))
  return { items: [...rest, ...videos].sort((a, b) => rank[a.status] - rank[b.status]), next: null, notice: failed.length ? `Couldn’t check ${failed.length} of ${o.channels.length} channels.` : undefined }
}

export const resolveChannel = (handle: string) => cached(`yt-handle:${handle}`, 24 * 3600_000, async () => {
  const html = await getText('YouTube', `https://www.youtube.com/@${encodeURIComponent(handle)}`, english)
  const id = html.match(/"externalId":"(UC[\w-]{22})"/)?.[1]
  if (!id) throw new HttpError(404, `YouTube has no channel called @${handle}.`)
  return { id, name: stripHtml(html.match(/<meta property="og:title" content="([^"]+)"/)?.[1] ?? handle) }
})
