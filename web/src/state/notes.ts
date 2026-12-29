/** What people write to each other in a watchroom. The server forgets it after a day. */
import { create } from 'zustand'
import type { Outgoing, RoomNote, User } from '../../../shared/types.ts'
import { api, errorText, get } from '../lib/api.ts'
import { onLive, onReconnect } from '../lib/live.ts'
import { attachable } from './social.ts'
import { useSession } from './session.ts'
import { toast } from './ui.ts'

/** `seen` is the newest one this person had in view. `people` are who wrote, also when they've left. */
interface Talk { notes: RoomNote[]; people: Record<number, User>; seen: number }
export const useNotes = create<Record<number, Talk>>(() => ({}))
const DAY = 24 * 3600_000

async function load(room: number) {
  const got = await get<{ notes: RoomNote[]; people: User[] }>(`/rooms/${room}/notes`)
  useNotes.setState(s => {
    const old = s[room], last = got.notes.at(-1)?.id ?? 0
    // One that arrived while this was on its way.
    const notes = [...got.notes, ...(old?.notes.filter(n => n.id > last) ?? [])]
    return { [room]: { notes, people: { ...old?.people, ...Object.fromEntries(got.people.map(p => [p.id, p])) }, seen: old?.seen ?? last } }
  })
}
const wanted = new Map<number, number>()
/** Keeps a room's messages here until the returned function is called. */
export function openNotes(room: number) {
  wanted.set(room, (wanted.get(room) ?? 0) + 1)
  if (!useNotes.getState()[room]) load(room).catch(e => toast(errorText(e)))
  return () => { const n = wanted.get(room)! - 1; if (n) wanted.set(room, n); else { wanted.delete(room); useNotes.setState(s => { const { [room]: _, ...rest } = s; return rest }, true) } }
}
export const seeNotes = (room: number) => useNotes.setState(s => (s[room] ? { [room]: { ...s[room], seen: s[room].notes.at(-1)?.id ?? 0 } } : s))

function add(room: number, note: RoomNote, from?: User) {
  useNotes.setState(s => {
    const t = s[room]
    if (!t || t.notes.some(n => n.id === note.id)) return s
    const old = Date.now() - DAY
    return { [room]: { ...t, notes: [...t.notes.filter(n => n.createdAt > old), note].sort((a, b) => a.id - b.id), people: from ? { ...t.people, [from.id]: from } : t.people } }
  })
}
export async function sendNote(room: number, body: string, given?: Outgoing, replyTo?: number) {
  const attachment = await attachable(given)
  add(room, await api<RoomNote>('POST', `/rooms/${room}/notes`, { body, attachment, replyTo }), useSession.getState().me!)
}
export const deleteNote = (room: number, id: number) => api('DELETE', `/rooms/${room}/notes/${id}`).catch(e => toast(errorText(e)))

onLive(e => {
  if (e.t === 'room-note') add(e.room, e.note, e.from)
  if (e.t === 'room-note-gone') useNotes.setState(s => (s[e.room] ? { [e.room]: { ...s[e.room], notes: s[e.room].notes.filter(n => n.id !== e.id) } } : s))
})
onReconnect(() => { for (const room of wanted.keys()) void load(room).catch(() => {}) })
