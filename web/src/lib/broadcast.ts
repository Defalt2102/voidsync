/**
 * Sends one picture and its sound to everyone who watches. By itself a browser encodes the picture anew for each viewer, which with
 * a few of them takes all a computer has. So from the second viewer on, one encoder works for all: a connection inside this page
 * that leads nowhere, whose frames go on everyone's line (broadcast.worker.ts). Whoever's line is too slow for that gets the picture
 * encoded for them alone, fitted to it, until it's better. Browsers that can't share (Firefox, Safari) encode for each, as ever.
 */
import { line, stereo, type Signal } from './cast.ts'
import type { Said } from './broadcast.worker.ts'

/** `kbps` is for each viewer. `sharp` rather drops pictures than size. */
export interface Rate { kbps: number; fps: number; sharp: boolean }
interface Viewer {
  id: string; l: ReturnType<typeof line>; picture: RTCRtpSender; cam?: RTCRtpSender; up: boolean
  /** Whether they get the shared picture, and whether they could. `bad` counts looks at a line that couldn't keep up, `until` is when it's tried again. */
  shares: boolean; can: boolean; bad: number; until: number; tries: number; was: { waited: number; sent: number }
}
const LOOK = 2500, AGAIN = 30_000, CAM_KBPS = 700
export const canShareOne = () => 'createEncodedStreams' in RTCRtpSender.prototype && 'RTCEncodedVideoFrame' in window && 'MediaStreamTrackGenerator' in window

const isVideo = (c: { mimeType: string }) => !/rtx|red|ulpfec|flexfec/i.test(c.mimeType)
/** H.264 first, as graphics cards do that by themselves, and the better kinds of it before the plain ones. */
const rank = ({ mimeType, sdpFmtpLine: s = '' }: { mimeType: string; sdpFmtpLine?: string }) => (mimeType !== 'video/H264' ? 9 : !s.includes('packetization-mode=1') ? 8 : /level-id=64/.test(s) ? 0 : /level-id=4d/.test(s) ? 1 : /level-id=42e0/.test(s) ? 2 : 3)
function prefer(t: RTCRtpTransceiver) {
  const all = RTCRtpSender.getCapabilities?.('video')?.codecs ?? []
  try { t.setCodecPreferences?.([...all.filter(isVideo).sort((a, b) => rank(a) - rank(b)), ...all.filter(c => !isVideo(c))]) } catch { /* then as the browser likes */ }
}
/** Lines are taken for slow until proven otherwise, which is half a minute of mush. This starts where most of them end up. */
function brisk({ type, sdp = '' }: RTCSessionDescriptionInit, kbps: number, least = 0): RTCSessionDescriptionInit {
  const say = `x-google-start-bitrate=${kbps}${least ? `;x-google-min-bitrate=${least}` : ''}`
  return { type, sdp: sdp.split(/(?=^m=)/m).map(m => (!m.startsWith('m=video') ? m : m.replace(/^a=fmtp:\d+ (?!apt=)[^\r\n]+/gm, l => `${l};${say}`).replace(/^a=rtpmap:(\d+) VP8\/90000/gm, (l, n) => `${l}\r\na=fmtp:${n} ${say}`))).join('') }
}

export function broadcast(sound: MediaStreamTrack, first: MediaStreamTrack, begin: Rate, o: { /** Only for checks. */ told?: (s: string) => void } = {}) {
  const viewers = new Map<string, Viewer>(), may = canShareOne()
  let picture = first, cam: MediaStreamTrack | null = null, rate = begin, worker: Worker | null = null, tiny: MediaStreamTrack | null = null, timer = 0, over = false
  let main: { a: RTCPeerConnection; b: RTCPeerConnection; sender: RTCRtpSender; ready: boolean } | null = null

  async function tune(s: RTCRtpSender | undefined, { kbps, fps, sharp }: Rate, fixed = false) {
    const p = s?.getParameters()
    if (!s || !p?.encodings?.length) return
    p.encodings[0].maxBitrate = kbps * 1000; p.encodings[0].maxFramerate = fps
    p.degradationPreference = sharp || fixed ? 'maintain-resolution' : 'maintain-framerate'
    await s.setParameters(p).catch(() => {})
  }
  const tuneAll = () => Promise.all([main && tune(main.sender, rate, true), ...[...viewers.values()].flatMap(v => [tune(v.picture, rate), tune(v.cam, { kbps: CAM_KBPS, fps: 30, sharp: false })])])

  function work() {
    if (worker) return worker
    worker = new Worker(new URL('./broadcast.worker.ts', import.meta.url), { type: 'module' })
    const g = new (window as any).MediaStreamTrackGenerator({ kind: 'video' })
    tiny = g as MediaStreamTrack
    worker.postMessage({ t: 'tiny', writable: g.writable }, [g.writable])
    worker.onmessage = ({ data: s }: MessageEvent<Said>) => {
      if (s.t === 'whole') return whole()
      const v = viewers.get(s.id)
      if (!v) return
      v.shares = s.shared
      o.told?.(`${s.shared ? 'shares' : 'alone'} ${s.id}`)
      balance()
    }
    return worker
  }
  let asked = 0, soon = 0
  /** A whole picture for everyone, for someone new or who lost too much. They're large, so not all the time. */
  function whole() {
    const wait = 700 - (performance.now() - asked)
    if (!main || soon) return
    if (wait > 0) { soon = window.setTimeout(() => { soon = 0; whole() }, wait); return }
    asked = performance.now()
    void (main.sender.setParameters as any)(main.sender.getParameters(), { encodingOptions: [{ keyFrame: true }] }).catch(() => {})
  }
  /** The one encoder for all. */
  async function open() {
    if (main) return
    const a = new RTCPeerConnection(), b = new RTCPeerConnection(), t = a.addTransceiver(picture, { direction: 'sendonly' }), mine = (main = { a, b, sender: t.sender, ready: false as boolean })
    prefer(t)
    const { readable } = (t.sender as any).createEncodedStreams()
    work().postMessage({ t: 'main', readable }, [readable])
    a.onicecandidate = e => { if (e.candidate) b.addIceCandidate(e.candidate).catch(() => {}) }
    b.onicecandidate = e => { if (e.candidate) a.addIceCandidate(e.candidate).catch(() => {}) }
    await a.setLocalDescription(await a.createOffer()); await b.setRemoteDescription(a.localDescription!)
    await b.setLocalDescription(await b.createAnswer())
    // Nothing ever arrives at its other end, so the browser can't tell how fast it is.
    await a.setRemoteDescription(brisk(b.localDescription!, 20_000, 20_000))
    await tune(mine.sender, rate, true)
    if (main !== mine) return
    mine.ready = true
    balance()
  }
  function rest() {
    if (!main || [...viewers.values()].some(v => v.shares)) return
    main.a.close(); main.b.close(); main = null
    o.told?.('rests')
  }
  const wants = (v: Viewer) => v.can && v.up && Date.now() >= v.until
  /** Decides who shares. For a single viewer, encoding for them alone is just as good. */
  function balance() {
    if (!may || over) return
    const some = [...viewers.values()].filter(wants), on = some.length > 1
    if (on && !main) void open().catch(() => { main?.a.close(); main?.b.close(); main = null; for (const v of viewers.values()) v.can = false })
    for (const v of viewers.values()) {
      const shared = on && !!main?.ready && some.includes(v) && fits(v)
      // Until the change is through, both encoders run.
      const track = shared && v.shares ? tiny : picture
      if (v.picture.track !== track) void v.picture.replaceTrack(track).catch(() => {})
      if (shared && !v.shares) whole()
      worker?.postMessage({ t: 'want', id: v.id, shared })
    }
    if (!on) rest()
  }
  /** Both have to have agreed on the very same kind of picture. */
  function fits(v: Viewer) {
    const [a] = v.picture.getParameters().codecs, [b] = main!.sender.getParameters().codecs
    if (!a || !b || a.payloadType !== b.payloadType || a.mimeType !== b.mimeType) v.can = false
    return v.can
  }
  /** Notices lines that can't take the shared picture. The browser would only let it pile up. */
  async function look() {
    for (const v of viewers.values()) {
      if (!v.up) continue
      const all = [...(await v.l.pc.getStats()).values()], out = all.find(r => r.type === 'outbound-rtp' && r.mid === '0'), pair = all.find(r => r.type === 'candidate-pair' && r.nominated && r.state === 'succeeded'), far = all.find(r => r.type === 'remote-inbound-rtp' && r.localId === out?.id)
      if (!out) continue
      const sent = out.packetsSent - v.was.sent, waited = (out.totalPacketSendDelay - v.was.waited) / Math.max(1, sent) * 1000, room = (pair?.availableOutgoingBitrate ?? 0) / 1000
      v.was = { waited: out.totalPacketSendDelay, sent: out.packetsSent }
      o.told?.(`line ${v.id} ${v.shares ? 'shares' : 'alone'} room ${Math.round(room)} waited ${Math.round(waited)} lost ${(far?.fractionLost ?? 0).toFixed(2)} ${out.frameWidth}x${out.frameHeight} ${out.framesPerSecond ?? 0} fps ${out.encoderImplementation ?? ''}`)
      if (!v.shares) continue
      v.bad = waited > 160 || (room && room < rate.kbps * 0.7) || (far?.fractionLost ?? 0) > 0.12 ? v.bad + 1 : 0
      if (v.bad > 1) { v.bad = 0; v.until = Date.now() + AGAIN * 2 ** Math.min(4, v.tries++) }
    }
    balance()
  }

  return {
    /** Someone wants to watch. `both`: their page can show a webcam beside the picture. */
    async join(id: string, send: (s: Signal) => void, both: boolean) {
      this.leave(id)
      const l = line(send), out = new MediaStream(), t = l.pc.addTransceiver(picture, { direction: 'sendonly', streams: [out] })
      prefer(t)
      const v: Viewer = { id, l, picture: t.sender, up: false, shares: false, can: may, bad: 0, until: 0, tries: 0, was: { waited: 0, sent: 0 } }
      viewers.set(id, v)
      // Older browsers only allow it with a setting that silences every other track.
      if (may) try { const { readable, writable } = (t.sender as any).createEncodedStreams(); work().postMessage({ t: 'line', id, readable, writable }, [readable, writable]) } catch { v.can = false }
      // Always there, silent or not, so sound and the webcam can come and go without anyone reconnecting.
      l.pc.addTransceiver(sound, { direction: 'sendonly', streams: [out] })
      if (both) { const c = l.pc.addTransceiver('video', { direction: 'sendonly', streams: [new MediaStream()] }); prefer(c); v.cam = c.sender; await c.sender.replaceTrack(cam) }
      l.pc.onconnectionstatechange = () => {
        if (viewers.get(id) !== v) return
        v.up = l.pc.connectionState === 'connected'
        if (['failed', 'closed'].includes(l.pc.connectionState)) this.leave(id); else balance()
      }
      const offer = stereo(await l.pc.createOffer())
      await l.pc.setLocalDescription(offer)
      send({ sdp: offer })
      timer ||= window.setInterval(() => void look().catch(() => {}), LOOK)
    },
    async hear(id: string, s: Signal) {
      const v = viewers.get(id)
      if (s.sdp && v) { await v.l.remote(brisk(stereo(s.sdp), Math.min(4000, Math.round(rate.kbps * 0.7)))); await tune(v.picture, rate); await tune(v.cam, { kbps: CAM_KBPS, fps: 30, sharp: false }) }
      if ('ice' in s) await v?.l.ice(s.ice ?? null)
    },
    leave(id: string) {
      const v = viewers.get(id)
      if (!v) return
      viewers.delete(id); v.l.pc.close()
      worker?.postMessage({ t: 'gone', id })
      if (!viewers.size) { clearInterval(timer); timer = 0 }
      balance()
    },
    async show(track: MediaStreamTrack) {
      picture = track
      await Promise.all([main?.sender.replaceTrack(track), ...[...viewers.values()].filter(v => !v.shares).map(v => v.picture.replaceTrack(track))].map(p => p?.catch(() => {})))
    },
    async beside(track: MediaStreamTrack | null) { cam = track; await Promise.all([...viewers.values()].map(v => v.cam?.replaceTrack(track).catch(() => {}))) },
    async rate(r: Rate) { rate = r; await tuneAll() },
    close() {
      over = true; clearInterval(timer); clearTimeout(soon)
      for (const v of viewers.values()) v.l.pc.close()
      viewers.clear(); main?.a.close(); main?.b.close(); main = null
      worker?.terminate(); tiny?.stop()
    },
  }
}
export type Broadcast = ReturnType<typeof broadcast>
