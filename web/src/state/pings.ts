/** Messages and pings: a sound, and for pings a notification of the computer, also while another tab or program is in front. */
import { knob } from '../lib/knobs.ts'
import { create } from 'zustand'
import type { Conversation, Message, User } from '../../../shared/types.ts'
import { inWords } from '../../../shared/emotes.ts'
import file from '../sounds/message.wav'
import { announceHere } from '../lib/live.ts'
import { worker } from '../lib/worker.ts'
import { WIDGET } from '../lib/widget.ts'
import { usePush } from './push.ts'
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

/* ---------- Whoever is in VoidSync right now sees what comes in, so it stays silent ---------- */

const here = () => !document.hidden && document.hasFocus()
/** Held while someone is in this tab, so the other tabs know. */
let leave: (() => void) | null = null
/** Only one at a time: several events come at once, and a second hold would never be let go. */
let holding = false
/** Someone who left the page open and went away should hear of things on their phone. */
let active = Date.now()
for (const type of ['pointerdown', 'pointermove', 'keydown', 'wheel']) addEventListener(type, () => { active = Date.now() }, { capture: true, passive: true })
function mark() {
  announceHere(here() && Date.now() - active < knob('away-after'))
  if (!here()) { leave?.(); leave = null }
  else if (!holding && navigator.locks) {
    holding = true
    void navigator.locks.request('voidsync-here', { mode: 'shared' }, () => new Promise<void>(r => { leave = r; mark() }))
      .then(() => { holding = false; mark() }, () => { holding = false })
  }
}
for (const type of ['focus', 'blur']) addEventListener(type, mark)
document.addEventListener('visibilitychange', mark)
// Leaving out of a player or another frame tells the page nothing.
setInterval(mark, 1000)
mark()
const inAnyTab = async () => here() || !!(await navigator.locks?.query().catch(() => null))?.held?.some(l => l.name === 'voidsync-here')

/* ---------- Showing one ---------- */

const shown = new Map<number, Notification>()
/** Goes away once the chat is read, in this or another tab. */
export function clearPing(conversationId: number) {
  shown.get(conversationId)?.close(); shown.delete(conversationId)
  if (usePush.getState().on) void worker().then(w => w?.getNotifications({ tag: `chat:${conversationId}` })).then(all => all?.forEach(n => n.close()), () => {})
}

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
/** Your focus time ran out. Without `loud`, only the page says so. */
export async function focusOver(text: string, loud: boolean, open?: () => void) {
  if (WIDGET || !(await mySay('focus-over', here() || canPlay()))) return
  const s = usePings.getState(), heard = loud && s.sound && chime()
  if (!document.hidden) return toast(text, open && { label: 'Open', run: open })
  // With push on, the server says it, unless another tab is being looked at.
  if (loud && s.popup && access() === 'granted' && !usePush.getState().on) try {
    const n = new Notification(text, { icon: '/logo.svg', tag: 'focus-over', silent: heard || !s.sound })
    n.onclick = () => { window.focus(); n.close(); open?.() }
  } catch { /* phones only allow this in installed apps */ }
}
/** A message without a ping. Only tabs that may make sound take part, and only while nobody is in VoidSync. */
export async function knock(m: Message) {
  if (WIDGET) return
  if (usePings.getState().sound && canPlay() && !(await inAnyTab()) && await mySay(`${m.id}-sound`, true)) chime()
}
export async function ping(m: Message, from: User, chat: Conversation | undefined, seen: boolean, open: () => void) {
  // The board or the Windows program does that.
  if (WIDGET) return
  // The tab someone is in goes first, or else one that may make sound.
  const busy = await inAnyTab()
  if (!(await mySay(m.id, here() || (!busy && canPlay()))) || seen) return
  const s = usePings.getState(), title = `${from.displayName} pinged ${m.everyone ? 'everyone' : 'you'}${chat?.name ? ` in ${chat.name}` : ''}`
  const heard = s.sound && !busy && chime()
  // With push on, that one says it. Unless someone is here, as the server keeps quiet then.
  if (s.popup && access() === 'granted' && (!usePush.getState().on || here())) try {
    clearPing(m.conversationId)
    // The system plays its own sound unless ours was heard, sound is off or someone is here.
    const n = new Notification(title, { body: inWords(m.body).slice(0, 200), icon: from.avatar ?? '/logo.svg', tag: `ping-${m.id}`, requireInteraction: true, silent: heard || busy || !s.sound })
    n.onclick = () => { window.focus(); n.close(); open() }
    shown.set(m.conversationId, n)
  } catch { /* phones only allow this in installed apps */ }
  if (!document.hidden) toast(`${title}.`, { label: 'Open', run: open })
}
