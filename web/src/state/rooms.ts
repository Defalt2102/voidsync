/** Watchrooms: what they play, and who's there. The server's clock decides where a video is. */
import { renew } from '../lib/renew.ts'
import { create } from 'zustand'
import type { Room, RoomState } from '../../../shared/types.ts'
import { api, errorText, get } from '../lib/api.ts'
import { heardNow, serverNow } from '../lib/clock.ts'
import { announceRooms, onLive, onReconnect } from '../lib/live.ts'
import { addBlock, flyTo, seek } from './board.ts'
import { useSession } from './session.ts'
import { toast } from './ui.ts'

export const useRooms = create<{ rooms: Record<number, Room>; loaded: boolean }>(() => ({ rooms: {}, loaded: false }))

const heard = (s: RoomState) => heardNow(s.now)
/** Where the video should be right now, in seconds. */
export const spot = (s: RoomState) => Math.max(0, s.pos + (s.playing ? ((serverNow() - s.at) / 1000) * s.rate : 0))

const patch = (id: number, p: (r: Room) => Partial<Room>) => useRooms.setState(s => (s.rooms[id] ? { rooms: { ...s.rooms, [id]: { ...s.rooms[id], ...p(s.rooms[id]) } } } : s))
const newer = (id: number, s: RoomState) => { heard(s); patch(id, r => (s.rev > r.state.rev ? { state: s } : {})) }
function keep(r: Room) {
  heard(r.state)
  useRooms.setState(s => { const old = s.rooms[r.id]?.state; return { rooms: { ...s.rooms, [r.id]: old && old.rev > r.state.rev ? { ...r, state: old } : r } } })
}

export async function createRoom(name: string, radio = false) { const r = await api<Room>('POST', '/rooms', { name, radio }); keep(r); return r.id }
export async function joinRoom(code: string) { const r = await api<Room>('POST', '/rooms/join', { code }); keep(r); return r.id }
/** Into the watchroom a friend is in. */
export async function joinFriend(user: number) { const r = await api<Room>('POST', `/friends/${user}/room`); keep(r); openRoom(r.id) }
export async function roomCall(method: string, path: string, body?: unknown) { try { await api(method, `/rooms/${path}`, body); return true } catch (e) { toast(errorText(e)); return false } }
/** This person played, paused, jumped or changed the speed. Everyone follows. */
export async function control(id: number, d: { playing: boolean; pos: number; rate: number }) {
  const s = useRooms.getState().rooms[id]?.state
  if (!s?.video) return
  const at = serverNow()
  patch(id, () => ({ state: { ...s, ...d, at, by: useSession.getState().me!.id } }))
  try { newer(id, await api<RoomState>('POST', `/rooms/${id}/play`, { ...d, video: s.video.id, at })) } catch (e) { toast(errorText(e)); reload() }
}

/** Changes on their way to the server, by room. Only the answer to the last one counts, the ones before are old by then. */
const asked = new Map<number, number>()
/**
 * The same with VoidSync's own buttons: the player follows at once. The half step in `rev` makes it do that,
 * and the server's answer, a whole step, still counts as newer.
 */
export async function steer(id: number, d: { playing: boolean; pos: number; rate: number }) {
  const s = useRooms.getState().rooms[id]?.state
  if (!s?.video) return
  const at = serverNow(), rev = (Math.floor(s.rev) + 1 + s.rev) / 2
  asked.set(id, (asked.get(id) ?? 0) + 1)
  patch(id, () => ({ state: { ...s, ...d, at, rev, by: useSession.getState().me!.id } }))
  const answered = () => { const n = asked.get(id)! - 1; if (n) asked.set(id, n); else asked.delete(id); return !n }
  try { const now = await api<RoomState>('POST', `/rooms/${id}/play`, { ...d, video: s.video.id, at }); if (answered()) newer(id, now) } catch (e) {
    answered(); toast(errorText(e))
    patch(id, r => (r.state.rev === rev ? { state: { ...s, rev: Math.floor(s.rev) } } : {})); reload()
  }
}

/** Says that a block shows this room, until the returned function is called. */
const shown: number[] = []
let casting: { room: number; peer: string } | undefined
const tell = () => announceRooms([...new Set(shown)], casting)
/** This tab shares its sound in a radio, or doesn't anymore. See lib/cast.ts. */
export function tellCast(cast?: { room: number; peer: string }) { casting = cast; tell() }
export function enterRoom(id: number) {
  shown.push(id); tell()
  return () => { shown.splice(shown.indexOf(id), 1); tell() }
}

let loading: Promise<void> | null = null, again = false
async function load() {
  do {
    again = false
    const all = await get<Room[]>('/rooms'), old = useRooms.getState().rooms
    useRooms.setState({ rooms: Object.fromEntries(all.map(r => { heard(r.state); return [r.id, old[r.id]?.state.rev > r.state.rev ? { ...r, state: old[r.id].state } : r] })), loaded: true })
  } while (again)
}
function reload() { if (loading) again = true; else loading = load().catch(() => {}).finally(() => { loading = null }) }
/** Rooms load once something on screen needs them. */
export function needRooms() { if (!useRooms.getState().loaded && !loading) reload() }
export const roomsLoaded = async () => { needRooms(); await loading; return Object.values(useRooms.getState().rooms) }

/** The block that shows this room, wherever it is. */
export const blockOf = (id: number) => { const room = useRooms.getState().rooms[id]; return seek(b => b.type === (room?.radio ? 'radio' : 'room') && !b.config.solo && (b.config.room === id || (!!room?.desk && !b.config.room && b.board === `desk:${room.desk}`))) }
/** Goes to it, or adds one. */
export function openRoom(id: number) {
  const room = useRooms.getState().rooms[id], b = blockOf(id)
  if (b) flyTo(b)
  else if (!room?.desk) addBlock(room?.radio ? 'radio' : 'room', { room: id })
}

onLive(e => {
  if (e.t === 'social' && e.only) return
  if (e.t === 'social' && e.user) { if (loading) again = true; return useRooms.setState(s => ({ rooms: renew(s.rooms, e.user!) })) }
  if (e.t === 'room-jam') { if (loading) again = true; return patch(e.id, () => ({ jam: e.jam })) }
  // Its own radio goes with a shared board.
  if (e.t === 'desk-gone') useRooms.setState(s => ({ rooms: Object.fromEntries(Object.entries(s.rooms).filter(([, r]) => r.desk !== e.id)) }))
  if (e.t !== 'room' && e.t !== 'room-state' && e.t !== 'room-here' && e.t !== 'room-gone' && e.t !== 'social') return
  // An answer that is on its way may be older than this.
  if (loading) again = true
  if (!useRooms.getState().loaded) return
  if (e.t === 'social') reload()
  if (e.t === 'room') keep(e.room)
  if (e.t === 'room-state' && !(asked.get(e.id)! > 1 && e.state.by === useSession.getState().me?.id)) newer(e.id, e.state)
  if (e.t === 'room-here') patch(e.id, () => ({ here: e.here }))
  if (e.t === 'room-gone') useRooms.setState(s => { const { [e.id]: _, ...rooms } = s.rooms; return { rooms } })
})
onReconnect(() => { if (useRooms.getState().loaded) reload() })
useSession.subscribe((s, p) => { if (!s.me && p.me) useRooms.setState({ rooms: {}, loaded: false }) })
