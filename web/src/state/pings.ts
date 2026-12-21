/** Pings: a sound and a notification of the computer, also while another tab or program is in front. */
import { create } from 'zustand'
import type { Conversation, Message, User } from '../../../shared/types.ts'
import { inWords } from '../../../shared/emotes.ts'
import { toast } from './ui.ts'

/** Kept per browser, as the permission is. `asked` is when someone answered the offer to turn it on. */
interface Settings { sound: boolean; popup: boolean; asked: boolean }
const KEY = 'voidsync-pings'
const saved = (): Partial<Settings> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') } catch { return {} } }
export const usePings = create<Settings>(() => ({ sound: true, popup: true, asked: false, ...saved() }))
usePings.subscribe(s => { try { localStorage.setItem(KEY, JSON.stringify(s)) } catch { /* private mode */ } })
addEventListener('storage', e => { if (e.key === KEY) usePings.setState(saved()) })

/** `insecure`: browsers only offer notifications on https addresses and localhost. */
export type Access = NotificationPermission | 'insecure'
export const access = (): Access => (!window.isSecureContext || !('Notification' in window) ? 'insecure' : Notification.permission)
export async function allow(): Promise<Access> {
  if (access() === 'default') await Notification.requestPermission()
  usePings.setState({ asked: true, ...(access() === 'granted' && { popup: true }) })
  return access()
}

/* ---------- Sound. Browsers want one click on the page before it may make any. ---------- */

let audio: AudioContext | null = null
function wake() {
  audio ??= new AudioContext()
  if (audio.state === 'suspended') void audio.resume().catch(() => {})
}
for (const type of ['pointerdown', 'keydown']) addEventListener(type, wake, { capture: true, passive: true })
const canPlay = () => audio?.state === 'running'
/** Two bell notes, a fifth apart. */
export function chime() {
  if (!audio || !canPlay()) return false
  const out = audio.createDynamicsCompressor(), t0 = audio.currentTime + 0.02
  out.connect(audio.destination)
  for (const [at, pitch] of [[0, 880], [0.15, 1318.5], [0.55, 880], [0.7, 1318.5]]) for (const [times, loud] of [[1, 0.4], [2, 0.13], [3.01, 0.05]]) {
    const tone = audio.createOscillator(), volume = audio.createGain(), t = t0 + at
    tone.frequency.value = pitch * times
    volume.gain.setValueAtTime(0, t)
    volume.gain.linearRampToValueAtTime(loud, t + 0.008)
    volume.gain.exponentialRampToValueAtTime(0.0005, t + 0.7 / times)
    tone.connect(volume).connect(out)
    tone.start(t); tone.stop(t + 0.75)
  }
  return true
}

/* ---------- Showing one ---------- */

const shown = new Map<number, Notification>()
/** Goes away once the chat is read, in this or another tab. */
export function clearPing(conversationId: number) { shown.get(conversationId)?.close(); shown.delete(conversationId) }

/** With several tabs open, one of them speaks. Resolves to whether it's this one. */
async function mySay(id: number, first: boolean) {
  if (!navigator.locks) return true
  if (!first) await new Promise(r => setTimeout(r, 200))
  return new Promise<boolean>(mine => {
    void navigator.locks.request(`voidsync-ping-${id}`, { ifAvailable: true }, lock => {
      mine(!!lock)
      return lock && new Promise(r => setTimeout(r, 5000))
    }).catch(() => mine(true))
  })
}
export async function ping(m: Message, from: User, chat: Conversation | undefined, seen: boolean, open: () => void) {
  // A tab that shows this chat right now, or may make sound, goes first.
  if (!(await mySay(m.id, seen || !!canPlay())) || seen) return
  const s = usePings.getState(), title = `${from.displayName} pinged you${chat?.name ? ` in ${chat.name}` : ''}`
  const heard = s.sound && chime()
  if (s.popup && access() === 'granted') try {
    clearPing(m.conversationId)
    // The system plays its own sound unless ours was heard or sound is off.
    const n = new Notification(title, { body: inWords(m.body).slice(0, 200), icon: from.avatar ?? '/logo.svg', tag: `ping-${m.id}`, requireInteraction: true, silent: heard || !s.sound })
    n.onclick = () => { window.focus(); n.close(); open() }
    shown.set(m.conversationId, n)
  } catch { /* phones only allow this in installed apps */ }
  if (!document.hidden) toast(`${title}.`, { label: 'Open', run: open })
}
