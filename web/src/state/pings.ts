/** Messages and pings: a sound, and for pings a notification of the computer, also while another tab or program is in front. */
import { create } from 'zustand'
import type { Conversation, Message, User } from '../../../shared/types.ts'
import { inWords } from '../../../shared/emotes.ts'
import file from '../sounds/message.wav'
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

let audio: AudioContext | null = null, sound: AudioBuffer | null = null, loading = false
/** Ready before the first click, which may be the one that asks to hear it. Reading a sound needs no permission, only playing does. */
async function load() {
  if (sound || loading) return
  loading = true
  try { sound = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(await (await fetch(file)).arrayBuffer()) } catch { /* tried again on the next click */ } finally { loading = false }
}
void load()
function wake() {
  audio ??= new AudioContext()
  void load()
  if (audio.state === 'suspended') void audio.resume().catch(() => {})
}
for (const type of ['pointerdown', 'keydown']) addEventListener(type, wake, { capture: true, passive: true })
const canPlay = () => audio?.state === 'running'
/** The sound of messages and pings: `sounds/message.wav`. False when it can't be heard, so the system's own can step in. */
export function chime() {
  if (!audio || !sound || !canPlay()) return false
  const play = audio.createBufferSource()
  play.buffer = sound
  play.connect(audio.destination)
  play.start()
  return true
}

/* ---------- Showing one ---------- */

const shown = new Map<number, Notification>()
/** Goes away once the chat is read, in this or another tab. */
export function clearPing(conversationId: number) { shown.get(conversationId)?.close(); shown.delete(conversationId) }

/** With several tabs open, one of them speaks. Resolves to whether it's this one. */
async function mySay(id: number | string, first: boolean) {
  if (!navigator.locks) return true
  if (!first) await new Promise(r => setTimeout(r, 200))
  return new Promise<boolean>(mine => {
    void navigator.locks.request(`voidsync-ping-${id}`, { ifAvailable: true }, lock => {
      mine(!!lock)
      return lock && new Promise(r => setTimeout(r, 5000))
    }).catch(() => mine(true))
  })
}
/** A message without a ping. Only tabs that may make sound take part, and it's heard while the chat is open, too. */
export async function knock(m: Message) {
  if (usePings.getState().sound && canPlay() && await mySay(`${m.id}-sound`, true)) chime()
}
export async function ping(m: Message, from: User, chat: Conversation | undefined, seen: boolean, open: () => void) {
  // A tab that shows this chat right now, or may make sound, goes first.
  if (!(await mySay(m.id, seen || !!canPlay()))) return
  const s = usePings.getState(), title = `${from.displayName} pinged you${chat?.name ? ` in ${chat.name}` : ''}`
  const heard = s.sound && chime()
  // Whoever is reading along has seen it.
  if (seen) return
  if (s.popup && access() === 'granted') try {
    clearPing(m.conversationId)
    // The system plays its own sound unless ours was heard or sound is off.
    const n = new Notification(title, { body: inWords(m.body).slice(0, 200), icon: from.avatar ?? '/logo.svg', tag: `ping-${m.id}`, requireInteraction: true, silent: heard || !s.sound })
    n.onclick = () => { window.focus(); n.close(); open() }
    shown.set(m.conversationId, n)
  } catch { /* phones only allow this in installed apps */ }
  if (!document.hidden) toast(`${title}.`, { label: 'Open', run: open })
}
