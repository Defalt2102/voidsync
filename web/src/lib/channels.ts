/** Turns what people paste into something the block for Twitch and YouTube can list. */
import { youtubeChannel } from './feeds.ts'
import { parseVideo } from './video.ts'

/** `key` names a channel that can be checked for streams, see sources/streams.ts. Other links are just listed. */
export interface Link { url: string; name: string; key?: string }
export async function readLink(raw: string): Promise<Link> {
  const s = raw.trim(), at = s.match(/^@([^/?\s]+)$/)?.[1]
  let u: URL | null = null
  try { u = new URL(/^https?:/i.test(s) ? s : `https://${s}`) } catch { /* maybe a handle */ }
  const host = u?.hostname.replace(/^(www|m)\./, ''), [first, second] = u?.pathname.split('/').filter(Boolean) ?? []
  const youtube = (id: string, name: string): Link => ({ url: `https://www.youtube.com/channel/${id}`, name, key: id })
  if (host === 'youtube.com' && first === 'channel' && /^UC[\w-]{22}$/.test(second ?? '')) return youtube(second, 'YouTube channel')
  const handle = at ?? (host === 'youtube.com' ? (first?.startsWith('@') ? first.slice(1) : ['c', 'user'].includes(first) ? second : undefined) : undefined)
  if (handle) { const c = await youtubeChannel(decodeURIComponent(handle)); return youtube(c.id, c.name) }
  if ((host === 'twitch.tv' || host === 'kick.com') && first && !second && /^[\w-]{2,40}$/.test(first) && !['directory', 'videos', 'search', 'browse', 'categories'].includes(first.toLowerCase())) {
    const name = first.toLowerCase()
    return { url: host === 'kick.com' ? `https://kick.com/${name}` : `https://www.twitch.tv/${name}`, name: first, key: `${host.split('.')[0]}:${name}` }
  }
  const v = u && parseVideo(u.href)
  if (!v) throw new Error('This can’t be played here. Try a channel or video link from YouTube, Twitch or Kick, or a video link from Vimeo, Niconico or Bilibili.')
  return { url: u!.href, name: v.label }
}
