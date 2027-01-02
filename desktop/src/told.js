/* Which events are worth a notification, and its words. By the same rules as server/social.ts and web/src/state/pings.ts. Used by the page (src/page.js) and by the part that stays when the page is gone (src/background.js). */
const TOLD = { request: n => `${n} wants to be friends`, friend: n => `You and ${n} are friends now`, group: (n, what) => `${n} added you to ${what}`, live: (n, what) => `${n} is live on ${what}` }
const said = m => m.body.replace(/<a?:(\w{2,32}):\d{5,25}>/g, ':$1:').slice(0, 200) || ({ gif: 'Sent a GIF', video: 'Sent a video', poll: 'Sent a poll', image: 'Sent a picture' }[m.attachment?.kind] ?? `Sent an invitation${m.attachment?.title ? `: ${m.attachment.title}` : ''}`)
/** `social` is what /api/social says. `ping` is for being named in a message, `private` for one in a chat of two. */
export function tell(e, me, social) {
  const who = e.t === 'message' ? e.from : e.notice?.user
  if (!who || who.id === me.id || me.mode === 'dnd' || me.focus?.until > Date.now() || social.blocked?.some(b => b.id === who.id)) return null
  const name = social.notes?.[who.id]?.nick || who.displayName
  if (e.t === 'notice') return TOLD[e.notice.kind] ? { title: TOLD[e.notice.kind](name, e.notice.what), body: e.notice.text, to: e.notice.go, who } : null
  const m = e.message, chat = [...social.conversations, ...(social.deskChats ?? [])].find(c => c.id === m.conversationId)
  if (!chat || chat.muted === 'all') return null
  const to = chat.desk ? `desk:${chat.desk}` : `chat:${chat.id}`
  if (m.mentions.includes(me.id)) return { ping: true, title: `${name} pinged ${m.everyone ? 'everyone' : 'you'}${chat.name ? ` in ${chat.name}` : ''}`, body: said(m), to, who }
  return chat.type === 'dm' && chat.muted === 'no' ? { private: true, title: name, body: said(m), to, who } : null
}
