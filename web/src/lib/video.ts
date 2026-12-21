/** Turns a pasted link into something the player can show. */
export type Playable = { kind: 'frame' | 'file'; src: string; label: string }

export function parseVideo(input: string, autoplay = false): Playable | null {
  let u: URL
  try { u = new URL(/^https?:/i.test(input.trim()) ? input.trim() : `https://${input.trim()}`) } catch { return null }
  const host = u.hostname.replace(/^(www|m)\./, '')
  const path = u.pathname.split('/').filter(Boolean)
  const auto = autoplay ? '1' : '0'
  const here = location.hostname
  const frame = (src: string, label: string): Playable => ({ kind: 'frame', src, label })

  if (['youtube.com', 'youtu.be', 'music.youtube.com', 'youtube-nocookie.com'].includes(host)) {
    const id = host === 'youtu.be' ? path[0] : u.searchParams.get('v') ?? (['shorts', 'live', 'embed'].includes(path[0]) ? path[1] : undefined)
    // A channel plays its uploads.
    const playlist = u.searchParams.get('list') ?? (path[0] === 'channel' && /^UC[\w-]{22}$/.test(path[1] ?? '') ? `UU${path[1].slice(2)}` : null)
    const base = 'https://www.youtube-nocookie.com/embed'
    if (id && /^[\w-]{11}$/.test(id)) return frame(`${base}/${id}?autoplay=${auto}&rel=0`, 'YouTube video')
    if (playlist && /^[\w-]+$/.test(playlist)) return frame(`${base}/videoseries?list=${playlist}&autoplay=${auto}`, 'YouTube playlist')
    return null
  }
  if (host === 'clips.twitch.tv' && path[0]) return frame(`https://clips.twitch.tv/embed?clip=${path[0]}&parent=${here}&autoplay=${!!autoplay}`, 'Twitch clip')
  if (host === 'twitch.tv' && path[0]) {
    if (path[1] === 'clip' && path[2]) return frame(`https://clips.twitch.tv/embed?clip=${path[2]}&parent=${here}&autoplay=${!!autoplay}`, 'Twitch clip')
    const what = path[0] === 'videos' ? `video=${path[1]}` : `channel=${path[0]}`
    return frame(`https://player.twitch.tv/?${what}&parent=${here}&autoplay=${!!autoplay}`, path[0] === 'videos' ? 'Twitch video' : `${path[0]} on Twitch`)
  }
  if (host === 'kick.com' && /^[\w-]+$/.test(path[0] ?? '') && !path[1]) return frame(`https://player.kick.com/${path[0]}?autoplay=${!!autoplay}`, `${path[0]} on Kick`)
  if (host === 'bilibili.com' && path[0] === 'video' && /^BV\w+$/.test(path[1] ?? '')) return frame(`https://player.bilibili.com/player.html?bvid=${path[1]}&autoplay=${auto}`, 'Bilibili video')
  if (host === 'vimeo.com' && /^\d+$/.test(path[0] ?? '')) return frame(`https://player.vimeo.com/video/${path[0]}?autoplay=${auto}`, 'Vimeo video')
  if ((host === 'nicovideo.jp' && path[0] === 'watch' && path[1]) || (host === 'nico.ms' && path[0])) return frame(`https://embed.nicovideo.jp/watch/${path.at(-1)}`, 'Niconico video')
  if (u.protocol === 'https:' && /\.(mp4|webm|ogv|mov)$/i.test(u.pathname)) return { kind: 'file', src: u.href, label: decodeURIComponent(path.at(-1)!) }
  return null
}
