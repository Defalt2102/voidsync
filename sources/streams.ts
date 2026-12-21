/** Streams: Holodex with a key, YouTube upload feeds without. */
import type { Page, Stream } from '../shared/types.ts'
import { HttpError } from '../shared/error.ts'
import { keys } from './keys.ts'
import { cached, gather, getJson, getText, uniqueBy } from './upstream.ts'
import { iso, list, stripHtml, text, xml } from './xml.ts'

export function parseHolodex(raw: any[]): Stream[] {
  return raw.map((v): Stream => ({
    id: v.id, title: v.title, channel: v.channel.english_name || v.channel.name, channelId: v.channel.id, avatar: v.channel.photo,
    thumb: `https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`, status: v.status === 'live' ? 'live' : 'upcoming',
    start: v.start_actual ?? v.start_scheduled ?? v.available_at, viewers: v.live_viewers || undefined,
  }))
}
export function parseYoutube(body: string): Stream[] {
  return list(xml.parse(body).feed?.entry).map((e): Stream => ({
    id: text(e['yt:videoId']), title: text(e.title), channel: text(e.author?.name), channelId: text(e['yt:channelId']),
    thumb: `https://i.ytimg.com/vi/${text(e['yt:videoId'])}/mqdefault.jpg`, status: 'video', start: iso(e.published),
  })).filter(s => s.id)
}

const holodex = (params: Record<string, string>) => {
  const qs = new URLSearchParams(params).toString()
  return cached(`holodex:${qs}`, 25_000, async () =>
    parseHolodex(await getJson('Holodex', `https://holodex.net/api/v2/live?${qs}`, { 'X-APIKEY': keys.holodex! })))
}
const uploads = (channels: string[]) => gather(channels, id =>
  cached(`yt:${id}`, 170_000, async () => parseYoutube(await getText('YouTube', `https://www.youtube.com/feeds/videos.xml?channel_id=${id}`))))

export async function streams(o: { org: string; channels: string[] }): Promise<Page<Stream>> {
  let live: Stream[] = []
  if (keys.holodex) {
    const all = await holodex({ status: 'live,upcoming', type: 'stream', max_upcoming_hours: '48', limit: '100', ...(o.org ? { org: o.org } : {}) })
    live = o.channels.length ? all.filter(s => o.channels.includes(s.channelId)) : all
    live.sort((a, b) => Number(b.status === 'live') - Number(a.status === 'live') ||
      (a.status === 'live' ? (b.viewers ?? 0) - (a.viewers ?? 0) : Date.parse(a.start) - Date.parse(b.start)))
    if (!o.channels.length) return { items: live, next: null }
  }
  const { results, failed } = await uploads(o.channels)
  const videos = results.flat().sort((a, b) => Date.parse(b.start) - Date.parse(a.start)).slice(0, 80)
  return { items: uniqueBy([...videos, ...live], s => s.id).sort((a, b) => rank(a) - rank(b)), next: null, notice: failed.length ? `Couldn’t load ${failed.length} of ${o.channels.length} channels.` : undefined }
}
const rank = (s: Stream) => (s.status === 'live' ? 0 : s.status === 'upcoming' ? 1 : 2)

export const resolveChannel = (handle: string) => cached(`yt-handle:${handle}`, 24 * 3600_000, async () => {
  const html = await getText('YouTube', `https://www.youtube.com/@${encodeURIComponent(handle)}`, { 'Accept-Language': 'en', Cookie: 'SOCS=CAI' })
  const id = html.match(/"externalId":"(UC[\w-]{22})"/)?.[1]
  if (!id) throw new HttpError(404, `YouTube has no channel called @${handle}.`)
  return { id, name: stripHtml(html.match(/<meta property="og:title" content="([^"]+)"/)?.[1] ?? handle) }
})
