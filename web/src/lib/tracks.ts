/** Turns a link into something the radio can play. */
import { parseVideo, type Playable } from './video.ts'

export interface Track extends Playable { /** Spotify runs by itself: only its own player may play it. */ alone?: boolean; site: 'YouTube' | 'SoundCloud' | 'Vimeo' | 'Spotify' | 'Audio'; cover?: string }
export function parseTrack(raw: string): Track | string {
  let u: URL
  if (/\s/.test(raw.trim())) return 'That isn’t a link.'
  try { u = new URL(/^https?:/i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`) } catch { return 'That isn’t a link.' }
  if (!u.hostname.includes('.')) return 'That isn’t a link.'
  const host = u.hostname.replace(/^(www|m)\./, ''), path = u.pathname.split('/').filter(Boolean)
  if (host === 'open.spotify.com') {
    const [kind, id] = path.slice(/^intl-/.test(path[0] ?? '') ? 1 : 0).filter(p => p !== 'embed')
    if (!/^(playlist|album|track|artist|episode|show)$/.test(kind ?? '') || !/^\w{10,40}$/.test(id ?? '')) return 'Use the link of a Spotify playlist, album or song.'
    return { kind: 'frame', src: `https://open.spotify.com/embed/${kind}/${id}`, label: `Spotify ${kind === 'track' ? 'song' : kind}`, site: 'Spotify', alone: true }
  }
  if (host === 'soundcloud.com' && path.length > 1) {
    if (path[1] === 'sets') return 'Add the songs of a SoundCloud playlist one by one.'
    return { kind: 'frame', src: `https://w.soundcloud.com/player/?url=${encodeURIComponent(`https://soundcloud.com/${path.slice(0, 3).join('/')}`)}&show_comments=false&visual=true`, label: path[1].replace(/-/g, ' '), site: 'SoundCloud' }
  }
  const v = parseVideo(u.href)
  if (v?.kind === 'frame') {
    const id = v.src.match(/youtube-nocookie\.com\/embed\/([\w-]{11})\?/)?.[1]
    if (id) return { ...v, site: 'YouTube', cover: `https://i.ytimg.com/vi/${id}/mqdefault.jpg` }
    if (v.src.startsWith('https://player.vimeo.com/')) return { ...v, site: 'Vimeo' }
    return /youtube/.test(v.src) ? 'Add the songs of a YouTube playlist one by one.' : 'The radio plays YouTube, SoundCloud, Spotify, Vimeo, audio files and internet radio.'
  }
  if (u.protocol !== 'https:') return 'The link has to start with https.'
  // Anything else may be a file or a station.
  return { kind: 'file', src: u.href, label: decodeURIComponent(path.at(-1) ?? host).replace(/\.\w{2,5}$/, '').replace(/[_-]+/g, ' ').trim() || host, site: 'Audio' }
}
