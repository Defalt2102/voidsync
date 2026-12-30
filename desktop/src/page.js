/* Runs in the VoidSync page itself, before its own scripts. `api` leads to the program. Fits what browsers do for a page to a program. */

// "VoidSync as an app" in the profile then says that this is it.
Object.defineProperty(navigator, 'standalone', { get: () => true })
// Notifications travel through the services of browser makers there. Here the program shows them itself, see below.
delete window.PushManager

// The page doesn't offer the program to those who have it, tells the server its version for VoidMonitor, and tells it which keys write a note.
window.voidsyncProgram = api.program
window.voidsyncDesk = what => api.know(JSON.parse(JSON.stringify(what)))
api.onWrite(() => window.dispatchEvent(new CustomEvent('voidsync-write')))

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
  const pings = () => { try { return JSON.parse(localStorage.getItem('voidsync-pings') ?? '{}') } catch { return {} } }
  async function heard(e) {
    if (typeof e.data !== 'string') return
    const kind = e.data.slice(0, 20).match(/^\{"t":"([\w-]+)"/)?.[1]
    if (kind === 'desktop') return api.update()
    if (kind === 'social' || kind === 'muted' || kind === 'me') mine = null
    if ((kind !== 'message' && kind !== 'notice') || (!document.hidden && document.hasFocus()) || pings().popup === false) return
    const d = JSON.parse(e.data)
    let [me, social] = await known()
    // Someone's very first message makes a new chat.
    if (social && kind === 'message' && ![...social.conversations, ...social.deskChats ?? []].some(c => c.id === d.message.conversationId)) { mine = null; [me, social] = await known() }
    const t = me && social && tell(d, me, social)
    // Pings are the page's own business.
    if (t && !t.ping) api.toast({ title: t.title, body: t.body, to: t.to, icon: t.who.avatar ? await picture(t.who.avatar) : '' })
  }
  const Socket = WebSocket
  window.WebSocket = class extends Socket { constructor(...a) { super(...a); this.addEventListener('message', e => void heard(e).catch(() => {})) } }

  /*
   * Closed to the tray, the page is let go unless something still needs it: the radio, a stream or shared sound of this
   * person, a file on its way up, or one that waits in a chat to be sent. What's typed there is kept by the page itself.
   */
  const live = new Set(), take = s => { for (const t of s.getTracks()) live.add(t); return s }
  const m = navigator.mediaDevices
  for (const name of ['getDisplayMedia', 'getUserMedia']) if (m?.[name]) { const f = m[name].bind(m); m[name] = (...a) => f(...a).then(take) }
  // The radio takes the sound of something, with a tiny picture nobody sees. Streams want the picture.
  if (m?.getDisplayMedia) { const f = m.getDisplayMedia; m.getDisplayMedia = async o => { await api.sharing(o?.video?.width === 160 ? 'sound' : 'picture'); return f(o) } }
  let sending = 0
  const send = XMLHttpRequest.prototype.send
  XMLHttpRequest.prototype.send = function (body) { if (body) { sending++; this.addEventListener('loadend', () => { sending-- }, { once: true }) } return send.call(this, body) }
  api.onAsk(() => {
    // Someone's shared sound has no button for it.
    const radio = document.querySelector('.tuner'), key = radio?.querySelector('[aria-label="Pause for everyone"], [aria-label="Play for everyone"]')
    const busy = radio && (!key || (key.ariaLabel === 'Pause for everyone' && !key.disabled)) ? 'the radio is on' : [...live].some(t => t.readyState === 'live') ? 'you’re sharing sound or a picture'
      : sending > 0 || document.querySelector('.going-up') ? 'a file is on its way up' : document.querySelector('.pending > li') ? 'a file waits in a chat to be sent' : document.querySelector('[role=status].strip') ? 'you’re live, on a tour or trying on a theme' : ''
    // For Rift: which blocks go on in a window of their own when VoidSync closes. A watchroom that plays or has others in it, and what else plays here.
    const on = r => Number(r.querySelector('.faces small')?.textContent.match(/\d+/)) > 1 || (!r.matches('.bare') && (!!r.querySelector('[aria-label="Pause for everyone"]') || !r.querySelector('.play')))
    const heard = [...document.querySelectorAll('audio, video')].filter(e => !e.paused && !e.muted && e.volume), at = e => e.closest('[data-block]')?.dataset.block
    const pop = [...new Set([...[...document.querySelectorAll('.room.joint')].filter(on), ...heard.filter(e => !e.closest('.tuner, .block-radio'))].map(at).filter(Boolean))], sharing = [...live].some(t => t.readyState === 'live')
    const tuned = !sharing && (key ? key.ariaLabel === 'Pause for everyone' : !!radio) && Number(sessionStorage.getItem('voidsync-radio-tuned')) || 0
    const together = pop.length > 0 || heard.length > 0 || sharing || !!tuned
    return { busy, together, pop, tuned, here: [...document.querySelectorAll('.block-radio')].map(at), sending: sending > 0 || !!document.querySelector('.going-up'), pings: pings() }
  })
}
