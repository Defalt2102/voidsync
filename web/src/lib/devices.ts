/** Microphones, other sound devices and webcams, and which of them someone streams with. Remembered in this browser, as every computer has others. */
import { create } from 'zustand'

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
  const s = await navigator.mediaDevices.getUserMedia({ [kind]: true })
  for (const t of s.getTracks()) t.stop()
  await findDevices()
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
export async function openCam(height: number, fps: number): Promise<MediaStream> {
  const d = useDevices.getState().picks.cam
  return navigator.mediaDevices.getUserMedia({ video: { height: { ideal: height }, width: { ideal: Math.round(height * 16 / 9) }, frameRate: { ideal: fps }, ...(d && { deviceId: { ideal: d.id } }) } })
}
/** Why one couldn't be used. */
export const whyNot = (e: unknown, use: Use) => {
  const what = use === 'mic' ? 'Your microphone' : use === 'cam' ? 'Your webcam' : `“${useDevices.getState().picks.more?.name ?? 'That device'}”`, why = (e as Error)?.name
  return why === 'NotAllowedError' ? `${what} isn’t allowed yet. Allow it in the browser and try again.` : why === 'NotFoundError' || why === 'OverconstrainedError' ? `${what} isn’t connected.` : why === 'NotReadableError' ? `${what} is in use by another program.` : `${what} couldn’t be used.`
}
