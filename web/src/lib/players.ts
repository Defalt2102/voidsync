/**
 * One way to steer every player a watchroom knows. YouTube, Vimeo and Twitch are told what to do by messages to their
 * frame, so none of their scripts run in this page. Others can only be shown (`playerFor` gives null).
 */
import { YOUTUBE } from './discordframe.ts'
import type { Playable } from './video.ts'

export interface Reading {
  /** null while it loads, stalls or shows an ad. */
  playing: boolean | null
  /** It never started, so it shows its own big play button. */
  idle: boolean
  ended: boolean; live: boolean; pos: number; duration: number; rate: number
  title?: string
  /** What the player itself said last, and when. `pos` goes on from there. */
  said: { pos: number; t: number }
}
export interface Player {
  read: () => Reading | null
  play: (refused: () => void) => void; pause: () => void; seek: (pos: number) => void; rate: (rate: number) => void
  destroy: () => void; onChange: () => void
  /** It can't be played here: it's gone, blocked in this country, or only allowed on its own site. */
  onFail?: () => void
  /** From 0 to 1, only for this person. */
  volume: (v: number) => void
  /** Can be moved by fractions of a second. */
  exact: boolean
  /** Runs a little faster or slower to make up for `off` seconds. */
  nudge: (off: number, rate: number) => void; readonly nudged: boolean
}

export function filePlayer(el: HTMLMediaElement): Player {
  const events = ['play', 'playing', 'pause', 'seeking', 'seeked', 'ended', 'ratechange', 'loadedmetadata'], heard = () => p.onChange()
  let refusedOnce = false
  /** The speed set by `nudge`, until the person picks one. */
  let nudge = 0
  const p: Player = {
    exact: true, get nudged() { return nudge > 0 && Math.abs(el.playbackRate - nudge) < 0.001 }, onChange: () => {},
    read: () => el.readyState < 1 ? null : {
      playing: el.paused ? false : el.readyState < 3 || el.seeking ? null : true, idle: refusedOnce && el.paused, ended: el.ended, live: el.duration === Infinity,
      pos: el.currentTime, duration: el.duration || 0, rate: el.playbackRate, said: { pos: el.currentTime, t: performance.now() },
    },
    play: refused => { el.play().then(() => { refusedOnce = false }, e => { if (e?.name === 'NotAllowedError') { refusedOnce = true; refused() } }) },
    pause: () => el.pause(), seek: pos => { el.currentTime = pos }, rate: r => { nudge = 0; el.playbackRate = r }, volume: v => { el.volume = v },
    nudge: (off, rate) => {
      const next = off ? rate * (1 + Math.max(-0.06, Math.min(0.06, off * 0.4))) : rate
      if (Math.abs(el.playbackRate - next) < 0.004) return
      nudge = off ? next : 0; el.playbackRate = next
    },
    destroy: () => { for (const e of events) el.removeEventListener(e, heard) },
  }
  for (const e of events) el.addEventListener(e, heard)
  return p
}

type Site = 'youtube' | 'vimeo' | 'twitch' | 'soundcloud' | 'spotify'
const ORIGIN: Record<Site, string> = { youtube: YOUTUBE, vimeo: 'https://player.vimeo.com', twitch: 'https://player.twitch.tv', soundcloud: 'https://w.soundcloud.com', spotify: 'https://open.spotify.com' }
/** Which way of steering fits, if any. Live channels and playlists run by themselves. */
export function siteOf(v: Playable): Site | null {
  const u = new URL(v.src)
  if (u.origin === ORIGIN.youtube) return u.pathname === '/embed/videoseries' ? null : 'youtube'
  if (u.origin === ORIGIN.vimeo) return 'vimeo'
  if (u.origin === ORIGIN.soundcloud) return 'soundcloud'
  if (u.origin === ORIGIN.spotify) return /^\/embed\/(track|episode)\//.test(u.pathname) ? 'spotify' : null
  return u.origin === ORIGIN.twitch && u.searchParams.has('video') ? 'twitch' : null
}
/** The frame's address, opened near the right spot so it needn't jump first. */
export function frameSrc(v: Playable, playing: boolean, pos: number, /** Without the site's own buttons, where it can do that. */ bare = false) {
  const u = new URL(v.src), site = siteOf(v), at = Math.floor(pos)
  if (site === 'soundcloud') { u.searchParams.set('auto_play', String(playing)); return u.href }
  if (site === 'spotify') return u.href
  u.searchParams.set('autoplay', /twitch|kick/.test(u.host) ? String(playing) : playing ? '1' : '0')
  if (site === 'youtube') { u.searchParams.set('enablejsapi', '1'); u.searchParams.set('origin', location.origin); if (at > 2) u.searchParams.set('start', String(at)); if (bare) { u.searchParams.set('controls', '0'); u.searchParams.set('iv_load_policy', '3'); u.searchParams.set('playsinline', '1') } }
  if (site === 'twitch' && at > 2) u.searchParams.set('time', `${at}s`)
  if (site === 'vimeo' && at > 2) u.hash = `t=${at}s`
  return u.href
}

export function framePlayer(frame: HTMLIFrameElement, site: Site): Player {
  const now = () => performance.now()
  let s: Reading | null = null
  const send = (m: unknown) => frame.contentWindow?.postMessage(m, ORIGIN[site])
  const youtube = (func: string, ...args: unknown[]) => send(JSON.stringify({ event: 'command', func, args, id: 1, channel: 'widget' }))
  const vimeo = (method: string, value?: unknown) => send(value === undefined ? { method } : { method, value })
  const soundcloud = (method: string, value?: unknown) => send(JSON.stringify({ method, value }))
  const twitch = (eventName: number, params?: unknown) => send({ eventName, params, namespace: 'twitch-embed-player-proxy' })
  const spotify = (command: string, o?: object) => send({ command, ...o })
  /** Spotify forgets a jump made before the song runs. */
  let jump: number | null = null, waiting = 0
  const know = (d: Partial<Reading>) => {
    s = { playing: null, idle: true, ended: false, live: false, pos: 0, duration: 0, rate: 1, said: { pos: 0, t: now() }, ...s, ...d }
    if (d.pos !== undefined) s.said = { pos: d.pos, t: now() }
    p.onChange()
  }
  /** Position and state often come apart. A position alone keeps the state. */
  const hear: Record<Site, (d: any) => void> = {
    youtube: d => {
      // 5 is about this browser and 153 about this page, so another version wouldn't help.
      if (d.event === 'onError') { if ([2, 100, 101, 150].includes(Number(d.info))) p.onFail?.(); return }
      const i = d.event === 'onStateChange' ? { playerState: d.info } : ['infoDelivery', 'initialDelivery'].includes(d.event) ? d.info : null
      if (!i) return
      const state = i.playerState, n: Partial<Reading> = {}
      if (typeof state === 'number') Object.assign(n, { playing: state === 1 ? true : [2, 0, 5, -1].includes(state) ? false : null, idle: state === -1 || state === 5, ended: state === 0 })
      if (typeof i.currentTime === 'number') n.pos = i.currentTime
      if (typeof i.duration === 'number') n.duration = i.duration
      if (typeof i.playbackRate === 'number') n.rate = i.playbackRate
      if (i.videoData) { n.live = !!i.videoData.isLive; if (i.videoData.title) n.title = i.videoData.title }
      if (Object.keys(n).length) know(n)
    },
    vimeo: d => {
      if (d.event === 'error' && /NotFound|Privacy|Password/i.test(String(d.data?.name))) return p.onFail?.()
      const v = d.data ?? {}, n: Partial<Reading> = {}
      if (d.event === 'ready') { for (const e of ['play', 'playing', 'pause', 'ended', 'timeupdate', 'seeking', 'seeked', 'bufferstart', 'bufferend', 'playbackratechange']) vimeo('addEventListener', e); vimeo('getVideoTitle'); return know({ playing: false }) }
      if (d.method === 'getVideoTitle') return typeof d.value === 'string' ? know({ title: d.value }) : undefined
      if (d.event === 'play' || d.event === 'playing' || d.event === 'bufferend') Object.assign(n, { playing: true, idle: false, ended: false })
      else if (d.event === 'timeupdate') { if (s?.playing === null) n.playing = true }
      else if (d.event === 'pause') Object.assign(n, { playing: false, idle: false })
      else if (d.event === 'ended') Object.assign(n, { playing: false, ended: true })
      else if (d.event === 'seeked') n.ended = false
      else if (d.event === 'bufferstart') { if (s?.playing) n.playing = null }
      else if (d.event !== 'seeking' && d.event !== 'playbackratechange') return
      if (typeof v.seconds === 'number') n.pos = v.seconds
      if (typeof v.duration === 'number') n.duration = v.duration
      if (typeof v.playbackRate === 'number') n.rate = v.playbackRate
      know(n)
    },
    // Times are in milliseconds. It never says how long a song is unless asked.
    soundcloud: d => {
      const v = d.value
      if (d.method === 'ready') { for (const e of ['play', 'pause', 'finish', 'playProgress', 'seek', 'error']) soundcloud('addEventListener', e); soundcloud('getDuration'); soundcloud('getCurrentSound'); return know({ playing: false }) }
      if (d.method === 'error') return p.onFail?.()
      if (!s) return
      if (d.method === 'getDuration' && typeof v === 'number') return know({ duration: v / 1000 })
      if (d.method === 'getCurrentSound' && v?.title) return know({ title: String(v.title) })
      const at = typeof v?.currentPosition === 'number' ? { pos: v.currentPosition / 1000 } : {}
      if (d.method === 'play') { if (!s.duration) { soundcloud('getDuration'); soundcloud('getCurrentSound') } return know({ playing: true, idle: false, ended: false, ...at }) }
      if (d.method === 'pause' && !s.ended) return know({ playing: false, idle: false, ...at })
      if (d.method === 'finish') return know({ playing: false, ended: true })
      if (d.method === 'playProgress') return know({ playing: true, idle: false, ended: false, ...at })
      if (d.method === 'seek') know({ ended: false, ...at })
    },
    // Times are in milliseconds. At the end it says neither "paused" nor "ended", it just arrives there.
    spotify: d => {
      const v = d.payload
      if (d.type === 'ready') return s ? undefined : know({ playing: false })
      if (d.type !== 'playback_update' || !v?.duration) return
      clearTimeout(waiting)
      const ended = v.position >= v.duration - 5
      if (jump !== null && !v.isBuffering && !v.isPaused && !ended) { const to = jump; jump = null; if (Math.abs(to - v.position / 1000) > 1) spotify('seek', { timestamp: to }) }
      know({ playing: ended ? false : v.isBuffering ? null : !v.isPaused, idle: false, ended, pos: v.position / 1000, duration: v.duration / 1000 })
    },
    twitch: d => {
      if (d.namespace !== 'twitch-embed-player-proxy' || d.eventName !== 'UPDATE_STATE' || !d.params) return
      const v = d.params, n: Partial<Reading> = {}
      if (v.playback) Object.assign(n, { playing: v.playback === 'Playing' ? true : v.playback === 'Buffering' ? null : false, ended: v.playback === 'Ended', ...(v.playback === 'Playing' && { idle: false }) })
      if (typeof v.currentTime === 'number' && v.currentTime !== s?.pos) n.pos = v.currentTime
      if (typeof v.duration === 'number') n.duration = v.duration
      if (Object.keys(n).length) know(n)
    },
  }
  const listen = (e: MessageEvent) => {
    if (e.source !== frame.contentWindow || e.origin !== ORIGIN[site]) return
    let d = e.data
    if (typeof d === 'string') { try { d = JSON.parse(d) } catch { return } }
    if (d && typeof d === 'object') hear[site](d)
  }
  addEventListener('message', listen)
  // YouTube starts talking once it has heard this, Vimeo answers it in case its "ready" was missed.
  const hello = setInterval(() => {
    if (s) return clearInterval(hello)
    if (site === 'youtube') send(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }))
    if (site === 'vimeo') vimeo('ping')
    // Answers once it's there, in case its "ready" was missed.
    if (site === 'soundcloud') for (const e of ['ready', 'play', 'pause', 'finish', 'playProgress', 'seek']) soundcloud('addEventListener', e)
  }, 300)
  const p: Player = {
    exact: false, nudged: false, nudge: () => {}, onChange: () => {},
    // Between two reports the video goes on.
    read: () => s && { ...s, pos: s.said.pos + (s.playing ? Math.min(2, (now() - s.said.t) / 1000) * s.rate : 0) },
    play: () => ({ youtube: () => youtube('playVideo'), vimeo: () => vimeo('play'), soundcloud: () => soundcloud('play'), twitch: () => twitch(3), spotify: () => {
      if (s && !s.idle && !s.ended) return spotify('resume')
      spotify('play')
      // It says nothing while it loads the song, and nothing if the browser wants a click first.
      clearTimeout(waiting); waiting = window.setTimeout(() => know({ playing: false, idle: true }), 6000)
      know({ playing: null, idle: false, ended: false })
    } })[site](),
    pause: () => ({ youtube: () => youtube('pauseVideo'), vimeo: () => vimeo('pause'), soundcloud: () => soundcloud('pause'), twitch: () => twitch(2), spotify: () => spotify('pause') })[site](),
    seek: pos => ({ youtube: () => youtube('seekTo', pos, true), vimeo: () => vimeo('setCurrentTime', pos), soundcloud: () => soundcloud('seekTo', Math.round(pos * 1000)), twitch: () => twitch(4, pos), spotify: () => { if (!s || s.idle || s.ended) jump = pos; else spotify('seek', { timestamp: pos }) } })[site](),
    rate: r => { if (site === 'youtube') youtube('setPlaybackRate', r); if (site === 'vimeo') vimeo('setPlaybackRate', r) },
    volume: v => { if (site === 'youtube') youtube('setVolume', Math.round(v * 100)); if (site === 'vimeo') vimeo('setVolume', v); if (site === 'soundcloud') soundcloud('setVolume', Math.round(v * 100)) },
    destroy: () => { removeEventListener('message', listen); clearInterval(hello); clearTimeout(waiting) },
  }
  return p
}
