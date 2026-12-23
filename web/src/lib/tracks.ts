/** Turns a link into something the radio can play. */
import { JAM_LINK } from '../../../shared/jam.ts'
import { parseVideo, type Playable } from './video.ts'

export interface Track extends Playable { /** Whole playlists run by themselves in Spotify's own player. */ alone?: boolean; spotify?: { kind: string; id: string }; site: 'YouTube' | 'SoundCloud' | 'Vimeo' | 'Spotify' | 'Audio' | 'Own file'; cover?: string }
export function parseTrack(raw: string): Track | string {
  let u: URL
  if (/^\/api\/files\/[0-9a-f]{32}$/.test(raw)) return { kind: 'file', src: raw, label: 'Own file', site: 'Own file' }
  if (/\s/.test(raw.trim())) return 'That isn’t a link.'
  try { u = new URL(/^https?:/i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`) } catch { return 'That isn’t a link.' }
  if (!u.hostname.includes('.')) return 'That isn’t a link.'
  const host = u.hostname.replace(/^(www|m)\./, ''), path = u.pathname.split('/').filter(Boolean)
  if (host === 'open.spotify.com') {
    const [kind, id] = path.slice(/^intl-/.test(path[0] ?? '') ? 1 : 0).filter(p => p !== 'embed')
    if (kind === 'socialsession') return 'That’s a Jam. Share it in the radio’s settings.'
    if (!/^(playlist|album|track|artist|episode|show)$/.test(kind ?? '') || !/^\w{10,40}$/.test(id ?? '')) return 'Use the link of a Spotify playlist, album or song.'
    return { kind: 'frame', src: `https://open.spotify.com/embed/${kind}/${id}`, label: `Spotify ${kind === 'track' ? 'song' : kind}`, site: 'Spotify', spotify: { kind, id }, alone: kind !== 'track' && kind !== 'episode' }
  }
  if (host === 'spotify.link' || host === 'spotify.app.link') return 'Short Spotify links don’t say what they lead to. Share a Jam in the radio’s settings, or copy the song’s link from Spotify on a computer.'
  if (host === 'api.soundcloud.com' && /^\/tracks\/\d+$/.test(u.pathname)) return { kind: 'frame', src: `https://w.soundcloud.com/player/?${new URLSearchParams({ url: u.href, visual: 'true', show_comments: 'false' })}`, label: 'SoundCloud song', site: 'SoundCloud' }
  if (host === 'soundcloud.com' && path.length > 1) {
    if (path[1] === 'sets') return 'SoundCloud doesn’t say what’s in this playlist. Add its songs one by one.'
    return { kind: 'frame', src: `https://w.soundcloud.com/player/?url=${encodeURIComponent(`https://soundcloud.com/${path.slice(0, 3).join('/')}`)}&show_comments=false&visual=true`, label: path[1].replace(/-/g, ' '), site: 'SoundCloud' }
  }
  const v = parseVideo(u.href)
  if (v?.kind === 'frame') {
    const id = v.src.match(/youtube-nocookie\.com\/embed\/([\w-]{11})\?/)?.[1]
    if (id) return { ...v, site: 'YouTube', cover: `https://i.ytimg.com/vi/${id}/mqdefault.jpg` }
    if (v.src.startsWith('https://player.vimeo.com/')) return { ...v, site: 'Vimeo' }
    return /youtube/.test(v.src) ? 'YouTube doesn’t say what’s in this playlist. It may be private.' : 'The radio plays YouTube, SoundCloud, Spotify, Vimeo, audio files and internet radio.'
  }
  if (u.protocol !== 'https:') return 'The link has to start with https.'
  // Anything else may be a file or a station.
  return { kind: 'file', src: u.href, label: decodeURIComponent(path.at(-1) ?? host).replace(/\.\w{2,5}$/, '').replace(/[_-]+/g, ' ').trim() || host, site: 'Audio' }
}
/** The link of a Jam, if this is one. `asked`: it was typed where only a Jam is expected, so a short link counts. */
export function jamLink(raw: string, asked = false): string | null {
  const url = raw.trim().replace(/^(?!https?:)/i, 'https://')
  return JAM_LINK.test(url) && (asked || url.includes('/socialsession/')) ? url : null
}
