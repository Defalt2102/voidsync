/**
 * Shares the sound of a browser tab with everyone in a radio. It goes straight from this browser to theirs, one connection
 * each. The server only introduces them (server/radio.ts) and never hears anything.
 */
import { create } from 'zustand'
import type { Cast } from '../../../shared/types.ts'
import { onLive, sendLive } from './live.ts'
import { tellCast } from '../state/rooms.ts'

/** Tells browsers how they're reached from outside. No sound goes through these. */
const ICE: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }]
const KBPS = 160
/** Only browsers built on Chromium can take the sound of a tab. */
export const canCast = () => 'CaptureController' in window && !!navigator.mediaDevices?.getDisplayMedia && 'RTCPeerConnection' in window
export const useCast = create<{ mine: { room: number; peer: string } | null }>(() => ({ mine: null }))

export type Signal = { join?: true; /** This page can show a webcam beside the picture. */ both?: true; sdp?: RTCSessionDescriptionInit; ice?: RTCIceCandidateInit | null; end?: true }
const id = () => crypto.randomUUID()
/** Music in stereo. Browsers send speech in mono unless asked. */
export const stereo = (d: RTCSessionDescriptionInit): RTCSessionDescriptionInit => { const n = d.sdp?.match(/a=rtpmap:(\d+) opus\//i)?.[1]; return n ? { type: d.type, sdp: d.sdp!.replace(new RegExp(`(a=fmtp:${n} [^\\r\\n]*)`), `$1;stereo=1;sprop-stereo=1;maxaveragebitrate=${KBPS * 1000}`) } : d }
/** Ways to get through often arrive before what they belong to. */
export function line(send: (s: Signal) => void) {
  const pc = new RTCPeerConnection({ iceServers: ICE }), early: (RTCIceCandidateInit | null)[] = []
  pc.onicecandidate = e => { if (e.candidate) send({ ice: e.candidate.toJSON() }) }
  return {
    pc,
    ice: async (c: RTCIceCandidateInit | null) => { if (!pc.remoteDescription) early.push(c); else await pc.addIceCandidate(c ?? undefined).catch(() => {}) },
    remote: async (d: RTCSessionDescriptionInit) => { await pc.setRemoteDescription(d); for (const c of early.splice(0)) await pc.addIceCandidate(c ?? undefined).catch(() => {}) },
  }
}

let stream: MediaStream | null = null
const ears = new Map<string, ReturnType<typeof line>>()
export function stopCast() {
  for (const t of stream?.getTracks() ?? []) { t.onended = null; t.stop() }
  for (const l of ears.values()) l.pc.close()
  ears.clear(); stream = null
  if (useCast.getState().mine) { useCast.setState({ mine: null }); tellCast() }
}
/** Has to come from a click. False if the person changed their mind. */
export async function startCast(room: number): Promise<boolean> {
  stopCast()
  let s: MediaStream
  try {
    // A picture has to come along, so it's kept tiny. It's never sent.
    s = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 1, width: 160, height: 90 }, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }, selfBrowserSurface: 'exclude', systemAudio: 'include' } as DisplayMediaStreamOptions)
  } catch (e) { if ((e as Error).name === 'NotAllowedError' || (e as Error).name === 'AbortError') return false; throw new Error('This browser couldn’t take the sound of a tab.') }
  const [sound] = s.getAudioTracks()
  if (!sound) { for (const t of s.getTracks()) t.stop(); throw new Error('No sound came along. Choose a browser tab, and leave “Also share tab audio” on.') }
  sound.contentHint = 'music'
  for (const t of s.getTracks()) t.onended = stopCast
  stream = s
  const mine = { room, peer: id() }
  useCast.setState({ mine }); tellCast(mine)
  return true
}
async function answer(to: number, ear: string, m: Signal) {
  const mine = useCast.getState().mine
  if (!mine || !stream) return
  if (m.end) { ears.get(ear)?.pc.close(); ears.delete(ear); return }
  if (m.join) {
    ears.get(ear)?.pc.close()
    const l = line(data => sendLive({ t: 'signal', room: mine.room, to, peer: ear, from: mine.peer, data }))
    ears.set(ear, l)
    l.pc.onconnectionstatechange = () => { if (['failed', 'closed'].includes(l.pc.connectionState) && ears.get(ear) === l) { l.pc.close(); ears.delete(ear) } }
    l.pc.addTrack(stream.getAudioTracks()[0], stream)
    const offer = stereo(await l.pc.createOffer())
    await l.pc.setLocalDescription(offer)
    return sendLive({ t: 'signal', room: mine.room, to, peer: ear, from: mine.peer, data: { sdp: offer } })
  }
  if (m.sdp) await ears.get(ear)?.remote(stereo(m.sdp))
  if ('ice' in m) await ears.get(ear)?.ice(m.ice ?? null)
}
const heard = new Map<string, (m: Signal) => void>()
onLive(e => {
  if (e.t !== 'signal' || !e.data || typeof e.data !== 'object') return
  const m = e.data as Signal
  if (useCast.getState().mine?.peer === e.peer) void answer(e.by, e.from, m).catch(() => {})
  else heard.get(e.peer)?.(m)
})

export type Hearing = 'connecting' | 'on' | 'failed'
/** The side that listens or watches. Asks to join, answers what's offered, and tries again when the connection breaks. */
export function receive(send: (s: Signal) => void, got: (s: MediaStream, e: RTCTrackEvent) => void, told: (h: Hearing) => void, hello: Signal = { join: true }) {
  let l: ReturnType<typeof line> | null = null, over = false, tries = 0, timer = 0
  function join() {
    l?.pc.close()
    const now = (l = line(send))
    now.pc.ontrack = e => got(e.streams[0] ?? new MediaStream([e.track]), e)
    now.pc.onconnectionstatechange = () => {
      if (over || l !== now) return
      if (now.pc.connectionState === 'connected') { clearTimeout(timer); tries = 0; told('on') }
      if (now.pc.connectionState === 'failed') again()
    }
    told('connecting'); send(hello)
    clearTimeout(timer); timer = window.setTimeout(again, 12_000)
  }
  const again = () => { if (over) return; if (++tries > 2) { clearTimeout(timer); return told('failed') } join() }
  join()
  return {
    join: () => { if (!over) { tries = 0; join() } },
    hear: (m: Signal) => void (async () => {
      if (!l || over) return
      if (m.sdp) { await l.remote(m.sdp); const a = stereo(await l.pc.createAnswer()); await l.pc.setLocalDescription(a); send({ sdp: a }) }
      if ('ice' in m) await l.ice(m.ice ?? null)
    })().catch(() => {}),
    stop: () => { over = true; clearTimeout(timer); send({ end: true }); l?.pc.close() },
  }
}
/** Listens to someone's tab, until the returned function is called. */
export function hearCast(room: number, cast: Cast, got: (s: MediaStream) => void, told: (h: Hearing) => void) {
  const me = id(), r = receive(data => sendLive({ t: 'signal', room, to: cast.by, peer: cast.peer, from: me, data }), got, told)
  heard.set(me, r.hear)
  return () => { heard.delete(me); r.stop() }
}
