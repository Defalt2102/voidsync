/* Runs in the VoidSync page itself, before its own scripts. `api` leads to the program. Fits what browsers do for a page to a program. */

// "VoidSync as an app" in the profile then says that this is it.
Object.defineProperty(navigator, 'standalone', { get: () => true })
// Notifications travel through the services of browser makers there. Here the program shows them itself, see below.
delete window.PushManager

// A click on a notification asks for the window. Next to the clock, it has to be opened first.
window.focus = () => api.front()

/* The number on the icon in the taskbar. */
const drawn = n => {
  const c = document.createElement('canvas'), g = c.getContext('2d')
  c.width = c.height = 32
  g.fillStyle = '#e5484d'; g.beginPath(); g.arc(16, 16, 16, 0, 7); g.fill()
  g.fillStyle = '#fff'; g.font = `700 ${n > 9 ? 17 : 22}px "Segoe UI", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'
  g.fillText(n > 99 ? '99' : String(n), 16, 17)
  return c.toDataURL()
}
navigator.setAppBadge = async (n = 0) => { if (!api.mini) api.badge(n, n ? drawn(n) : '') }
navigator.clearAppBadge = async () => { if (!api.mini) api.badge(0, '') }

// A click in a notification or in the menu next to the clock leads somewhere in the page, the way public/sw.js tells it.
api.onGo(to => navigator.serviceWorker?.dispatchEvent(new MessageEvent('message', { data: { go: to } })))

// The page prepares its sounds on the first click, as browsers want one. The program allows sound right away.
addEventListener('load', () => setTimeout(() => document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })), 1500))

/*
 * While nobody looks at VoidSync, the server would send notifications to the browser: private messages, friend requests,
 * being added to a group. The page only shows pings by itself. So this shows the rest, by the same rules as server/social.ts.
 */
if (!api.mini) {
  let mine = null
  const ask = path => fetch(`/api${path}`).then(r => (r.ok ? r.json() : null))
  const known = () => (mine ??= Promise.all([ask('/me'), ask('/social')]).catch(() => { mine = null; return [] }))
  const picture = async url => {
    try {
      const i = new Image()
      i.src = url
      await i.decode()
      const c = document.createElement('canvas'), g = c.getContext('2d'), s = Math.min(i.naturalWidth, i.naturalHeight)
      c.width = c.height = 128
      g.drawImage(i, (i.naturalWidth - s) / 2, (i.naturalHeight - s) / 2, s, s, 0, 0, 128, 128)
      return c.toDataURL()
    } catch { return '' }
  }
  const wanted = () => { try { return JSON.parse(localStorage.getItem('voidsync-pings') ?? '{}').popup !== false } catch { return true } }
  const said = m => m.body.replace(/<a?:(\w{2,32}):\d{5,25}>/g, ':$1:').slice(0, 200) || ({ gif: 'Sent a GIF', video: 'Sent a video', poll: 'Sent a poll', image: 'Sent a picture' }[m.attachment?.kind] ?? `Sent an invitation${m.attachment?.title ? `: ${m.attachment.title}` : ''}`)
  const TOLD = { request: n => `${n} wants to be friends`, friend: n => `You and ${n} are friends now`, group: (n, what) => `${n} added you to ${what}` }
  async function heard(e) {
    if (typeof e.data !== 'string') return
    const kind = e.data.slice(0, 20).match(/^\{"t":"([\w-]+)"/)?.[1]
    if (kind === 'social' || kind === 'muted' || kind === 'me') mine = null
    if ((kind !== 'message' && kind !== 'notice') || (!document.hidden && document.hasFocus()) || !wanted()) return
    const d = JSON.parse(e.data), who = d.from ?? d.notice?.user
    if (!who) return
    let [me, social] = await known()
    if (!me || me.mode === 'dnd' || who.id === me.id) return
    const name = social?.notes?.[who.id]?.nick || who.displayName
    let title, body, to
    if (kind === 'message') {
      let chat = social?.conversations.find(c => c.id === d.message.conversationId)
      // Someone's very first message makes a new chat.
      if (!chat) { mine = null; [me, social] = await known(); chat = social?.conversations.find(c => c.id === d.message.conversationId) }
      if (chat?.type !== 'dm' || chat.muted !== 'no' || d.message.mentions.includes(me.id)) return
      title = name; body = said(d.message); to = `chat:${chat.id}`
    } else {
      if (!TOLD[d.notice.kind]) return
      title = TOLD[d.notice.kind](name, d.notice.what); body = d.notice.text; to = d.notice.go
    }
    api.toast({ title, body, to, icon: who.avatar ? await picture(who.avatar) : '' })
  }
  const Socket = WebSocket
  window.WebSocket = class extends Socket { constructor(...a) { super(...a); this.addEventListener('message', e => void heard(e).catch(() => {})) } }
}
