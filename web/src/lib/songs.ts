/**
 * Finding songs on YouTube by name: through the companion, which reads the page of results like a visitor without an
 * account, or through the server if an admin gave it a key. And turning links of whole playlists into songs.
 */
import type { Song } from '../../../shared/types.ts'
import { useSession } from '../state/session.ts'
import { useSpotify } from '../state/spotify.ts'
import { get } from './api.ts'
import { useCompanion, viaCompanion } from './companion.ts'
import { newer } from './notes.ts'
import { listIn, videosOf } from './playlist.ts'
import { nameOfSong, songsOf } from './spotify.ts'
import { fits, inSoundCloud, inSpotify, songsIn, songUrl, spotifyUrl, type Found } from './songpages.ts'
import { parseTrack } from './tracks.ts'

/** Why there's nothing to find: no way to search, or a companion that's too old where YouTube asks about cookies first. */
export class CantSearch extends Error { old: boolean; constructor(old = false) { super(old ? 'Searching takes the newest VoidSync companion.' : 'Searching songs takes the VoidSync companion.'); this.old = old } }
const COOKIES = '1.10.0'
export const canSearch = () => !!useCompanion.getState().version || useSession.getState().features.songs
export const useSearch = () => { const c = useCompanion(s => !!s.version), k = useSession(s => s.features.songs); return c || k }

const known = new Map<string, Promise<Song[]>>()
/** Once the page without a sign-in only showed YouTube's question about cookies, it will again. */
let asks = false
async function look(q: string): Promise<Song[]> {
  const { version } = useCompanion.getState(), page = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`, key = useSession.getState().features.songs
  if (version && !asks) {
    const songs = await viaCompanion(`${page}&cbrd=1&ucbcb=1`, undefined, true).then(r => r.text()).then(songsIn, () => [])
    if (songs.length) return songs
  }
  if (version && !newer(COOKIES, version)) {
    const songs = await viaCompanion(page).then(r => r.text()).then(songsIn, () => [])
    if (songs.length) { asks = true; return songs }
    if (!key) return []
  }
  if (key) return get<Song[]>(`/songs?q=${encodeURIComponent(q.slice(0, 200))}`)
  throw new CantSearch(!!version)
}
export function searchSongs(q: string): Promise<Song[]> {
  const k = q.trim().toLowerCase().replace(/\s+/g, ' '), old = known.get(k)
  if (old) return old
  const now = look(q.trim())
  known.set(k, now)
  // What went wrong isn't remembered, and neither is finding nothing.
  now.then(s => { if (!s.length) known.delete(k) }, () => known.delete(k))
  if (known.size > 200) known.delete(known.keys().next().value!)
  return now
}
/** Whether YouTube lets other sites play it. Unknown counts as yes. */
async function open(id: string) {
  try { return ![401, 403, 404].includes((await fetch(`https://www.youtube-nocookie.com/oembed?format=json&url=${encodeURIComponent(`https://youtu.be/${id}`)}`, { credentials: 'omit', signal: AbortSignal.timeout(5000) })).status) } catch { return true }
}
/** The video that is this song. `not` are ones that didn't work. */
export async function bestFor(q: string, s?: number, not: string[] = []): Promise<Song | null> {
  const all = (await searchSongs(q)).filter(x => !not.includes(x.id)).map((song, i) => ({ song, n: fits(song, q, s) - i * 0.03 })).filter(x => x.n > 0.25).sort((a, b) => b.n - a.n)
  for (const { song } of all.slice(0, 4)) if (await open(song.id)) return song
  return null
}

/** Spotify's own playback, for people with a linked account who'd rather have that. */
export const PREFER = 'voidsync-radio-spotify'
export const prefersSpotify = () => { try { return !!useSpotify.getState().link && localStorage.getItem(PREFER) === '1' } catch { return false } }
async function fromSpotify(kind: string, id: string): Promise<Found[]> {
  const { version } = useCompanion.getState(), linked = !!useSpotify.getState().link, own = prefersSpotify(), whole = kind === 'album' || kind === 'playlist'
  if (kind === 'track' || whole) {
    let songs: Found[] = []
    // A linked account knows all of a playlist, the public page the first hundred songs.
    if (linked && whole) songs = (await songsOf(kind, id).catch(() => [])).map(s => ({ ...s, find: { q: s.title.replace(' – ', ' ') } }))
    if (!songs.length && version) songs = await viaCompanion(`https://open.spotify.com/embed/${kind}/${id}`, undefined, true).then(r => r.text()).then(inSpotify, () => [])
    if (songs.length) return songs.map(({ find, ...s }) => (own || !canSearch() ? s : { ...s, find }))
  }
  const title = await nameOfSong(kind, id)
  return [{ url: spotifyUrl(kind, id), title, ...(kind === 'track' && title && !own && canSearch() && { find: { q: title } }) }]
}
/** Everything a link leads to: one song, or all of a playlist. Throws what's wrong in words for people. */
export async function songsBehind(raw: string): Promise<{ songs: Found[]; more?: boolean }> {
  const url = /^https?:/i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`, list = listIn(url)
  // A mix (RD…) is made for one person, so only the song it began with is certain.
  if (list && !(list.video && /^RD/.test(list.list))) {
    const { videos, more } = await videosOf(list)
    if (videos.length) return { songs: videos, more }
    if (!list.video) throw new Error('YouTube doesn’t say what’s in this playlist. It may be private.')
  }
  const set = url.match(/^https?:\/\/(?:www\.|m\.)?(soundcloud\.com\/[^/?#]+\/sets\/[^/?#]+)/i)?.[1]
  if (set) {
    if (!useCompanion.getState().version) throw new Error('SoundCloud playlists take the VoidSync companion. Single songs work without it.')
    const songs = await viaCompanion(`https://${set}`, undefined, true).then(r => r.text()).then(inSoundCloud, () => [])
    if (!songs.length) throw new Error('SoundCloud doesn’t say what’s in this playlist. Add its songs one by one.')
    return { songs }
  }
  const t = parseTrack(url)
  if (typeof t === 'string') throw new Error(t)
  if (t.spotify) return { songs: await fromSpotify(t.spotify.kind, t.spotify.id) }
  return { songs: [{ url: list?.video ? songUrl(list.video) : url }] }
}
