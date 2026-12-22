/** Friends, chats, presence, typing. Everything here is driven by live events. */
import { original } from '../lib/remoteImage.ts'
import { create } from 'zustand'
import type { Conversation, Friend, Message, Outgoing, Quote, Reaction, Social, User } from '../../../shared/types.ts'
import { inWords } from '../../../shared/emotes.ts'
import { api, errorText, get } from '../lib/api.ts'
import { onLive, onReconnect } from '../lib/live.ts'
import { showChat } from './board.ts'
import { clearPing, ping } from './pings.ts'
import { useSession } from './session.ts'
import { toast } from './ui.ts'

interface Thread { messages: Message[]; done: boolean }
interface State extends Social { loaded: boolean; threads: Record<number, Thread>; typing: Record<number, Record<number, number>> }
const blank: State = { suggested: [], friends: [], incoming: [], outgoing: [], conversations: [], loaded: false, threads: {}, typing: {} }
export const useSocial = create<State>(() => blank)
/** Conversations open on screen right now, so they never count as unread. */
const open = new Map<number, number>()

export async function loadSocial() {
  const s = await get<Social>('/social')
  useSocial.setState({ ...s, loaded: true })
  for (const c of s.conversations) if (c.unread && reading(c.id)) void markRead(c.id)
}
const refresh = () => void loadSocial().catch(() => {})
const reading = (id: number) => open.has(id) && !document.hidden && document.hasFocus()

function append(id: number, incoming: Message[], done?: boolean) {
  useSocial.setState(s => {
    const t = s.threads[id] ?? { messages: [], done: false }
    const all = [...new Map([...t.messages, ...incoming].map(m => [m.id, m])).values()].sort((a, b) => a.id - b.id)
    return { threads: { ...s.threads, [id]: { messages: all, done: done ?? t.done } } }
  })
}
const patch = (id: number, p: Partial<Conversation>) =>
  useSocial.setState(s => ({ conversations: s.conversations.map(c => (c.id === id ? { ...c, ...p } : c)) }))

export async function markRead(id: number) {
  if (!useSocial.getState().conversations.find(c => c.id === id)?.unread) return
  patch(id, { unread: 0, pings: 0 })
  clearPing(id)
  await api('POST', `/conversations/${id}/read`).catch(() => {})
}
export function openThread(id: number) {
  open.set(id, (open.get(id) ?? 0) + 1)
  if (!useSocial.getState().threads[id]) void loadOlder(id)
  if (reading(id)) void markRead(id)
  return () => { const n = open.get(id)! - 1; if (n) open.set(id, n); else open.delete(id) }
}
/** The previous messages, or with `from`, all of them back to that one. */
export async function loadOlder(id: number, from?: number) {
  const first = useSocial.getState().threads[id]?.messages[0]
  try {
    const older = await get<Message[]>(`/conversations/${id}/messages?${new URLSearchParams({ ...(first && { before: String(first.id) }), ...(from && { from: String(from) }) })}`)
    append(id, older, from ? undefined : older.length < 40)
  } catch (e) { toast(errorText(e)) }
}
/** Older saves point at the server's copy of a picture. Others get the original address. */
const portable = (o?: Outgoing): Outgoing | undefined => (o && 'art' in o ? { art: { ...o.art, thumb: original(o.art.thumb), full: original(o.art.full) } } : o)
export async function sendMessage(id: number, body: string, given?: Outgoing, replyTo?: number) {
  const attachment = portable(given)
  append(id, [await api<Message>('POST', `/conversations/${id}/messages`, { body, attachment, replyTo })])
}
function setReactions(id: number, message: number, reactions: Reaction[]) {
  useSocial.setState(s => {
    const t = s.threads[id]
    return t ? { threads: { ...s.threads, [id]: { ...t, messages: t.messages.map(m => (m.id === message ? { ...m, reactions } : m)) } } } : s
  })
}
/** Adds your reaction, or takes it back. */
export async function react(m: Message, emoji: string) {
  const me = useSession.getState().me!.id
  const now = useSocial.getState().threads[m.conversationId]?.messages.find(x => x.id === m.id)?.reactions ?? m.reactions
  const same = now.find(r => r.emoji === emoji), on = !same?.users.includes(me)
  setReactions(m.conversationId, m.id, !same ? [...now, { emoji, users: [me] }]
    : now.map(r => (r === same ? { emoji, users: on ? [...r.users, me] : r.users.filter(u => u !== me) } : r)).filter(r => r.users.length))
  try { await api(on ? 'PUT' : 'DELETE', `/conversations/${m.conversationId}/messages/${m.id}/reactions`, { emoji }) } catch (e) { setReactions(m.conversationId, m.id, now); toast(errorText(e)) }
}
/** You can only write to people who are still your friends. */
export const writable = (c: Conversation, me: number, friends: Friend[]) => c.type === 'group' || c.members.some(m => m.id !== me && friends.some(f => f.id === m.id))
/** One line for the chat list. */
export const gist = (m: Message | Quote) => inWords(m.body) || { image: 'Image', video: 'Video', gif: 'GIF', art: 'Artwork', list: 'Checklist', room: 'Watchroom' }[('kind' in m ? m.kind : m.attachment?.kind) ?? 'image']
export async function openDm(userId: number) {
  const { id } = await api<{ id: number }>('POST', '/conversations', { type: 'dm', userId })
  await loadSocial()
  return id
}
export async function createGroup(name: string, members: number[]) {
  const { id } = await api<{ id: number }>('POST', '/conversations', { type: 'group', name, members })
  await loadSocial()
  return id
}
/** Keeps a chat at the top of your list. */
export async function setFavorite(id: number, favorite: boolean) {
  patch(id, { favorite })
  try { await api('PUT', `/conversations/${id}/favorite`, { on: favorite }) } catch (e) { patch(id, { favorite: !favorite }); toast(errorText(e)) }
}
export const titleOf = (c: Conversation, me: number) => c.name ?? c.members.find(m => m.id !== me)?.displayName ?? 'Deleted account'
export const useUnread = () => useSocial(s => s.conversations.reduce((n, c) => n + c.unread, 0) + s.incoming.length)

function setTyping(conversationId: number, userId: number, until: number) {
  useSocial.setState(s => ({ typing: { ...s.typing, [conversationId]: { ...s.typing[conversationId], [userId]: until } } }))
}
function received(m: Message, from: User) {
  const mine = from.id === useSession.getState().me?.id
  const s = useSocial.getState()
  if (s.threads[m.conversationId]) append(m.conversationId, [m])
  setTyping(m.conversationId, m.userId, 0)
  const c = s.conversations.find(c => c.id === m.conversationId), me = useSession.getState().me!.id
  if (m.mentions.includes(me)) void ping(m, from, c, reading(m.conversationId), () => showChat(m.conversationId))
  if (!c) return refresh()
  patch(c.id, { last: m, unread: mine ? 0 : c.unread + 1, pings: mine ? 0 : c.pings + (m.mentions.includes(me) ? 1 : 0) })
  if (!mine && reading(c.id)) void markRead(c.id)
}

onLive(e => {
  if (e.t === 'message') received(e.message, e.from)
  if (e.t === 'reactions') setReactions(e.conversationId, e.messageId, e.reactions)
  if (e.t === 'social') refresh()
  if (e.t === 'read') { patch(e.conversationId, { unread: 0, pings: 0 }); clearPing(e.conversationId) }
  if (e.t === 'favorite') patch(e.conversationId, { favorite: e.on })
  if (e.t === 'presence') useSocial.setState(s => ({ friends: s.friends.map(f => (f.id === e.userId ? { ...f, online: e.online } : f)) }))
  if (e.t === 'typing') {
    setTyping(e.conversationId, e.userId, Date.now() + 3000)
    setTimeout(() => { if ((useSocial.getState().typing[e.conversationId]?.[e.userId] ?? 0) <= Date.now()) setTyping(e.conversationId, e.userId, 0) }, 3100)
  }
})
onReconnect(() => {
  refresh()
  // Threads may have gaps now. Open ones reload, the rest load when opened.
  useSocial.setState({ threads: {} })
  for (const id of open.keys()) void loadOlder(id)
})
window.addEventListener('focus', () => { for (const id of open.keys()) void markRead(id) })
useSession.subscribe((s, p) => { if (!s.me && p.me) useSocial.setState(blank, true) })
