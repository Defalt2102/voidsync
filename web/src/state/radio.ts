/**
 * The one radio this tab is tuned in to. It plays in components/RadioPlayer.tsx, on whichever board you are, so blocks
 * only show and steer it. What's done here to a radio happens for everyone in it.
 */
import { create } from 'zustand'
import { RadioTower } from 'lucide-react'
import type { Room, RoomVideo } from '../../../shared/types.ts'
import { api, errorText } from '../lib/api.ts'
import { stopCast, useCast } from '../lib/cast.ts'
import { onLive } from '../lib/live.ts'
import type { Item } from '../lib/menu.ts'
import { songsBehind } from '../lib/songs.ts'
import type { Found } from '../lib/songpages.ts'
import { heardStation, pickedFor, stationsFor, type Genre, type Station } from '../lib/stations.ts'
import { jamLink, parseTrack } from '../lib/tracks.ts'
import { addBlock } from './board.ts'
import { control, createRoom, needRooms, roomCall, roomsLoaded, spot, useRooms } from './rooms.ts'
import { useSession } from './session.ts'
import { toast } from './ui.ts'

const LOUD = 'voidsync-radio-volume', TUNED = 'voidsync-radio-tuned'
const stored = () => { try { const v = Number(localStorage.getItem(LOUD) ?? 0.7); return v >= 0 && v <= 1 ? v : 0.7 } catch { return 0.7 } }
const before = () => { try { return Number(sessionStorage.getItem(TUNED)) || null } catch { return null } }
/** `blocked`: the browser wants a click before it plays sound. `preview`: only half a minute of a Spotify song is heard. `note`: what's going on, if it isn't just playing. */
export const useRadio = create<{ tuned: number | null; volume: number; blocked: boolean; preview: boolean; note: string | null }>(() => ({ tuned: before(), volume: stored(), blocked: false, preview: false, note: null }))
/** Begins the sound from a click. Set by the player. */
export const listen: { now: () => void } = { now: () => {} }

const others = 'BroadcastChannel' in window ? new BroadcastChannel('voidsync-radio') : null
export function tune(id: number | null) {
  if (useRadio.getState().tuned === id) return
  const mine = useCast.getState().mine
  if (mine && mine.room !== id) stopCast()
  useRadio.setState({ tuned: id, blocked: false, preview: false, note: null })
  try { if (id) sessionStorage.setItem(TUNED, String(id)); else sessionStorage.removeItem(TUNED) } catch { /* private mode */ }
  // Two tabs at once would only be an echo.
  if (id) others?.postMessage('mine')
}
if (others) { others.onmessage = () => tune(null); if (before()) others.postMessage('mine') }
export function setVolume(volume: number) { useRadio.setState({ volume }); try { localStorage.setItem(LOUD, String(volume)) } catch { /* private mode */ } }
useSession.subscribe((s, p) => { if (!s.me && p.me) tune(null) })

export const songOf = (r: Room): RoomVideo | null => { const v = r.state.video; return v ? r.queue.find(q => q.id === v.id) ?? v : null }
export const nameOf = (v: RoomVideo) => { if (v.title) return v.title; const t = parseTrack(v.url); return typeof t === 'string' ? v.url : t.label }
/** With votes, whoever added the song and the radio's owner skip right away. The server decides it the same way. */
export function votes(r: Room) {
  const me = useSession.getState().me!.id, v = r.state.video
  return r.rules.skip === 'vote' && !!v && r.state.playing && r.ownerId !== me && v.by !== me && r.here.some(u => u !== me)
}
export const needed = (r: Room) => Math.floor(r.here.length / 2) + 1
export const go = (r: Room, to?: string) => { void roomCall('POST', `${r.id}/next`, { from: r.state.video?.id ?? null, to }) }
export const skip = (r: Room) => (votes(r) ? void roomCall('POST', `${r.id}/vote`, { video: r.state.video!.id }) : go(r))
export function toggle(r: Room) { if (!r.state.video) return go(r, r.queue.find(v => !v.broken)?.id); void control(r.id, { playing: !r.state.playing, pos: spot(r.state), rate: 1 }) }
export const like = (r: Room, v: RoomVideo) => void roomCall('PUT', `${r.id}/videos/${v.id}/like`, { on: !v.likes?.includes(useSession.getState().me!.id) })

export async function playStation(room: number, s: Pick<Station, 'name' | 'url' | 'cover'> & { id?: string }) {
  if (await roomCall('POST', `${room}/station`, { url: s.url, title: s.name, cover: s.cover, entry: s.id })) { tune(room); if (s.id) heardStation(s.id) }
}
/** One tap: the first station picked for it. */
export async function playGenre(room: number, g: Genre) {
  try {
    // Should all of the picked ones be gone, whichever people like most.
    const first = (await pickedFor(g))[0] ?? (await stationsFor(g))[0]
    if (first) await playStation(room, first)
    else toast('No station for this is on air right now.')
    return !!first
  } catch (e) { toast(errorText(e)); return false }
}
export async function put(room: number, songs: Found[], more = false) {
  const { added } = await api<{ added: number }>('POST', `/rooms/${room}/list`, { videos: songs.slice(0, 300), later: true })
  if (added > 1 || added < songs.length) toast(added < songs.length ? `${added} songs added. The playlist is full now.` : `${added} songs added.${more ? ' YouTube names the first 200 of a playlist.' : ''}`)
  return added
}
/** Adds whatever is behind a link. */
export async function addLink(room: number, raw: string) {
  const jam = jamLink(raw)
  if (jam) return void await api('PUT', `/rooms/${room}/jam`, { url: jam })
  const { songs, more } = await songsBehind(raw)
  return put(room, songs, more)
}
export const myRadio = () => createRoom(`${useSession.getState().me!.displayName.slice(0, 50)}’s radio`, true)

/** Whether a link in a message is a song, for "Add to radio". */
export function songIn(text: string): string | null {
  for (const [url] of text.matchAll(/https?:\/\/[^\s<>"]+/g)) {
    const t = parseTrack(url)
    if ((typeof t !== 'string' && (t.site !== 'Audio' || /\.(mp3|ogg|oga|opus|flac|wav|m4a|aac)$/i.test(new URL(url).pathname))) || /[?&]list=|\/sets\//.test(url)) return url
  }
  return null
}
/** To the radio you hear, or else to one of yours, or a new one. */
export async function addToRadio(url: string, to?: number) {
  try {
    const all = (await roomsLoaded()).filter(r => r.radio), id = to ?? useRadio.getState().tuned ?? all[0]?.id ?? await myRadio()
    const n = await addLink(id, url), r = useRooms.getState().rooms[id]
    if (!all.length) addBlock('radio', { room: id })
    if (n === 1) toast(`Added to “${r?.name ?? 'the radio'}”.`)
  } catch (e) { toast(errorText(e)) }
}

/** For right-clicking a message with a song in it. With several radios you choose, the one you hear first. */
export function radioItem(text: string): Item | null {
  const url = songIn(text)
  if (!url) return null
  // For the next right-click, if a radio wasn't needed so far.
  needRooms()
  const { tuned } = useRadio.getState(), all = Object.values(useRooms.getState().rooms).filter(r => r.radio).sort((a, b) => Number(b.id === tuned) - Number(a.id === tuned)).slice(0, 9)
  return { label: all.length || !useRooms.getState().loaded ? 'Add to radio' : 'Play in a new radio', icon: RadioTower, ...(all.length > 1 ? { more: all.map(r => ({ label: r.name, run: () => addToRadio(url, r.id) })) } : { run: () => addToRadio(url, all[0]?.id) }) }
}

/** Emoji on their way up, over the radio they were sent in. */
export const useCheers = create<{ all: { n: number; room: number; emoji: string; x: number }[] }>(() => ({ all: [] }))
let n = 0
onLive(e => {
  if (e.t !== 'room-cheer') return
  const it = { n: ++n, room: e.id, emoji: e.emoji, x: 8 + Math.random() * 84 }
  useCheers.setState(s => ({ all: [...s.all.slice(-24), it] }))
  setTimeout(() => useCheers.setState(s => ({ all: s.all.filter(c => c !== it) })), 2400)
})
export const cheer = (r: Room, emoji: string) => void roomCall('POST', `${r.id}/cheer`, { emoji })
