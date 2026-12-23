/** Reads songs out of other sites' pages: YouTube's results, Spotify's and SoundCloud's playlists. And which video is which song. */
import type { Song } from '../../../shared/types.ts'

const seconds = (t: unknown) => (typeof t === 'string' && /^[\d:]+$/.test(t) ? t.split(':').reduce((n, x) => n * 60 + Number(x), 0) : 0)
/** The videos in a page of results, or in what the companion took from one. */
export function songsIn(text: string): Song[] {
  const raw = text.startsWith('[') ? text : text.match(/var ytInitialData = (\{.*?\});<\/script>/s)?.[1], songs: Song[] = []
  const look = (v: any) => {
    if (!v || typeof v !== 'object' || songs.length >= 20) return
    const r = v.videoRenderer
    if (r) { const title = (r.title?.runs ?? []).map((x: any) => x?.text ?? '').join('').trim(); if (/^[\w-]{11}$/.test(r.videoId) && title && !songs.some(s => s.id === r.videoId)) songs.push({ id: r.videoId, title: title.slice(0, 200), by: String(r.ownerText?.runs?.[0]?.text ?? '').slice(0, 100), s: seconds(r.lengthText?.simpleText) }) }
    else for (const x of Object.values(v)) look(x)
  }
  try { if (raw) look(JSON.parse(raw)) } catch { /* YouTube changed its page */ }
  return songs
}
export const songUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`
export const videoIn = (url: string) => url.match(/(?:youtu\.be\/|[?&]v=|\/(?:shorts|live|embed)\/)([\w-]{11})(?![\w-])/)?.[1]

const words = (s: string) => new Set(s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean))
/** Versions nobody meant, unless they asked for them. */
const OTHER = /\b(cover|karaoke|instrumental|nightcore|sped up|slowed|8d|reaction|tutorial|remix|live|1 hour|10 hours|loop|bass boosted|teaser|trailer)\b/gi
/** How well a video fits what's looked for. */
export function fits(song: Song, q: string, s?: number) {
  const want = words(q), has = words(`${song.title} ${song.by}`)
  let n = [...want].filter(w => has.has(w)).length / Math.max(1, want.size)
  for (const x of new Set(song.title.toLowerCase().match(OTHER) ?? [])) if (!q.toLowerCase().includes(x)) n -= 0.35
  if (!song.s) n -= 1
  if (s && song.s) { const off = Math.abs(song.s - s); n += off < 4 ? 0.4 : off < 15 ? 0.2 : off < 60 ? 0 : -0.6 } else if (song.s > 900) n -= 0.5
  return n
}
/** A song to put on the playlist. With `find`, only its name is known, and it's looked for when it's about to play. */
export interface Found { url: string; title?: string; find?: { q: string; s?: number } }
export const spotifyUrl = (kind: string, id: string) => `https://open.spotify.com/${kind}/${id}`
/** The songs behind a Spotify link, as its public player page names them. */
export function inSpotify(page: string): Found[] {
  let e: any
  try { e = JSON.parse(page.match(/id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s)![1]).props.pageProps.state.data.entity } catch { return [] }
  const one = (title: unknown, by: unknown, ms: unknown, uri: unknown): Found[] => {
    const id = String(uri).match(/^spotify:track:(\w{10,40})$/)?.[1], name = [title, by].filter(x => typeof x === 'string' && x).join(' – ').replace(/\u00a0/g, ' ')
    return id && name ? [{ url: spotifyUrl('track', id), title: name.slice(0, 200), find: { q: name.replace(' – ', ' ').slice(0, 300), ...(typeof ms === 'number' && ms > 0 && { s: Math.round(ms / 1000) }) } }] : []
  }
  return e?.type === 'track' ? one(e.name, e.artists?.map((a: any) => a?.name).join(', '), e.duration, e.uri) : (Array.isArray(e?.trackList) ? e.trackList : []).flatMap((t: any) => one(t?.title, t?.subtitle, t?.duration, t?.uri))
}
/** SoundCloud's page names the first songs of a playlist. The others say what they're called once they play. */
export function inSoundCloud(page: string): Found[] {
  let all: any[]
  try { all = JSON.parse(page.match(/__sc_hydration = (\[.*?\]);<\/script>/s)![1]) } catch { return [] }
  const tracks = all.find(x => x?.hydratable === 'playlist')?.data?.tracks
  return (Array.isArray(tracks) ? tracks : []).flatMap((t: any): Found[] => (!Number.isSafeInteger(t?.id) ? [] : /^https:\/\/soundcloud\.com\/\S+$/.test(t.permalink_url ?? '') ? [{ url: t.permalink_url, title: [t.title, t.user?.username].filter(Boolean).join(' – ').slice(0, 200) || undefined }] : [{ url: `https://api.soundcloud.com/tracks/${t.id}` }]))
}
