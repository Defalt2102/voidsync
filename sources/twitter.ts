/** X / Twitter: official API or an RSS bridge on a server with SERVER_FEEDS, or else X's own embeds. Signed-in people see X itself instead: `web/src/blocks/twitter/Live.tsx`. */
import type { Tweet, TweetPage } from '../shared/types.ts'
import { HttpError } from '../shared/error.ts'
import { keys } from './keys.ts'
import { byDate, cached, gather, getJson, getText, uniqueBy } from './upstream.ts'
import { iso, isWeb, list, stripHtml, text, xml } from './xml.ts'

export function parseTweets(raw: any): Tweet[] {
  const users = new Map<string, any>(raw.includes?.users?.map((u: any) => [u.id, u]))
  const media = new Map<string, any>(raw.includes?.media?.map((m: any) => [m.media_key, m]))
  return (raw.data ?? []).map((t: any): Tweet => {
    const u = users.get(t.author_id) ?? { username: 'unknown', name: 'Unknown' }
    return {
      id: t.id, handle: u.username, name: u.name, avatar: u.profile_image_url,
      text: stripHtml(t.text.replace(/\s*https:\/\/t\.co\/\w+$/, '')), createdAt: t.created_at,
      media: (t.attachments?.media_keys ?? []).map((k: string) => media.get(k)?.url ?? media.get(k)?.preview_image_url).filter(Boolean),
      url: `https://x.com/${u.username}/status/${t.id}`, likes: t.public_metrics?.like_count, reposts: t.public_metrics?.retweet_count,
    }
  })
}

function parseTweetRss(body: string, handle: string): Tweet[] {
  const channel = xml.parse(body).rss?.channel
  return list(channel?.item).map((i): Tweet => {
    const html = text(i.description)
    const link = text(i.link)
    const id = link.match(/status\/(\d+)/)?.[1] ?? link
    return {
      id, handle, name: text(channel.title).split(' / ')[0] || handle, avatar: text(channel.image?.url) || undefined,
      text: stripHtml(html), createdAt: iso(i.pubDate),
      media: [...html.matchAll(/<img[^>]+src="(https:[^"]+)"/g)].map(m => m[1].replace(/&amp;/g, '&')).slice(0, 4),
      url: /^\d+$/.test(id) ? `https://x.com/${handle}/status/${id}` : isWeb(link) ? link : `https://x.com/${handle}`,
    }
  })
}

const found = new Map<string, Tweet[]>()
/** X bills per post, so later checks only ask for what's new. */
async function search(token: string, query: string) {
  const known = found.get(query) ?? []
  const url = new URL('https://api.x.com/2/tweets/search/recent')
  url.search = new URLSearchParams({
    query, max_results: known.length ? '50' : '20', ...(known.length ? { since_id: known[0].id } : {}), 'tweet.fields': 'created_at,public_metrics,attachments,author_id',
    expansions: 'author_id,attachments.media_keys', 'media.fields': 'url,preview_image_url', 'user.fields': 'name,username,profile_image_url',
  }).toString()
  try {
    const items = uniqueBy([...parseTweets(await getJson('X', url, { Authorization: `Bearer ${token}` })), ...known], t => t.id).sort(byDate).slice(0, 200)
    found.set(query, items)
    return items
  } catch (e) { found.delete(query); throw e }
}

/** `watch` holds account names and #hashtags. */
export async function tweets(watch: string[]): Promise<TweetPage> {
  if (keys.xToken) {
    // X limits a query to 512 characters.
    const query = `(${watch.map(w => (w.startsWith('#') ? w : `from:${w}`)).join(' OR ')}) -is:retweet`
    if (query.length > 512) throw new HttpError(400, 'That’s more than one X block can watch. Split it across two blocks.')
    return { mode: 'feed', items: await cached(`x:${query}`, 170_000, () => search(keys.xToken!, query)), next: null }
  }
  const handles = watch.filter(w => !w.startsWith('#')), template = keys.xRss
  const read = template ? (h: string) => cached(`x-rss:${h}`, 100_000, async () => parseTweetRss(await getText('X', template.replace('{handle}', h)), h)) : null
  // No way to read posts: the browser shows X's own embedded timelines.
  if (!read) return { mode: 'embed', items: [], next: null }
  const { results, failed } = await gather(handles, read)
  return { mode: 'feed', items: results.flat().sort(byDate), next: null, notice: failed.length ? `Couldn’t load: ${failed.join(', ')}` : handles.length < watch.length ? 'Hashtags need an X API token on the server.' : undefined }
}
