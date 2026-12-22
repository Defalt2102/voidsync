/** Spotify for linked accounts: what's in an album, what's playing, and a player for whole songs (Premium only). */
import type { JamSong } from '../../../shared/types.ts'
import type { Player, Reading } from './players.ts'
import { spotifyToken, useSpotify } from '../state/spotify.ts'

export class SpotifyError extends Error {
  status: number; /** Seconds until it may be asked again. */ wait: number
  constructor(status: number, message: string, wait = 0) { super(message); this.status = status; this.wait = wait }
}
async function ask(path: string, init: { method?: string; body?: unknown } = {}, again = true): Promise<any> {
  const token = await spotifyToken()
  const res = await fetch(`https://api.spotify.com/v1${path}`, { method: init.method, headers: { Authorization: `Bearer ${token}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}) }, body: init.body ? JSON.stringify(init.body) : undefined, signal: AbortSignal.timeout(15_000) }).catch(() => { throw new SpotifyError(0, 'Can’t reach Spotify right now.') })
  if (res.status === 401 && again) { await spotifyToken(true); return ask(path, init, false) }
  const body = await res.json().catch(() => null)
  if (res.ok) return body
  throw new SpotifyError(res.status, res.status === 429 ? 'Spotify is asked too often right now. Try again later.' : res.status === 403 ? 'Spotify doesn’t allow this for your account.' : 'Spotify couldn’t do that.', Number(res.headers.get('Retry-After')) || 0)
}

const named = (t: any) => [t.name, (t.artists ?? []).map((a: any) => a.name).join(', ') || t.show?.name].filter(Boolean).join(' – ').slice(0, 200)
const address = (t: any) => `https://open.spotify.com/${t.type}/${t.id}`
/** The songs of an album or playlist, up to 300. */
export async function songsOf(kind: 'album' | 'playlist', id: string) {
  const songs: { url: string; title: string }[] = []
  for (let offset = 0; offset < 300; offset += 50) {
    const page = await ask(kind === 'album' ? `/albums/${id}/tracks?limit=50&offset=${offset}` : `/playlists/${id}/items?limit=50&offset=${offset}`)
    for (const i of page?.items ?? []) { const t = kind === 'album' ? i : i?.item ?? i?.track; if (t?.id && /^(track|episode)$/.test(t.type) && t.name && !t.is_local) songs.push({ url: address(t), title: named(t) }) }
    if (!page?.next) break
  }
  return songs
}
/** What a song is called. Anyone may ask Spotify this, and with a linked account the artist comes along. */
export async function nameOfSong(kind: string, id: string): Promise<string | undefined> {
  try {
    if (useSpotify.getState().link && kind === 'track') return named(await ask(`/tracks/${id}`))
  } catch { /* the public way still works */ }
  try { return (await (await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(`https://open.spotify.com/${kind}/${id}`)}`)).json()).title?.slice(0, 200) || undefined } catch { return undefined }
}
/** What this account is playing, on whichever device. */
export async function playingNow(): Promise<JamSong | null> {
  const s = await ask('/me/player?additional_types=track,episode'), t = s?.item
  if (!t?.id) return null
  return { title: t.name.slice(0, 300), artist: ((t.artists ?? []).map((a: any) => a.name).join(', ') || t.show?.name || '').slice(0, 300), cover: (t.album?.images ?? t.images)?.[0]?.url ?? null, url: address(t), pos: (s.progress_ms ?? 0) / 1000, duration: t.duration_ms / 1000, playing: !!s.is_playing }
}

/* One device per tab. Spotify's script offers it, and connects to it. */
interface Sdk {
  connect: () => Promise<boolean>; disconnect: () => void; activateElement: () => Promise<void>
  addListener: (e: string, f: (x: any) => void) => void; removeListener: (e: string, f?: (x: any) => void) => void
  getCurrentState: () => Promise<any>; pause: () => Promise<void>; resume: () => Promise<void>; seek: (ms: number) => Promise<void>; setVolume: (v: number) => Promise<void>
}
let device: Promise<{ sdk: Sdk; id: string }> | null = null, refused = () => {}
const script = () => new Promise<void>((done, fail) => {
  const w = window as any
  if (w.Spotify) return done()
  w.onSpotifyWebPlaybackSDKReady = done
  const el = document.createElement('script')
  el.src = 'https://sdk.scdn.co/spotify-player.js'
  el.onerror = () => { el.remove(); fail(new Error('Spotify’s player didn’t load. A blocker in this browser may be in the way.')) }
  document.head.append(el)
})
/** This stays that way until the page is loaded again or Spotify is linked anew. */
const give = (trouble: string) => { useSpotify.setState({ trouble }); device?.then(d => d.sdk.disconnect(), () => {}); device = null }
function connect() {
  return device ??= script().then(() => new Promise<{ sdk: Sdk; id: string }>((done, fail) => {
    const sdk: Sdk = new (window as any).Spotify.Player({ name: 'VoidSync', volume: 0.7, getOAuthToken: (cb: (t: string) => void) => { spotifyToken().then(cb, () => {}) } })
    const no = (e: string, why: string) => sdk.addListener(e, () => { fail(new Error(why)); give(why) })
    no('account_error', 'Whole songs need Spotify Premium.')
    no('authentication_error', 'Spotify didn’t accept the sign-in. Link it again under Connections in your settings.')
    no('initialization_error', 'This browser can’t play Spotify’s protected songs.')
    sdk.addListener('ready', d => done({ sdk, id: d.device_id }))
    sdk.addListener('autoplay_failed', () => refused())
    setTimeout(() => fail(new Error('Spotify’s player didn’t start.')), 20_000)
    sdk.connect().then(ok => { if (!ok) fail(new Error('Spotify’s player didn’t start.')) }, fail)
  })).catch(e => { device = null; throw e })
}
useSpotify.subscribe((s, p) => { if (!s.link && p.link) { device?.then(d => d.sdk.disconnect(), () => {}); device = null } })

export interface Heard { title: string; cover: string | null }
/** Plays one song through the linked account. `lost`: Spotify went on elsewhere, such as on their phone. */
export function linkedPlayer(kind: string, id: string, on: { heard: (h: Heard) => void; lost: () => void; failed: (why: string) => void }): Player {
  const uri = `spotify:${kind}:${id}`
  let s: Reading | null = null, d: { sdk: Sdk; id: string } | null = null, over = false, loud = 0.7
  /** 0 until it was asked to play, then when that was. */
  let asked = 0, started = false, from = 0, mine = uri
  const know = (n: Partial<Reading>) => {
    s = { playing: false, idle: true, ended: false, live: false, pos: 0, duration: 0, rate: 1, said: { pos: 0, t: performance.now() }, ...s, ...n }
    s.said = { pos: s.pos, t: performance.now() }
    p.onChange()
  }
  function hear(x: any) {
    if (over || !asked) return
    const t = x?.track_window?.current_track, wait = performance.now() - asked
    if (!t) { if (started && !s!.ended) { started = false; asked = 0; know({ playing: false, idle: true }); on.lost() } return }
    // Spotify may play another release of the same song.
    const ours = t.uri === mine || t.linked_from?.uri === uri
    if (!started) {
      if (!ours && wait < 4000) return
      if (x.paused && wait < 6000) return
      started = true; mine = t.uri
      on.heard({ title: named(t), cover: t.album?.images?.at(-1)?.url && [...t.album.images].sort((a: any, b: any) => (b.width ?? 0) - (a.width ?? 0))[0].url })
    } else if (!ours) {
      // It ran on into something else after the end, or they chose another song in Spotify.
      if (s!.pos > s!.duration - 5) { void d?.sdk.pause(); return know({ playing: false, ended: true, pos: s!.duration }) }
      started = false; asked = 0; know({ playing: false, idle: true }); return on.lost()
    }
    if (x.paused && x.position === 0 && (s!.ended || s!.pos > s!.duration - 5) && s!.duration) return s!.ended ? undefined : know({ playing: false, ended: true, pos: s!.duration })
    know({ playing: x.loading ? null : !x.paused, idle: false, ended: false, pos: x.position / 1000, duration: x.duration / 1000 })
  }
  async function begin() {
    if (!d || (asked && performance.now() - asked < 8000)) return
    asked = performance.now(); started = false
    know({ playing: null, idle: false, ended: false })
    try { await ask(`/me/player/play?device_id=${d.id}`, { method: 'PUT', body: { uris: [uri], position_ms: Math.round(from * 1000) } }) } catch (e) {
      if (over) return
      const status = e instanceof SpotifyError ? e.status : 0
      asked = 0; know({ playing: false, idle: true })
      if (status === 403) return on.failed('Whole songs need Spotify Premium.')
      if (status === 429) on.failed((e as Error).message)
    }
  }
  const p: Player = {
    exact: false, nudged: false, nudge: () => {}, rate: () => {}, onChange: () => {},
    read: () => s && { ...s, pos: s.said.pos + (s.playing ? Math.min(2, (performance.now() - s.said.t) / 1000) : 0) },
    play: no => { refused = no; void d?.sdk.activateElement().catch(() => {}); if (started && !s?.ended) void d?.sdk.resume(); else void begin() },
    pause: () => { if (started) void d?.sdk.pause() },
    seek: pos => { from = pos; if (started && !s?.ended) void d?.sdk.seek(Math.round(pos * 1000)) },
    volume: v => { loud = v; void d?.sdk.setVolume(v) },
    destroy: () => { over = true; clearInterval(timer); d?.sdk.removeListener('player_state_changed', hear); if (asked) void d?.sdk.pause().catch(() => {}) },
  }
  const timer = setInterval(() => void d?.sdk.getCurrentState().then(hear, () => {}), 1000)
  connect().then(x => { if (over) return; d = x; void x.sdk.setVolume(loud); x.sdk.addListener('player_state_changed', hear); know({}) }, e => { if (!over) on.failed((e as Error).message) })
  return p
}
