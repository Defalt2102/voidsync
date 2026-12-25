/** Friends, chats, presence, typing. Everything here is driven by live events. */
import { complete } from '../lib/details.ts'
import { original } from '../lib/remoteImage.ts'
import { create } from 'zustand'
import type { Art, Conversation, Friend, Message, Muted, Outgoing, Quote, Reaction, Social, User } from '../../../shared/types.ts'
import { inWords } from '../../../shared/emotes.ts'
import { api, errorText, get } from '../lib/api.ts'
import { loadFeed } from '../lib/feeds.ts'
import { address } from '../lib/useFeed.ts'
import { splitPosts } from '../lib/posts.ts'
import { onLive, onReconnect } from '../lib/live.ts'
import { renew } from '../lib/renew.ts'
import { showChat, showDeskChat } from './board.ts'
import { clearPing, knock, ping } from './pings.ts'
import { useSession } from './session.ts'
import { toast } from './ui.ts'

interface Thread { messages: Message[]; done: boolean }
interface State extends Social { loaded: boolean; threads: Record<number, Thread>; typing: Record<number, Record<number, number>>; /** Pinned messages of chats that were opened. */ pins: Record<number, Message[]> }
const blank: State = { online: [], suggested: [], askDiscord: false, friends: [], incoming: [], outgoing: [], conversations: [], deskChats: [], loaded: false, threads: {}, typing: {}, pins: {}, blocked: [], notes: {}, watching: {} }
export const useSocial = create<State>(() => blank)
/** Conversations open on screen right now, so they never count as unread. */
const open = new Map<number, number>()

/** What you call someone, for lists that don't come from here. */
export const called = (u: User) => useSocial.getState().notes[u.id]?.nick || u.displayName
const isBlocked = (id: number) => useSocial.getState().blocked.some(b => b.id === id)
const lists = (s: Pick<Social, 'conversations' | 'deskChats'>, f: (c: Conversation) => Conversation) => ({ conversations: s.conversations.map(f), deskChats: s.deskChats.map(f) })
/** A chat by its id, those of shared boards too. */
const chatOf = (id: number) => { const s = useSocial.getState(); return s.conversations.find(c => c.id === id) ?? s.deskChats.find(c => c.id === id) }
/** Answers on their way, and whether something happened since that they can't know about. */
let flying = 0, late = false
export async function loadSocial() {
  flying++
  let got: Social
  try { got = await get<Social>('/social') } finally { if (!--flying && late) { late = false; setTimeout(() => void refresh()) } }
  // Private nicknames stand in for names wherever people are listed.
  const as = <T extends User>(list: T[]) => list.map(u => (got.notes[u.id]?.nick ? { ...u, displayName: got.notes[u.id].nick } : u))
  const s = { ...got, friends: as(got.friends), incoming: as(got.incoming), outgoing: as(got.outgoing), suggested: as(got.suggested), ...lists(got, c => ({ ...c, members: as(c.members) })) }
  // Groups can have many people. Those that didn't change stay the same object, so their messages aren't drawn again.
  const had = new Map([...useSocial.getState().conversations, ...useSocial.getState().deskChats].map(c => [c.id, c.members]))
  Object.assign(s, lists(s, c => { const old = had.get(c.id); return old && JSON.stringify(old) === JSON.stringify(c.members) ? { ...c, members: old } : c }))
  useSocial.setState({ ...s, loaded: true })
  for (const c of [...s.conversations, ...s.deskChats]) if (c.unread && reading(c.id)) void markRead(c.id)
}
let loading = false, again = false
/** One at a time: whatever happens meanwhile is covered by one more at the end. */
async function refresh() {
  if (loading) return void (again = true)
  loading = true
  try { do { again = false; await loadSocial() } while (again) } catch { /* the next event or reconnect tries again */ } finally { loading = false }
}
/** Shared-Chats in view. They're always open on their board, so being open says nothing. */
const inView = new Set<number>()
export function setInView(id: number, on: boolean) {
  if (on) inView.add(id); else inView.delete(id)
  if (on && reading(id)) void markRead(id)
}
export const reading = (id: number) => open.has(id) && (inView.has(id) || !chatOf(id)?.desk) && !document.hidden && document.hasFocus()

/** Chats being read further up. The others let go of old messages, which come back when scrolling there. */
export const readingUp = new Set<number>()
const KEPT = 250
function trim(id: number) {
  useSocial.setState(s => {
    const t = s.threads[id]
    return t && t.messages.length > KEPT && !readingUp.has(id) ? { threads: { ...s.threads, [id]: { messages: t.messages.slice(-KEPT / 2), done: false } } } : s
  })
}
function append(id: number, incoming: Message[], done?: boolean) {
  useSocial.setState(s => {
    const t = s.threads[id] ?? { messages: [], done: false }
    const all = [...new Map([...t.messages, ...incoming].map(m => [m.id, m])).values()].sort((a, b) => a.id - b.id)
    return { threads: { ...s.threads, [id]: { messages: all, done: done ?? t.done } } }
  })
}
const patch = (id: number, p: Partial<Conversation>) =>
  useSocial.setState(s => lists(s, c => (c.id === id ? { ...c, ...p } : c)))

const read = (id: number) => {
  patch(id, { unread: 0, pings: 0, lastRead: chatOf(id)?.last?.id ?? 0 })
  clearPing(id)
}
export async function markRead(id: number) {
  if (!chatOf(id)?.unread) return
  read(id)
  await api('POST', `/conversations/${id}/read`).catch(() => {})
}
export function openThread(id: number) {
  open.set(id, (open.get(id) ?? 0) + 1)
  // Back to where reading stopped, which can be further than one page.
  const c = chatOf(id)
  if (!useSocial.getState().threads[id]) void loadOlder(id, c && c.unread > 35 ? c.lastRead : undefined)
  if (!useSocial.getState().pins[id]) void loadPins(id)
  if (reading(id)) void markRead(id)
  return () => { const n = open.get(id)! - 1; if (n) open.set(id, n); else open.delete(id) }
}
const loadPins = (id: number) => get<Message[]>(`/conversations/${id}/pins`).then(list => useSocial.setState(s => ({ pins: { ...s.pins, [id]: list } })), () => {})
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
/** Artwork saved before 1.16 doesn't know whether it's explicit. Danbooru does. */
async function rated(o?: Outgoing): Promise<Outgoing | undefined> {
  const id = o && 'art' in o && o.art.explicit === undefined && o.art.key.match(/^danbooru:(\d+)$/)?.[1]
  if (!id) return o
  const found = await Promise.race([loadFeed<Art>(address('danbooru', { q: [`id:${id}`], sensitive: true, explicit: true })).catch(() => null), new Promise<null>(r => setTimeout(() => r(null), 4000))])
  // Not sure counts as explicit.
  return { art: { ...o.art, explicit: found?.items[0]?.explicit ?? true } }
}
/** An artwork the way others can see it. */
export const shareable = async (art: Art) => ((await rated(portable({ art: await complete(art) }))) as { art: Art }).art
export const attachable = async (o?: Outgoing): Promise<Outgoing | undefined> => (o && 'stack' in o ? { stack: (await Promise.all(o.stack.map(one))) as Outgoing[] } : one(o))
const one = async (o?: Outgoing) => rated(portable(o && 'art' in o ? { art: await complete(o.art) } : o))
export async function sendMessage(id: number, body: string, given?: Outgoing, replyTo?: number) {
  const attachment = await attachable(given)
  append(id, [await api<Message>('POST', `/conversations/${id}/messages`, { body, attachment, replyTo })])
}
export const editMessage = (m: Message, body: string) => api('PATCH', `/conversations/${m.conversationId}/messages/${m.id}`, { body })
export const pinMessage = (m: Message, on: boolean) => api(on ? 'PUT' : 'DELETE', `/conversations/${m.conversationId}/messages/${m.id}/pin`).catch(e => toast(errorText(e)))
export const find = (id: number, q: string, what: string, before?: number) => get<Message[]>(`/conversations/${id}/find?${new URLSearchParams({ q, what, ...(before && { before: String(before) }) })}`)
function changed(m: Message) {
  useSocial.setState(s => {
    const t = s.threads[m.conversationId], pins = s.pins[m.conversationId]
    return {
      ...(t && { threads: { ...s.threads, [m.conversationId]: { ...t, messages: t.messages.map(x => (x.id === m.id ? m : x.reply?.id === m.id ? { ...x, reply: { ...x.reply, body: inWords(m.body).slice(0, 160) } } : x)) } } }),
      ...(pins && { pins: { ...s.pins, [m.conversationId]: !m.pinned ? pins.filter(x => x.id !== m.id) : pins.some(x => x.id === m.id) ? pins.map(x => (x.id === m.id ? m : x)) : [m, ...pins] } }),
    }
  })
  if (useSocial.getState().conversations.find(c => c.id === m.conversationId)?.last?.id === m.id) patch(m.conversationId, { last: m })
}
/** Your whole vote. Shown at once, and put back if it didn't count. */
export async function vote(m: Message, choices: number[]) {
  const me = useSession.getState().me!.id
  changed({ ...m, votes: m.votes?.map((v, i) => [...v.filter(u => u !== me), ...(choices.includes(i) ? [me] : [])]) })
  try { await api('PUT', `/conversations/${m.conversationId}/messages/${m.id}/vote`, { choices }) } catch (e) { changed(m); toast(errorText(e)) }
}
/** A message was deleted, here or by whoever wrote it. */
function gone(id: number, message: number) {
  useSocial.setState(s => {
    const t = s.threads[id], pins = { ...s.pins, ...(s.pins[id] && { [id]: s.pins[id].filter(m => m.id !== message) }) }
    return t ? { pins, threads: { ...s.threads, [id]: { ...t, messages: t.messages.filter(m => m.id !== message).map(m => (m.reply?.id === message ? { ...m, reply: null } : m)) } } } : s
  })
  // What's last and unread may have changed too.
  const c = chatOf(id)
  if (!c || c.last?.id === message || message > c.lastRead) void refresh()
}
/** For everyone in the chat, and for good. */
export async function deleteMessage(m: Message) {
  try { await api('DELETE', `/conversations/${m.conversationId}/messages/${m.id}`); gone(m.conversationId, m.id) } catch (e) { toast(errorText(e)) }
}
export const useOnline = (id?: number) => useSocial(s => id !== undefined && s.online.includes(id))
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
export const gist = (m: Message | Quote) => inWords(splitPosts(m.body).rest) || (m.body && 'Post on X') || ('attachment' in m && m.attachment?.kind === 'stack' && `${m.attachment.items.length} ${m.attachment.items.some(i => i.kind === 'video') ? 'pictures and videos' : 'pictures'}`) || { stack: 'Pictures', image: 'Image', video: 'Video', gif: 'GIF', art: 'Artwork', list: 'Checklist', room: 'Watchroom', album: 'Shared folder', drawing: 'Drawing board', countdown: 'Countdown', game: 'Guess the character', tier: 'Tier list', duel: 'Art duel', desk: 'Shared board', gallery: 'Gallery', poll: 'Poll', sticker: 'Sticker', tour: 'Tour of a shared board' }[('kind' in m ? m.kind : m.attachment?.kind) ?? 'image']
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
export async function joinGroup(code: string) {
  const { id } = await api<{ id: number }>('POST', '/conversations/join', { code })
  await loadSocial()
  return id
}
/** Keeps a chat at the top of your list. */
export async function setFavorite(id: number, favorite: boolean) {
  patch(id, { favorite })
  try { await api('PUT', `/conversations/${id}/favorite`, { on: favorite }) } catch (e) { patch(id, { favorite: !favorite }); toast(errorText(e)) }
}
export async function setMuted(id: number, muted: Muted) {
  const before = chatOf(id)?.muted ?? 'no'
  patch(id, { muted })
  try { await api('PUT', `/conversations/${id}/mute`, { muted }) } catch (e) { patch(id, { muted: before }); toast(errorText(e)) }
}
/** What still asks for your attention in a chat. */
export const loud = (c: Conversation) => (c.muted === 'no' ? c.unread : c.muted === 'pings' ? c.pings : 0)
/** Newest first, for choosing one. */
export const recent = (list: Conversation[]) => [...list].sort((a, b) => Number(b.favorite) - Number(a.favorite) || (b.last?.createdAt ?? 0) - (a.last?.createdAt ?? 0))
export const titleOf = (c: Conversation, me: number) => c.name ?? c.members.find(m => m.id !== me)?.displayName ?? 'Deleted account'
export const useUnread = () => useSocial(s => s.conversations.reduce((n, c) => n + loud(c), 0) + s.incoming.length)
/** The same for the Shared-Chat of a shared board, or of all of them. */
export const useDeskUnread = (desk?: number) => useSocial(s => s.deskChats.reduce((n, c) => n + (desk === undefined || c.desk === desk ? loud(c) : 0), 0))

function setTyping(conversationId: number, userId: number, until: number) {
  useSocial.setState(s => ({ typing: { ...s.typing, [conversationId]: { ...s.typing[conversationId], [userId]: until } } }))
}
function received(m: Message, from: User) {
  const mine = from.id === useSession.getState().me?.id
  const s = useSocial.getState()
  if (s.threads[m.conversationId]) { append(m.conversationId, [m]); trim(m.conversationId) }
  setTyping(m.conversationId, m.userId, 0)
  const c = chatOf(m.conversationId), me = useSession.getState().me!.id
  if (isBlocked(from.id)) return
  const quiet = mine || c?.muted === 'all' || useSession.getState().me!.mode === 'dnd'
  if (m.mentions.includes(me) && !quiet) void ping(m, { ...from, displayName: called(from) }, c, reading(m.conversationId), () => (c?.desk ? showDeskChat(c.desk) : showChat(m.conversationId)))
  // Private chats make a sound with every message, the others only with pings. The first message of a new chat can be faster than the chat.
  else if (!quiet) void (c ? Promise.resolve() : loadSocial()).then(() => { const now = chatOf(m.conversationId); if (now?.type === 'dm' && now.muted === 'no') void knock(m) }, () => {})
  if (!c) return void refresh()
  patch(c.id, { last: m, unread: mine ? 0 : c.unread + 1, pings: mine ? 0 : c.pings + (m.mentions.includes(me) ? 1 : 0), ...(mine && { lastRead: m.id }) })
  if (!mine && reading(c.id)) void markRead(c.id)
}

onLive(e => {
  if (flying && ['message', 'message-changed', 'favorite', 'muted', 'read', 'presence'].includes(e.t) || flying && e.t === 'social' && e.user) late = true
  if (e.t === 'message') received(e.message, e.from)
  if (e.t === 'reactions') setReactions(e.conversationId, e.messageId, e.reactions)
  if (e.t === 'social' && e.user) { const u = e.user, { displayName } = u; useSocial.setState(s => { const { threads: _, pins: __, typing: ___, ...rest } = s; return renew(rest, { ...u, displayName: s.notes[u.id]?.nick || displayName }) }) }
  else if (e.t === 'social') void refresh()
  if (e.t === 'desk') { const c = useSocial.getState().deskChats.find(c => c.desk === e.desk.id); if (c && (c.name !== e.desk.name || c.ownerId !== e.desk.ownerId)) patch(c.id, { name: e.desk.name, ownerId: e.desk.ownerId }) }
  if (e.t === 'read') read(e.conversationId)
  if (e.t === 'message-changed') changed(e.message)
  if (e.t === 'muted') patch(e.conversationId, { muted: e.muted })
  if (e.t === 'favorite') patch(e.conversationId, { favorite: e.on })
  if (e.t === 'message-gone') gone(e.conversationId, e.messageId)
  if (e.t === 'presence') useSocial.setState(s => ({ online: [...s.online.filter(id => id !== e.userId), ...(e.online ? [e.userId] : [])], friends: s.friends.map(f => (f.id === e.userId ? { ...f, online: e.online } : f)) }))
  if (e.t === 'watching') useSocial.setState(s => { const { [e.userId]: _, ...watching } = s.watching; return { watching: e.room ? { ...watching, [e.userId]: e.room } : watching } })
  if (e.t === 'typing' && !isBlocked(e.userId)) {
    setTyping(e.conversationId, e.userId, Date.now() + 3000)
    setTimeout(() => { if ((useSocial.getState().typing[e.conversationId]?.[e.userId] ?? 0) <= Date.now()) setTyping(e.conversationId, e.userId, 0) }, 3100)
  }
})
onReconnect(() => {
  void refresh()
  // Threads may have gaps now. Open ones reload, the rest load when opened.
  useSocial.setState({ threads: {}, pins: {} })
  for (const id of open.keys()) { void loadOlder(id); void loadPins(id) }
})
window.addEventListener('focus', () => { for (const id of open.keys()) void markRead(id) })
useSession.subscribe((s, p) => { if (!s.me && p.me) useSocial.setState(blank, true) })
