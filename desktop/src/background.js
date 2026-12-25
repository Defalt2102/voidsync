/**
 * What's left of VoidSync once its page was let go: one connection to the server, which hears of messages, pings and
 * friend requests. It keeps nothing but the list of chats, for their names and what's unread.
 */
import { tell } from './told.js'

const COOKIE = 'voidsync_session'
/** What still waits for this person, as the page counts it. */
export function waiting(social, notices) {
  const loud = c => (c.muted === 'no' ? c.unread : c.muted === 'pings' ? c.pings : 0)
  return [...social.conversations, ...(social.deskChats ?? [])].reduce((n, c) => n + loud(c), 0) + social.incoming.length + notices.filter(n => !n.seen && !['request', 'ping'].includes(n.kind)).length
}

/**
 * `ask(path)` answers with a Response, signed in as this person. `told` gets what to show, `count` how much is unread.
 * `lost` is called when the server can be reached but this connection can't, as behind some proxies: then only the page helps.
 */
export function background({ home, cookies, ask, told, count, lost, newer = () => {}, Socket = WebSocket }) {
  let on = false, ws = null, timer = 0, tries = 0, misses = 0, me = null, social = null, notices = [], again = 0, first = null
  const json = path => ask(`/api${path}`).then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
  const tally = () => { if (on) count(waiting(social, notices)) }
  async function learn() { [me, social, notices] = await Promise.all([json('/me'), json('/social'), json('/notices')]); if (me) tally() }
  /** Something changed that isn't in the event. Several at once are asked for once. */
  const soon = () => { clearTimeout(again); again = setTimeout(() => void learn().catch(() => {}), 1500) }
  const chat = id => [...social.conversations, ...(social.deskChats ?? [])].find(c => c.id === id)

  async function heard(e) {
    if (e.t === 'desktop') return newer()
    if (e.t === 'me') { me = { ...me, ...e.me }; return }
    if (e.t === 'message') {
      // Someone's very first message makes a new chat.
      if (!chat(e.message.conversationId)) await learn()
      else if (e.from.id !== me.id) { const c = chat(e.message.conversationId); c.unread++; if (e.message.mentions.includes(me.id)) c.pings++ }
    } else if (e.t === 'read') { const c = chat(e.conversationId); if (c) c.unread = c.pings = 0 }
    else if (e.t === 'muted') { const c = chat(e.conversationId); if (c) c.muted = e.muted }
    else if (e.t === 'notice') notices = [e.notice, ...notices.filter(n => n.key !== e.notice.key)]
    else if (e.t === 'notices-seen') notices = notices.map(n => (e.key === undefined || n.key === e.key ? { ...n, seen: true } : n))
    else if (e.t === 'notice-gone') notices = e.key === null ? [] : notices.filter(n => n.key !== e.key)
    else { if ((e.t === 'social' && !e.user) || e.t === 'message-gone' || e.t === 'desk' || e.t === 'desk-gone') soon(); return }
    tally()
    const t = on && tell(e, me, social)
    if (t) told(t)
  }

  const settle = v => { first?.(v); first = null }
  async function open() {
    clearTimeout(timer)
    if (!on || ws) return
    let reached = false
    try {
      await learn(); reached = true
      if (!on) return
      // Nobody is signed in, so there's nobody to tell anything.
      if (!me) { count(0); return settle('out') }
      const [c] = await cookies.get({ url: home, name: COOKIE })
      if (!c) return settle('out')
      if (!on) return
      const s = (ws = new Socket(`${home.replace(/^http/, 'ws')}/ws`, { headers: { Cookie: `${COOKIE}=${c.value}`, Origin: home } }))
      let good = false, line = Promise.resolve()
      s.onopen = () => { good = true; tries = misses = 0; settle('on') }
      s.onmessage = m => { if (typeof m.data === 'string') line = line.then(() => heard(JSON.parse(m.data))).catch(() => {}) }
      s.onerror = () => {}
      s.onclose = () => { if (ws !== s) return; ws = null; if (!good) misses++; retry() }
    } catch (e) {
      // Answered 401: signed out in the meantime. That's how servers say it that have no such person anymore.
      if (e.message === '401') { me = null; count(0); return settle('out') }
      if (!reached) retry(); else { misses++; retry() }
    }
  }
  function retry() {
    if (!on) return
    if (misses >= 3) { settle('no'); on = false; return lost() }
    clearTimeout(timer)
    timer = setTimeout(open, Math.min(60_000, 1000 * 2 ** tries++) * (0.7 + Math.random() * 0.6))
  }
  return {
    get on() { return on },
    /** Resolves to `on` once it listens, `out` if nobody is signed in, or `no`. */
    start: () => { if (on) return Promise.resolve('on'); on = true; tries = misses = 0; const p = new Promise(done => { first = done }); void open(); return p },
    stop: () => { on = false; clearTimeout(timer); clearTimeout(again); settle('no'); const s = ws; ws = null; try { s?.close() } catch { /* it never opened */ } },
    /** The computer woke up: what looked connected may be long gone. */
    fresh: () => { if (!on) return; const s = ws; ws = null; try { s?.close() } catch { /* gone */ } tries = 0; void open() },
  }
}
