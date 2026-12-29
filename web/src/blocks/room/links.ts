/** What a watchroom can play: videos, SoundCloud and audio files. */
import { nearby, YOUTUBE } from '../../lib/discordframe.ts'
import { parseTrack } from '../../lib/tracks.ts'
import { parseVideo, type Playable } from '../../lib/video.ts'

export interface Show extends Playable { site: string; /** Only something to hear. */ audio?: boolean; /** A still picture of it. */ cover?: string }
const SITES: [RegExp, string][] = [[/youtube/, 'YouTube'], [/vimeo/, 'Vimeo'], [/twitch/, 'Twitch'], [/kick/, 'Kick'], [/bilibili/, 'Bilibili'], [/nicovideo/, 'Niconico']]
/** A file someone brought along, see `films` in server/rooms.ts. */
export const isOwn = (url?: string) => !!url?.startsWith('/api/files/')
export function parseShow(url: string): Show | null {
  if (isOwn(url)) return { kind: 'file', src: url.split('#')[0], label: url.endsWith('#audio') ? 'Song' : 'Video', site: 'File', audio: url.endsWith('#audio') }
  const v = parseVideo(url)
  if (v) {
    const id = v.src.match(/youtube-nocookie\.com\/embed\/([\w-]{11})\?/)?.[1]
    return { ...v, ...(v.kind === 'file' && { src: nearby(v.src) }), ...(v.src.startsWith('https://www.youtube-nocookie.com/') && { src: v.src.replace('https://www.youtube-nocookie.com', YOUTUBE) }), site: v.kind === 'file' ? 'Video' : SITES.find(([is]) => is.test(new URL(v.src).host))?.[1] ?? 'Video', ...(id && { cover: `https://i.ytimg.com/vi/${id}/mqdefault.jpg` }) }
  }
  const t = parseTrack(url)
  if (typeof t === 'string') return null
  if (t.site === 'SoundCloud') return { kind: t.kind, src: t.src, label: t.label, site: t.site }
  return t.site === 'Audio' && /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac)$/i.test(new URL(t.src).pathname) ? { kind: 'file', src: nearby(t.src), label: t.label, site: 'Audio', audio: true } : null
}
export const clock = (s: number) => `${s >= 3600 ? `${Math.floor(s / 3600)}:` : ''}${String(Math.floor(s / 60) % 60).padStart(s >= 3600 ? 2 : 1, '0')}:${String(Math.floor(s) % 60).padStart(2, '0')}`
