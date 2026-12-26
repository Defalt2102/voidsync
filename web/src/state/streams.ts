/**
 * Streaming one's screen to others, and watching. Picture and sound go straight from browser to browser, one connection for each
 * viewer. The server only says who's live (server/stream.ts). A stream lives here, not in the block, so it goes on on other boards.
 */
import { canDraw } from '../lib/honest.ts'
import { create } from 'zustand'
import type { Audience, Live } from '../../../shared/types.ts'
import { get } from '../lib/api.ts'
import { line, receive, stereo, type Hearing, type Signal } from '../lib/cast.ts'
import { onLive, onReconnect, sendLive } from '../lib/live.ts'
import { upload } from '../lib/upload.ts'
import { deskId, desks } from './desks.ts'
import { useSession } from './session.ts'
import { toast } from './ui.ts'

export const HEIGHTS = [720, 1080, 1440, 0] as const, RATES = [15, 30, 60] as const
/** `height` 0 is as big as the screen is. `sharp` keeps text readable: always `READ`. */
export interface Quality { height: number; fps: number; sharp: boolean; sound: boolean; mic: boolean }
export const READ = { height: 0, fps: 5, sharp: true }
const KEY = 'voidsync-stream', USUAL: Quality = { height: 1080, fps: 30, sharp: false, sound: true, mic: false }
export function usual(): Quality {
  try {
    const q = { ...USUAL, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }
    if (q.sharp) return { ...q, ...READ }
    return HEIGHTS.includes(q.height) && RATES.includes(q.fps) ? q : USUAL
  } catch { return USUAL }
}
export const remember = (q: Quality) => { try { localStorage.setItem(KEY, JSON.stringify(q)) } catch { /* private mode */ } }

export interface Mine extends Quality { peer: string; to: Audience; title: string; stream: MediaStream; /** Whether what's shared has sound at all. */ heard: boolean }
/** `lives` is everyone this person may watch. `who` is whom they show theirs, once they chose. `wanted`: someone whose stream was asked for from elsewhere. */
export const useStreams = create<{ lives: Live[]; loaded: boolean; mine: Mine | null; who: Audience | null; wanted: number | null }>(() => ({ lives: [], loaded: false, mine: null, who: null, wanted: null }))
export const canStream = () => !!navigator.mediaDevices?.getDisplayMedia && 'RTCPeerConnection' in window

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

let sound: { all: AudioContext; out: MediaStreamAudioDestinationNode; screen?: MediaStreamAudioSourceNode; mic?: { node: MediaStreamAudioSourceNode; stream: MediaStream } } | null = null
const viewers = new Map<string, ReturnType<typeof line>>()
let clock = 0, eye: HTMLVideoElement | null = null

const video = (m = useStreams.getState().mine) => m?.stream.getVideoTracks()[0]
/** What others read under the picture. */
function announce() {
  const m = useStreams.getState().mine, v = video(m)?.getSettings()
  if (m) sendLive({ t: 'stream', peer: m.peer, live: { to: m.to, height: Math.max(1, Math.round(v?.height ?? (m.height || 1080))), fps: m.fps, sound: m.sound && m.heard, mic: m.mic, title: m.title } })
}
const size = (q: Quality): MediaTrackConstraints => ({ frameRate: { ideal: q.fps, max: q.fps }, ...(q.height && { height: { max: q.height }, width: { max: Math.round(q.height * 21 / 9) } }) })
async function choose(q: Quality): Promise<MediaStream | null> {
  try {
    return await navigator.mediaDevices.getDisplayMedia({ video: size(q), audio: q.sound && { echoCancellation: false, noiseSuppression: false, autoGainControl: false, restrictOwnAudio: true }, systemAudio: 'include', surfaceSwitching: 'include' } as DisplayMediaStreamOptions)
  } catch (e) {
    if ((e as Error).name === 'NotAllowedError' || (e as Error).name === 'AbortError') return null
    throw new Error('This browser couldn’t share the screen.')
  }
}
/** Enough for the size, so a game stays sharp, without filling the line for nothing. */
const kbps = (q: Quality) => ({ 720: 3000, 1080: 5000, 1440: 8500, 0: 10_000 }[q.height] ?? 5000) * (q.fps === 60 ? 1.5 : q.fps < 30 ? 0.7 : 1)
async function tune(l: ReturnType<typeof line>) {
  const q = useStreams.getState().mine, s = l.pc.getSenders().find(s => s.track?.kind === 'video')
  if (!q || !s) return
  const p = s.getParameters()
  if (!p.encodings?.length) return
  p.encodings[0].maxBitrate = kbps(q) * 1000; p.encodings[0].maxFramerate = q.fps
  p.degradationPreference = q.sharp ? 'maintain-resolution' : 'maintain-framerate'
  await s.setParameters(p).catch(() => {})
}
function take(stream: MediaStream, q: Quality) {
  const v = stream.getVideoTracks()[0]
  v.contentHint = q.sharp ? 'detail' : 'motion'
  v.onended = stopStream
  sound!.screen?.disconnect(); sound!.screen = undefined
  if (stream.getAudioTracks().length) { sound!.screen = sound!.all.createMediaStreamSource(stream); if (q.sound) sound!.screen.connect(sound!.out) }
}
const drop = (s: MediaStream) => { for (const t of s.getTracks()) { t.onended = null; t.stop() } }

/** Has to come from a click. False if the person changed their mind. */
export async function goLive(to: Audience, title: string, q: Quality): Promise<boolean> {
  const stream = await choose(q)
  if (!stream) return false
  stopStream()
  const all = new AudioContext({ latencyHint: 'interactive' })
  sound = { all, out: all.createMediaStreamDestination() }
  void all.resume()
  take(stream, q)
  remember(q)
  useStreams.setState({ mine: { ...q, mic: false, peer: crypto.randomUUID(), to, title, stream, heard: stream.getAudioTracks().length > 0 } })
  eye = Object.assign(document.createElement('video'), { muted: true, srcObject: stream, playsInline: true })
  void eye.play().catch(() => {})
  announce()
  if (q.mic) await setMic(true)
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
  for (const l of viewers.values()) l.pc.close()
  viewers.clear()
  drop(mine.stream)
  if (sound?.mic) drop(sound.mic.stream)
  void sound?.all.close(); sound = null
  if (eye) eye.srcObject = null
  eye = null
  useStreams.setState({ mine: null })
}
/** Another window or screen, without interrupting anyone. */
export async function switchSource() {
  const m = useStreams.getState().mine
  if (!m) return
  const stream = await choose(m)
  if (!stream) return
  const now = useStreams.getState().mine
  if (now?.peer !== m.peer) return drop(stream)
  take(stream, now)
  await Promise.all([...viewers.values()].map(l => l.pc.getSenders().find(s => s.track?.kind === 'video')?.replaceTrack(stream.getVideoTracks()[0]).catch(() => {})))
  drop(now.stream)
  if (eye) { eye.srcObject = stream; void eye.play().catch(() => {}) }
  useStreams.setState({ mine: { ...now, stream, heard: stream.getAudioTracks().length > 0 } })
  announce(); setTimeout(shoot, 800)
}
export async function setQuality(p: Partial<Pick<Quality, 'height' | 'fps' | 'sharp'>>) {
  const m = useStreams.getState().mine
  if (!m) return
  const next = { ...m, ...p }, v = video(m)
  useStreams.setState({ mine: next })
  remember({ height: next.height, fps: next.fps, sharp: next.sharp, sound: next.sound, mic: next.mic })
  if (v) { v.contentHint = next.sharp ? 'detail' : 'motion'; await v.applyConstraints(size(next)).catch(() => {}) }
  await Promise.all([...viewers.values()].map(tune))
  setTimeout(announce, 300)
}
export function setSound(on: boolean) {
  const m = useStreams.getState().mine
  if (!m || !sound) return
  sound.screen?.disconnect()
  if (on) sound.screen?.connect(sound.out)
  useStreams.setState({ mine: { ...m, sound: on } })
  announce()
}
export async function setMic(on: boolean) {
  if (!useStreams.getState().mine || !sound) return
  if (sound.mic) { sound.mic.node.disconnect(); drop(sound.mic.stream); sound.mic = undefined }
  if (on) try {
    const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
    // It may have ended while the browser was asking.
    if (!sound || sound.mic) return drop(mic)
    const node = sound.all.createMediaStreamSource(mic)
    node.connect(sound.out)
    sound.mic = { node, stream: mic }
    mic.getAudioTracks()[0].onended = () => void setMic(false)
  } catch { on = false; toast('Your microphone couldn’t be used. Allow it in the browser and try again.') }
  const m = useStreams.getState().mine
  if (m) { useStreams.setState({ mine: { ...m, mic: on } }); announce() }
}
/** The small picture others see before they tune in. */
function shoot() {
  const m = useStreams.getState().mine, v = eye
  if (!m || !v?.videoWidth || !canDraw()) return
  const c = document.createElement('canvas'), f = Math.min(1, 400 / v.videoWidth)
  c.width = Math.max(1, Math.round(v.videoWidth * f)); c.height = Math.max(1, Math.round(v.videoHeight * f))
  c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height)
  c.toBlob(b => { if (b && b.size < 80_000) upload('PUT', `/streams/${m.peer}/preview`, b).catch(() => {}) }, 'image/jpeg', 0.6)
}
addEventListener('pagehide', stopStream)

async function answer(to: number, viewer: string, s: Signal) {
  const m = useStreams.getState().mine
  if (!m || !sound) return
  if (s.end) { viewers.get(viewer)?.pc.close(); viewers.delete(viewer); return }
  if (s.join) {
    viewers.get(viewer)?.pc.close()
    const send = (data: Signal) => sendLive({ t: 'stream-signal', to, peer: viewer, from: m.peer, data }), l = line(send), out = new MediaStream()
    viewers.set(viewer, l)
    l.pc.onconnectionstatechange = () => { if (['failed', 'closed'].includes(l.pc.connectionState) && viewers.get(viewer) === l) { l.pc.close(); viewers.delete(viewer) } }
    l.pc.addTrack(m.stream.getVideoTracks()[0], out)
    // Always there, silent or not, so sound can come and go without anyone reconnecting.
    l.pc.addTrack(sound.out.stream.getAudioTracks()[0], out)
    const offer = stereo(await l.pc.createOffer())
    await l.pc.setLocalDescription(offer)
    return send({ sdp: offer })
  }
  const l = viewers.get(viewer)
  if (s.sdp && l) { await l.remote(stereo(s.sdp)); await tune(l) }
  if ('ice' in s) await l?.ice(s.ice ?? null)
}

/* ---------- Watching ---------- */

export type Seeing = Hearing | 'full'
const watching = new Map<string, (s: Signal & { full?: true }) => void>()
/** Watches someone, until the returned function is called. */
export function watch(live: Live, got: (s: MediaStream) => void, told: (s: Seeing) => void) {
  const me = crypto.randomUUID(), r = receive(data => sendLive({ t: 'stream-signal', to: live.user.id, peer: live.peer, from: me, data }), got, told)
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
