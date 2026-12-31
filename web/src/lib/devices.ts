/** Microphones, other sound devices and webcams, and which of them someone streams with. Remembered in this browser, as every computer has others. */
import { create } from 'zustand'
import { toast } from '../state/ui.ts'
import { canDraw } from './honest.ts'

export interface Device { id: string; name: string }
export type Use = 'mic' | 'more' | 'cam'
type Picks = Partial<Record<Use, Device>>
const KEY = 'voidsync-stream-devices'
const kept = (): Picks => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {} } catch { return {} } }
/** `named`: browsers only tell names, and all there are, once someone allowed the use of one. */
export const useDevices = create<{ sounds: Device[]; cams: Device[]; named: Record<'audio' | 'video', boolean>; picks: Picks }>(() => ({ sounds: [], cams: [], named: { audio: false, video: false }, picks: kept() }))

export async function findDevices() {
  const all = await navigator.mediaDevices?.enumerateDevices().catch(() => []) ?? []
  const of = (kind: string) => all.filter(d => d.kind === kind && d.deviceId && !['default', 'communications'].includes(d.deviceId)).map(d => ({ id: d.deviceId, name: d.label.replace(/ \([\da-f]{4}:[\da-f]{4}\)$/, '') || 'Unnamed device' }))
  const known = (kind: string) => all.some(d => d.kind === kind && d.label)
  useDevices.setState({ sounds: of('audioinput'), cams: of('videoinput'), named: { audio: known('audioinput'), video: known('videoinput') } })
}
/** Has the browser ask, so there are names to choose from. */
export async function nameDevices(kind: 'audio' | 'video') {
  await findDevices()
  if (useDevices.getState().named[kind]) return
  // The one it tries may be held by another program, such as OBS. The others can still be chosen then.
  const no = await navigator.mediaDevices.getUserMedia({ [kind]: true }).then(s => { for (const t of s.getTracks()) t.stop() }, e => e)
  await findDevices()
  if (no && !useDevices.getState().named[kind]) throw no
}
navigator.mediaDevices?.addEventListener?.('devicechange', () => void findDevices())
/** Undefined is whatever the computer uses by itself. */
export function pickDevice(use: Use, d?: Device) {
  const picks = { ...useDevices.getState().picks, [use]: d }
  useDevices.setState({ picks })
  try { localStorage.setItem(KEY, JSON.stringify(picks)) } catch { /* private mode */ }
}

const PLAIN = { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
/** A voice is cleaned up. The second device is sent as it is, in stereo: it's music, an instrument or another computer. */
export async function openSound(use: 'mic' | 'more'): Promise<MediaStream> {
  const d = useDevices.getState().picks[use], audio = use === 'mic' ? { echoCancellation: true, noiseSuppression: true, autoGainControl: true } : { ...PLAIN, channelCount: { ideal: 2 } }
  return navigator.mediaDevices.getUserMedia({ audio: { ...audio, ...(d && { deviceId: use === 'mic' ? { ideal: d.id } : { exact: d.id } }) } })
}
/** Whether anything but black comes out. A webcam that another program holds often opens all the same, and stays black. */
async function shows(stream: MediaStream) {
  if (!canDraw() || document.hidden) return true
  const v = document.createElement('video'), t = stream.getVideoTracks()[0], c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!
  c.width = 32; c.height = 18; v.muted = v.playsInline = true; v.srcObject = stream; void v.play().catch(() => {})
  try {
    for (const end = performance.now() + 2500; performance.now() < end && t.readyState === 'live'; await new Promise(r => setTimeout(r, 80))) {
      if (!v.videoWidth) continue
      g.drawImage(v, 0, 0, 32, 18)
      if (g.getImageData(0, 0, 32, 18).data.some((x, i) => i % 4 < 3 && x > 24)) return true
    }
  } finally { v.srcObject = null }
  return false
}
/**
 * The webcam someone picked and no other, or else the first with a picture, virtual ones too. Each is asked for by its id: left to itself,
 * the browser takes whichever fits the size best. One that stays black is tried once more in the size it likes itself.
 */
export async function openCam(height: number, fps: number): Promise<MediaStream> {
  await nameDevices('video')
  const { cams, picks: { cam: pick } } = useDevices.getState(), picked = pick && (cams.find(d => d.id === pick.id) ?? cams.find(d => d.name === pick.name)), list = pick ? (picked ? [picked] : []) : cams
  const open = (d: Device, size: MediaTrackConstraints) => navigator.mediaDevices.getUserMedia({ video: { ...size, deviceId: { exact: d.id } } }), wanted = { height: { ideal: height }, width: { ideal: Math.round(height * 16 / 9) }, frameRate: { ideal: fps } }
  let black: Device | null = null, no: unknown = null
  for (const d of list) try {
    for (const size of [wanted, {}]) {
      const s = await open(d, size)
      if (await shows(s)) return s
      for (const t of s.getTracks()) t.stop()
    }
    black ??= d
  } catch (e) { no ??= e }
  if (!black) throw no ?? new DOMException('', 'NotFoundError')
  toast(`“${black.name}” only sends a black picture. Another program may be using it. Free it there, or choose another webcam.`)
  return open(black, wanted)
}
/** People know their own face from the mirror. What a program or a capture card sends is a finished picture, and its text would be backwards. Viewers never get it mirrored. */
export const mirrored = (s?: MediaStream | null) => !!s && !/virtual|\bobs\b|vtube|vcam|unity video|xsplit|manycam|streamlabs|capture|cam link|\bndi\b/i.test(s.getVideoTracks()[0]?.label ?? '')
/** Why one couldn't be used. */
export const whyNot = (e: unknown, use: Use) => {
  const what = use === 'mic' ? 'Your microphone' : use === 'cam' && !useDevices.getState().picks.cam ? 'Your webcam' : `“${useDevices.getState().picks[use]?.name ?? 'That device'}”`, why = (e as Error)?.name
  return why === 'NotAllowedError' ? `${what} isn’t allowed yet. Allow it in the browser and try again.` : why === 'NotFoundError' || why === 'OverconstrainedError' ? `${what} isn’t connected.` : why === 'NotReadableError' ? `${what} is in use by another program.` : `${what} couldn’t be used.`
}
