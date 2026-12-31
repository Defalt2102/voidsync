/**
 * The streams someone is watching. They're kept here, not in the block, so they go on in a small window on other boards
 * (components/StreamPip.tsx). The sound plays here too, once, however many blocks show the picture.
 */
import { create } from 'zustand'
import type { Live } from '../../../shared/types.ts'
import { blip } from '../lib/blips.ts'
import { useSession } from './session.ts'
import { useStreams, watch, type Seeing } from './streams.ts'

/** `volume` goes to 2, twice as loud as it's sent. */
export interface Tuned { live: Live; stream: MediaStream | null; /** Their webcam. It only has a picture while `live.cam` says so. */ face: MediaStream | null; now: Seeing | 'ended'; volume: number; quiet: boolean }
/** `big` is the one shown large. `views` counts the blocks in sight. */
export const useTuned = create<{ all: Record<string, Tuned>; big: string | null; views: number }>(() => ({ all: {}, big: null, views: 0 }))

const VOLUME = 'voidsync-stream-volume'
const volumes = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(VOLUME) ?? '{}') } catch { return {} } }
interface Ear { stop: () => void; el: HTMLAudioElement; more?: { from: MediaStream; node: MediaStreamAudioSourceNode; gain: GainNode } }
const ears = new Map<string, Ear>()
let loud: AudioContext | null = null

function set(peer: string, p: Partial<Tuned>) { useTuned.setState(s => (s.all[peer] ? { all: { ...s.all, [peer]: { ...s.all[peer], ...p } } } : s)) }
/** Louder than sent needs a detour, as players stop at 100%. */
function sound(peer: string) {
  const e = ears.get(peer), t = useTuned.getState().all[peer], s = e?.el.srcObject as MediaStream | null
  if (!e || !t) return
  const extra = t.volume > 1 && !!s?.getAudioTracks().length
  if (e.more && (!extra || e.more.from !== s)) { e.more.node.disconnect(); e.more.gain.disconnect(); e.more = undefined }
  if (extra && !e.more) { loud ??= new AudioContext(); void loud.resume(); const node = loud.createMediaStreamSource(s!), gain = loud.createGain(); node.connect(gain).connect(loud.destination); e.more = { from: s!, node, gain } }
  if (e.more) e.more.gain.gain.value = t.quiet ? 0 : t.volume
  e.el.volume = Math.min(1, t.volume); e.el.muted = t.quiet || extra
}
function start(live: Live) {
  stop(live.peer)
  const el = new Audio(), { peer } = live
  let was: MediaStream | null = null
  const ear: Ear = { el, stop: () => {} }
  ears.set(peer, ear)
  ear.stop = watch(live, s => {
    if (was === s) return
    was = s
    el.srcObject = new MediaStream(s.getAudioTracks())
    set(peer, { stream: s }); sound(peer)
    // Without a click before, browsers only allow it silent.
    el.play().catch(e => { if (e?.name === 'NotAllowedError') { set(peer, { quiet: true }); sound(peer); void el.play().catch(() => {}) } })
  }, now => { if (now === 'on' && useTuned.getState().all[peer]?.now !== 'on') blip('join'); set(peer, { now }) }, face => set(peer, { face }))
}
function stop(peer: string) {
  const e = ears.get(peer)
  if (!e) return
  ears.delete(peer)
  e.stop(); e.el.pause(); e.el.srcObject = null
  e.more?.node.disconnect(); e.more?.gain.disconnect()
}

/** Watches it, and shows it large. */
export function tuneIn(live: Live) {
  const { all } = useTuned.getState()
  if (all[live.peer] && all[live.peer].now !== 'ended') return useTuned.setState({ big: live.peer })
  useTuned.setState({ big: live.peer, all: { ...all, [live.peer]: { live, stream: null, face: null, now: 'connecting', volume: volumes()[live.user.id] ?? 1, quiet: false } } })
  start(live)
}
export function tuneOut(peer: string) {
  stop(peer)
  useTuned.setState(s => { const { [peer]: _, ...all } = s.all; return { all, big: s.big === peer ? null : s.big } })
}
export function tryAgain(peer: string) { const t = useTuned.getState().all[peer]; if (t) { set(peer, { now: 'connecting', stream: null, face: null }); start(t.live) } }
export function setLoud(peer: string, volume: number) {
  const t = useTuned.getState().all[peer]
  if (!t) return
  set(peer, { volume, quiet: !volume }); sound(peer)
  try { localStorage.setItem(VOLUME, JSON.stringify({ ...volumes(), [t.live.user.id]: volume })) } catch { /* private mode */ }
}
export function hush(peer: string) {
  const t = useTuned.getState().all[peer]
  if (!t) return
  if (t.quiet && !t.volume) return setLoud(peer, 1)
  set(peer, { quiet: !t.quiet }); sound(peer)
}
export const enlarge = (peer: string | null) => useTuned.setState({ big: peer })

useStreams.subscribe((s, p) => {
  if (s.lives !== p.lives && s.loaded) for (const [peer, t] of Object.entries(useTuned.getState().all)) {
    const l = s.lives.find(l => l.peer === peer)
    if (l) { if (l !== t.live) set(peer, { live: l }); if (t.now === 'ended') tryAgain(peer) }
    else if (t.now !== 'ended') { stop(peer); set(peer, { now: 'ended', stream: null, face: null }); blip('stop') }
    // They started a new one.
    else if (s.lives.some(l => l.user.id === t.live.user.id)) tuneOut(peer)
  }
  if (s.mine?.peer !== p.mine?.peer) {
    if (s.mine) { blip('start'); enlarge(null) } else blip('stop')
  } else if (s.mine && s.lives !== p.lives) {
    const n = (x: typeof s) => x.lives.find(l => l.peer === s.mine!.peer)?.viewers ?? 0, more = n(s) - n(p)
    if (more) blip(more > 0 ? 'join' : 'leave')
  }
})
useSession.subscribe((s, p) => { if (s.me?.id !== p.me?.id) for (const peer of Object.keys(useTuned.getState().all)) tuneOut(peer) })
