/**
 * Streaming one's screen or webcam to others, and watching. Picture and sound go straight from browser to browser, one connection for
 * each viewer (lib/broadcast.ts). The server only says who's live (server/stream.ts). A stream lives here, not in the block, so it
 * goes on on other boards. What it sounds like is put together in lib/mix.ts, from the devices in lib/devices.ts.
 */
import { canDraw } from '../lib/honest.ts'
import { create } from 'zustand'
import type { Audience, Live } from '../../../shared/types.ts'
import { get } from '../lib/api.ts'
import { broadcast, type Broadcast } from '../lib/broadcast.ts'
import { receive, type Hearing, type Signal } from '../lib/cast.ts'
import { openCam, openSound, useDevices, whyNot } from '../lib/devices.ts'
import { onLive, onReconnect, sendLive } from '../lib/live.ts'
import { mix, type Part } from '../lib/mix.ts'
import { upload } from '../lib/upload.ts'
import { deskId, desks } from './desks.ts'
import { useSession } from './session.ts'
import { toast } from './ui.ts'

export const HEIGHTS = [720, 1080, 1440, 0] as const, RATES = [15, 30, 60] as const
/** `height` 0 is as big as the screen is. `sharp` keeps text readable: always `READ`. `more` is a second sound device beside the microphone, `cam` a webcam in the corner. */
export interface Quality { height: number; fps: number; sharp: boolean; sound: boolean; mic: boolean; more: boolean; cam: boolean }
/** What the picture is. */
export type What = 'screen' | 'cam'
export const READ = { height: 0, fps: 5, sharp: true }
const KEY = 'voidsync-stream', USUAL: Quality = { height: 1080, fps: 30, sharp: false, sound: true, mic: false, more: false, cam: false }
export function usual(): Quality {
  try {
    const q = { ...USUAL, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }
    if (q.sharp) return { ...q, ...READ }
    return HEIGHTS.includes(q.height) && RATES.includes(q.fps) ? q : USUAL
  } catch { return USUAL }
}
export const remember = ({ height, fps, sharp, sound, mic, more, cam }: Quality) => { try { localStorage.setItem(KEY, JSON.stringify({ height, fps, sharp, sound, mic, more, cam })) } catch { /* private mode */ } }

export interface Mine extends Quality { peer: string; to: Audience; title: string; what: What; stream: MediaStream; /** The webcam in the corner. */ face: MediaStream | null; /** Whether what's shared has sound at all. */ heard: boolean }
/** `lives` is everyone this person may watch. `who` is whom they show theirs, once they chose. `wanted`: someone whose stream was asked for from elsewhere. */
export const useStreams = create<{ lives: Live[]; loaded: boolean; mine: Mine | null; who: Audience | null; wanted: number | null }>(() => ({ lives: [], loaded: false, mine: null, who: null, wanted: null }))
export const canStream = () => !!navigator.mediaDevices?.getDisplayMedia && 'RTCPeerConnection' in window
export const canCam = () => !!navigator.mediaDevices?.getUserMedia && 'RTCPeerConnection' in window

const WHO = () => `voidsync-stream-who-${useSession.getState().me?.id}`
function chosen(): Audience | null {
  try { const a = JSON.parse(localStorage.getItem(WHO()) ?? 'null'); return a && (['everyone', 'friends'].includes(a.kind) || (a.kind === 'people' && Array.isArray(a.people)) || (a.kind === 'board' && a.desk)) ? a : null } catch { return null }
}
export const wording = (a: Audience) => (a.kind === 'everyone' ? 'everyone' : a.kind === 'friends' ? 'your friends' : a.kind === 'people' ? `${a.people.length} ${a.people.length === 1 ? 'friend' : 'friends'} you picked` : `everyone on “${desks.use.getState().all[a.desk]?.name ?? 'a shared board'}”`)
/** Until someone chooses: those on the shared board they're on, or their friends. Never everyone unasked. */
export function audienceOn(who: Audience | null, board: string | undefined): Audience {
  const there = deskId(board)
  if (who && (who.kind !== 'board' || desks.use.getState().all[who.desk])) return who
  return there ? { kind: 'board', desk: there } : { kind: 'friends' }
}
/** Counts for the next stream, and at once for the one that's on. */
export function setAudience(to: Audience) {
  try { localStorage.setItem(WHO(), JSON.stringify(to)) } catch { /* private mode */ }
  const { mine } = useStreams.getState()
  useStreams.setState({ who: to, ...(mine && { mine: { ...mine, to } }) })
  announce()
}

let asked = false
export function needStreams() { if (!asked) { asked = true; void load() } }
async function load() { try { useStreams.setState({ lives: await get<Live[]>('/streams'), loaded: true }) } catch { asked = false } }
/** Said again on every new connection, so a short break doesn't end it. */
onReconnect(() => { announce(); if (asked) void load() })
useSession.subscribe((s, p) => { if (s.me?.id !== p.me?.id) { stopStream(); asked = false; useStreams.setState({ lives: [], loaded: false, who: chosen(), wanted: null }) } })
useStreams.setState({ who: chosen() })

/* ---------- Being live ---------- */

/** What runs behind one's own stream. `mic`, `more` and `cam` are devices that are open right now. */
interface Studio { sound: ReturnType<typeof mix>; cast: Broadcast; mic?: MediaStream; more?: MediaStream }
let studio: Studio | null = null, clock = 0

const video = (m = useStreams.getState().mine) => m?.stream.getVideoTracks()[0]
/** What others read under the picture. */
function announce() {
  const m = useStreams.getState().mine, v = video(m)?.getSettings()
  if (m) sendLive({ t: 'stream', peer: m.peer, live: { to: m.to, height: Math.max(1, Math.round(v?.height ?? (m.height || 1080))), fps: m.fps, sound: (m.sound && m.heard) || m.more, mic: m.mic, ...((m.what === 'cam' || m.face) && { cam: m.what === 'cam' ? 'large' : 'small' }), title: m.title } })
}
const size = (q: Quality): MediaTrackConstraints => ({ frameRate: { ideal: q.fps, max: q.fps }, ...(q.height && { height: { max: q.height }, width: { max: Math.round(q.height * 21 / 9) } }) })
async function choose(q: Quality, what: What): Promise<MediaStream | null> {
  if (what === 'cam') return openCam(Math.min(1080, q.height || 1080), Math.max(24, q.fps)).catch(e => { throw new Error(whyNot(e, 'cam')) })
  try {
    return await navigator.mediaDevices.getDisplayMedia({ video: size(q), audio: q.sound && { echoCancellation: false, noiseSuppression: false, autoGainControl: false, restrictOwnAudio: true }, systemAudio: 'include', surfaceSwitching: 'include' } as DisplayMediaStreamOptions)
  } catch (e) {
    if ((e as Error).name === 'NotAllowedError' || (e as Error).name === 'AbortError') return null
    throw new Error('This browser couldn’t share the screen.')
  }
}
/** Enough for the size, so a game stays sharp, without filling the line for nothing. It goes out once for each viewer, so with more of them each gets a bit less. */
function rate(q: Quality) {
  const viewers = useStreams.getState().lives.find(l => l.peer === useStreams.getState().mine?.peer)?.viewers ?? 0
  return { kbps: Math.round(({ 720: 3500, 1080: 6000, 1440: 10_000, 0: 12_000 }[q.height] ?? 6000) * (q.fps === 60 ? 1.5 : q.fps < 30 ? 0.7 : 1) * (viewers > 5 ? 0.65 : viewers > 2 ? 0.8 : 1)), fps: q.fps, sharp: q.sharp }
}
function take(stream: MediaStream, q: Quality) {
  const v = stream.getVideoTracks()[0]
  v.contentHint = q.sharp ? 'detail' : 'motion'
  v.onended = stopStream
  studio!.sound.put('screen', stream, q.sound)
}
export const drop = (s?: MediaStream | null) => { for (const t of s?.getTracks() ?? []) { t.onended = null; t.stop() } }
const change = (p: Partial<Mine>) => useStreams.setState(s => (s.mine ? { mine: { ...s.mine, ...p } } : s))

/** The webcam, for its streamer alone. It goes to `goLive` once they like what they see, or to `drop`. */
export const lookFirst = () => choose(usual(), 'cam') as Promise<MediaStream>
/** Has to come from a click. False if the person changed their mind. `ready` is what they saw beforehand, see `lookFirst`. */
export async function goLive(to: Audience, title: string, q: Quality, what: What = 'screen', ready?: MediaStream): Promise<boolean> {
  const stream = ready ?? await choose(q, what)
  if (!stream) return false
  stopStream()
  const sound = mix(), peer = crypto.randomUUID()
  studio = { sound, cast: broadcast(sound.track, stream.getVideoTracks()[0], rate(q)) }
  take(stream, q)
  remember(q)
  useStreams.setState({ mine: { ...q, mic: false, more: false, cam: false, peer, to, title, what, stream, face: null, heard: stream.getAudioTracks().length > 0 } })
  announce()
  // The stream is on already while the browser may still be asking for these.
  void Promise.all([q.mic && setSource('mic', true), q.more && useDevices.getState().picks.more && setSource('more', true), q.cam && what === 'screen' && setCam(true)])
  clearInterval(clock)
  clock = window.setInterval(shoot, 20_000)
  setTimeout(shoot, 1200)
  return true
}
export function stopStream() {
  const { mine } = useStreams.getState()
  if (!mine) return
  clearInterval(clock)
  sendLive({ t: 'stream', peer: mine.peer, live: null })
  studio?.cast.close(); studio?.sound.close()
  for (const s of [mine.stream, mine.face, studio?.mic, studio?.more]) drop(s)
  studio = null
  useStreams.setState({ mine: null })
}
/** Another window or screen, or the webcam, without interrupting anyone. */
export async function switchSource(what: What = 'screen') {
  const m = useStreams.getState().mine
  if (!m) return
  // The corner goes first. While it has the same webcam open, the browser would only give its small size.
  if (what === 'cam' && m.face) await setCam(false)
  const stream = await choose(m, what).catch(e => { if (m.face) void setCam(true); throw e })
  if (!stream) return
  const now = useStreams.getState().mine
  if (now?.peer !== m.peer) return drop(stream)
  take(stream, now)
  await studio?.cast.show(stream.getVideoTracks()[0])
  drop(now.stream)
  change({ stream, what, heard: stream.getAudioTracks().length > 0 })
  announce(); setTimeout(shoot, 800)
}
export async function setQuality(p: Partial<Pick<Quality, 'height' | 'fps' | 'sharp'>>) {
  const m = useStreams.getState().mine
  if (!m) return
  const next = { ...m, ...p }, v = video(m)
  change(p); remember({ ...usual(), ...p })
  if (v) { v.contentHint = next.sharp ? 'detail' : 'motion'; await v.applyConstraints(size(next)).catch(() => {}) }
  await studio?.cast.rate(rate(next))
  setTimeout(announce, 300)
}
export function setSound(on: boolean) { studio?.sound.turn('screen', on); change({ sound: on }); announce() }
/** The microphone, or the second device beside it. Also after another one was picked, which takes the place of the old one. */
export async function setSource(use: 'mic' | 'more', on: boolean) {
  const at = studio
  if (!at) return
  drop(at[use]); at[use] = undefined; at.sound.put(use, null)
  if (on) try {
    const stream = await openSound(use)
    // It may have ended, or been turned on twice, while the browser was asking.
    if (studio !== at || at[use]) return drop(stream)
    at[use] = stream; at.sound.put(use, stream)
    stream.getAudioTracks()[0].onended = () => { toast(`${use === 'mic' ? 'Your microphone' : `“${useDevices.getState().picks.more?.name}”`} was unplugged.`); void setSource(use, false) }
  } catch (e) { on = false; toast(whyNot(e, use)) }
  change({ [use]: on }); announce()
}
let opening = false
/** The webcam in the corner. */
export async function setCam(on: boolean) {
  const at = studio
  if (!at || opening) return
  const old = useStreams.getState().mine?.face
  let face: MediaStream | null = null
  if (on) try {
    opening = true
    face = await openCam(360, 24)
    if (studio !== at) return drop(face)
    face.getVideoTracks()[0].onended = () => { toast('Your webcam was unplugged.'); void setCam(false) }
  } catch (e) { toast(whyNot(e, 'cam')) } finally { opening = false }
  await at.cast.beside(face?.getVideoTracks()[0] ?? null)
  drop(old)
  change({ face, cam: !!face }); announce()
}
/** How loud a part of one's own stream is right now, from 0 to 1. */
export const loudness = (part: Part) => studio?.sound.level(part) ?? 0
/** The small picture others see before they tune in. The player for it only lives that long, or it would cost as much as watching. */
async function shoot() {
  const m = useStreams.getState().mine
  if (!m || !canDraw()) return
  const v = document.createElement('video')
  v.muted = v.playsInline = true; v.srcObject = m.stream
  try {
    await Promise.race([v.play(), new Promise((_, no) => setTimeout(no, 3000))])
    if (!v.videoWidth) return
    const c = document.createElement('canvas'), f = Math.min(1, 400 / v.videoWidth)
    c.width = Math.max(1, Math.round(v.videoWidth * f)); c.height = Math.max(1, Math.round(v.videoHeight * f))
    c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height)
    c.toBlob(b => { if (b && b.size < 80_000) upload('PUT', `/streams/${m.peer}/preview`, b).catch(() => {}) }, 'image/jpeg', 0.6)
  } catch { /* The next one. */ } finally { v.pause(); v.srcObject = null }
}
addEventListener('pagehide', stopStream)

async function answer(to: number, viewer: string, s: Signal) {
  const m = useStreams.getState().mine
  if (!m || !studio) return
  if (s.end) return studio.cast.leave(viewer)
  if (s.join) return studio.cast.join(viewer, data => sendLive({ t: 'stream-signal', to, peer: viewer, from: m.peer, data }), !!s.both)
  await studio.cast.hear(viewer, s)
}
let said = 0
// With more or fewer viewers, each gets less or more.
useStreams.subscribe((s, p) => { if (s.mine && s.lives !== p.lives) { const r = rate(s.mine); if (r.kbps !== said) { said = r.kbps; void studio?.cast.rate(r) } } })

/* ---------- Watching ---------- */

export type Seeing = Hearing | 'full'
const watching = new Map<string, (s: Signal & { full?: true }) => void>()
/** Watches someone, until the returned function is called. */
export function watch(live: Live, got: (s: MediaStream) => void, told: (s: Seeing) => void, face: (s: MediaStream) => void) {
  // The webcam is always the third thing that comes, see join in lib/broadcast.ts.
  const me = crypto.randomUUID(), r = receive(data => sendLive({ t: 'stream-signal', to: live.user.id, peer: live.peer, from: me, data }), (s, e) => (e.transceiver.mid === '2' ? face(new MediaStream([e.track])) : got(s)), told, { join: true, both: true })
  const again = onReconnect(() => setTimeout(r.join, 800))
  const stop = () => { watching.delete(me); again(); r.stop() }
  watching.set(me, s => { if (s.full) { stop(); told('full') } else r.hear(s) })
  return stop
}

onLive(e => {
  if (e.t === 'stream-on') return useStreams.setState(s => ({ lives: s.lives.some(l => l.peer === e.live.peer) ? s.lives.map(l => (l.peer === e.live.peer ? e.live : l)) : [...s.lives, e.live] }))
  if (e.t === 'stream-off') return useStreams.setState(s => ({ lives: s.lives.filter(l => l.peer !== e.peer) }))
  const { mine } = useStreams.getState()
  if (e.t === 'stream-refused' && mine?.peer === e.peer) { stopStream(); return toast(e.elsewhere ? 'You went live somewhere else, so this stream ended.' : 'Your stream ended, as you’re not on the board it was for anymore.') }
  if (e.t !== 'stream-signal' || !e.data || typeof e.data !== 'object') return
  if (mine?.peer === e.peer) void answer(e.by, e.from, e.data as Signal).catch(() => {})
  else watching.get(e.peer)?.(e.data as Signal)
})
