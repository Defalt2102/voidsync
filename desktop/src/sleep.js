/*
 * Other sites in blocks (X, YouTube, Twitch, Spotify) each run in a process of their own. Those nobody can see go to sleep:
 * a picture of how they looked takes their place, and a click brings them back. Never one that makes sound, floats above
 * other windows, or holds something that's being written. Watchrooms and the radio are left alone, as others start those.
 */
{
  const LOOK = 5000, /** Taking a picture could be felt as a hitch, so it waits for a moment without the mouse and keys, but not forever. */ CALM = 3, LATE = 5 * 60_000, FAR = 20_000, HIDDEN = 60_000, IDLE = 15 * 60_000, STILL = 60_000
  /** Sites whose players are plain videos, so asking them is enough. Others may play where nobody can look. */
  const PLAIN = /(^|\.)(youtube(-nocookie)?\.com|twitch\.tv|vimeo\.com|kick\.com|bilibili\.com|nicovideo\.jp)$/
  const NAMES = [[/youtube/, 'YouTube'], [/twitch/, 'Twitch'], [/spotify/, 'Spotify'], [/(^|\.)x\.com$|twitter/, 'X'], [/vimeo/, 'Vimeo'], [/kick\.com/, 'Kick'], [/bilibili/, 'Bilibili'], [/nicovideo/, 'Niconico'], [/soundcloud/, 'SoundCloud']]
  const known = new WeakMap(), of = el => known.get(el) ?? known.set(el, { near: Date.now(), still: '', at: 0, asleep: false, since: Date.now() }).get(el)
  const host = el => { try { const u = new URL(el.src); return /^https?:$/.test(u.protocol) && u.origin !== location.origin ? u.hostname : '' } catch { return '' } }
  let hidden = document.hidden ? Date.now() : 0, busy = false
  document.addEventListener('visibilitychange', () => { hidden = document.hidden ? Date.now() : 0 })

  /** What goes on in there, told by src/preload.js in that frame. Null if it doesn't answer, and then it stays awake. */
  const ask = el => new Promise(done => {
    const c = new MessageChannel(), t = setTimeout(done, 2500, null)
    c.port1.onmessage = e => { clearTimeout(t); c.port1.close(); done(e.data) }
    try { el.contentWindow.postMessage({ voidsync: 'resting?' }, '*', [c.port2]) } catch { done(null) }
  })
  /** The part of it that's on the screen, if that's enough and nothing lies on top. */
  function seen(el) {
    const r = el.getBoundingClientRect(), x = Math.max(0, r.left), y = Math.max(0, r.top), width = Math.min(innerWidth, r.right) - x, height = Math.min(innerHeight, r.bottom) - y
    if (width < 60 || height < 60 || width * height < r.width * r.height * .4) return null
    if ([[.5, .5], [.04, .04], [.96, .04], [.04, .96], [.96, .96]].some(([a, b]) => document.elementFromPoint(x + width * a, y + height * b) !== el)) return null
    const part = n => `${(n * 100).toFixed(2)}%`
    return { at: { x, y, width, height }, box: { left: part((x - r.left) / r.width), top: part((y - r.top) / r.height), width: part(width / r.width), height: part(height / r.height) } }
  }
  async function snap(el, s) {
    const v = document.hidden ? null : seen(el), p = v && await api.picture(v.at)
    if (p) { s.still = p; s.box = v.box; s.at = Date.now() }
  }

  function sleep(el, s, was) {
    s.asleep = true
    s.src = el.getAttribute('src'); s.pos = was.live ? 0 : was.pos
    const name = NAMES.find(([r]) => r.test(host(el)))?.[1] ?? host(el)
    // Lazy ones would wait until they're seen, and go on until then.
    el.loading = 'eager'
    el.addEventListener('load', () => {
      const d = el.contentDocument
      if (!s.asleep || !d) return
      const make = (tag, style, on = d.body) => { const x = d.createElement(tag); Object.assign(x.style, style); on.append(x); return x }
      Object.assign(d.body.style, { margin: 0, height: '100vh', overflow: 'hidden', background: '#150e26', cursor: 'pointer', font: '600 14px system-ui, sans-serif', color: '#fff' })
      if (s.still) { const i = make('img', { position: 'fixed', ...s.box, filter: 'brightness(.62)' }); i.alt = ''; i.src = s.still }
      const b = make('button', { position: 'fixed', inset: 0, width: '100%', border: 0, background: 'none', color: 'inherit', font: 'inherit', cursor: 'pointer', display: 'grid', placeContent: 'center' })
      b.type = 'button'
      const t = make('span', { padding: '10px 16px', borderRadius: '99px', background: '#0c0716cc' }, b)
      t.textContent = `${name} is resting. Click to go on`
      b.addEventListener('click', () => wake(el, s))
    }, { once: true })
    el.setAttribute('srcdoc', '<!doctype html><title>Resting</title><body></body>')
    s.watch = new MutationObserver(() => { if (el.getAttribute('src') !== s.src) wake(el, s, true) })
    s.watch.observe(el, { attributes: true, attributeFilter: ['src'] })
  }
  /** Goes on where it was, for players that can start in the middle. `other`: it was given something else to show. */
  function wake(el, s, other) {
    if (!s.asleep) return
    s.asleep = false; s.near = Date.now(); s.watch.disconnect()
    if (!other && s.pos > 5) {
      const u = new URL(el.src), n = Math.floor(s.pos)
      if (/youtube/.test(u.hostname)) u.searchParams.set('start', n)
      else if (u.hostname === 'player.twitch.tv' && u.searchParams.has('video')) u.searchParams.set('time', `${n}s`)
      else if (/vimeo/.test(u.hostname)) u.hash = `t=${n}s`
      if (u.href !== el.src) el.src = u.href
    }
    el.removeAttribute('srcdoc')
  }

  async function look() {
    const now = Date.now(), due = [], shown = []
    for (const el of document.querySelectorAll('.block iframe')) {
      const s = of(el)
      if (s.asleep || !host(el) || el.closest('.room')) continue
      const r = el.getBoundingClientRect(), out = Math.max(-r.right / innerWidth, -r.bottom / innerHeight, (r.left - innerWidth) / innerWidth, (r.top - innerHeight) / innerHeight)
      if (out < .75) s.near = now
      if (out < 0 && !document.hidden) shown.push([el, s])
      if (now - s.near > FAR || (hidden && now - hidden > HIDDEN)) due.push([el, s, false])
      else due.push([el, s, true])
    }
    if (!due.length) return
    const p = await api.state()
    if (!p.rest) return
    for (const [el, s, idle] of due) {
      if (idle && p.idle * 1000 < IDLE) continue
      const was = await ask(el)
      if (!was || was.sound || was.floating || was.writing) continue
      // Something can be heard, and it may well be this.
      if ((p.audible || p.muted) && (was.unsure || !PLAIN.test(host(el)))) continue
      // Someone may be watching without touching anything.
      if (idle && was.playing) continue
      if (idle) await snap(el, s)
      if (el.isConnected && !s.asleep) sleep(el, s, was)
    }
    const old = shown.filter(([, s]) => !s.asleep && now - s.at > STILL && now - s.near < LOOK * 2).sort((a, b) => a[1].at - b[1].at)[0]
    if (old && (p.idle >= CALM || (now - old[1].at > LATE && now - old[1].since > LATE))) await snap(...old)
  }
  setInterval(() => { if (busy) return; busy = true; void look().catch(() => {}).finally(() => { busy = false }) }, LOOK)
}
