/** X / Twitter: official API, an RSS bridge, the data in X's embeds, or the embeds themselves, in that order. */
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

/** The data inside X's own embedded timeline. */
export function parseEmbed(html: string): Tweet[] {
  const json = html.match(/<script id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s)?.[1]
  if (!json) throw new HttpError(502, 'X sent an answer VoidSync can’t read.')
  const entries: any[] = JSON.parse(json).props?.pageProps?.timeline?.entries ?? []
  return entries.map(e => e.content?.tweet).filter(t => t?.id_str && t.user && !t.retweeted_status).map((t): Tweet => ({
    id: t.id_str, handle: t.user.screen_name, name: t.user.name, avatar: t.user.profile_image_url_https,
    text: stripHtml(String(t.full_text ?? t.text ?? '').replace(/\s*https:\/\/t\.co\/\w+$/, '')), createdAt: iso(t.created_at),
    media: (t.extended_entities?.media ?? t.entities?.media ?? []).map((m: any) => m.media_url_https).filter((u: any) => typeof u === 'string' && isWeb(u)).slice(0, 4),
    url: `https://x.com/${t.user.screen_name}/status/${t.id_str}`, likes: t.favorite_count, reposts: t.retweet_count,
  }))
}

const QUARTER = 15 * 60_000
/** Asking again while X says no only makes the wait longer. */
let paused = 0
const embed = (handle: string) => cached(`x:${handle.toLowerCase()}`, QUARTER, async () => {
  if (Date.now() < paused) throw limited()
  try { return parseEmbed(await getText('X', `https://syndication.twitter.com/srv/timeline-profile/screen-name/${handle}?dnt=true`)) } catch (e) {
    if ((e as HttpError).status !== 503) throw e
    paused = Date.now() + QUARTER
    throw limited()
  }
}, true)
const limited = () => new HttpError(503, 'X is limiting requests from your connection. Posts come back by themselves, usually within 15 minutes.')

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
  const read = template ? (h: string) => cached(`x-rss:${h}`, 100_000, async () => parseTweetRss(await getText('X', template.replace('{handle}', h)), h)) : keys.embeds ? embed : null
  // No way to read posts: the browser shows X's own embedded timelines.
  if (!read) return { mode: 'embed', items: [], next: null }
  const { results, failed } = await gather(handles, read)
  return { mode: 'feed', items: results.flat().sort(byDate), next: null, notice: failed.length ? `Couldn’t load: ${failed.join(', ')}` : handles.length < watch.length ? 'Hashtags need an X API token.' : undefined }
}
