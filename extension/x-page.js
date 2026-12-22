/**
 * Runs in X's own page, only inside a VoidSync block. Asks X for new posts now and then,
 * the way its "." shortcut does, and leaves X alone while you read further down.
 */
if (window !== window.top && window.name === 'voidsync-x') (() => {
  // A service worker would answer later page loads itself, with the headers that forbid showing X in a block.
  try { ServiceWorkerContainer.prototype.register = () => Promise.reject(new Error('Not available here')) } catch { /* not supported */ }

  const EVERY = 2 * 60_000, QUARTER = 15 * 60_000
  // When X shows an error or nothing at all, how long to wait before each new try, and how long X may be silent.
  const RETRY = [8000, 30_000, 2 * 60_000, 10 * 60_000], SILENT = 45_000
  let failed = 0
  const tries = n => { try { if (n === undefined) return Number(sessionStorage.voidsyncTries) || 0; sessionStorage.voidsyncTries = n } catch { return 0 } }
  let last = Date.now(), pausedUntil = 0, opened = Date.now(), reloaded = opened, visible = true, heard = 0
  new PerformanceObserver(l => {
    for (const e of l.getEntries()) {
      if (!/\/graphql\/[^/]+\/\w*(Timeline|Tweets)/.test(e.name)) continue
      heard = last = Date.now()
      // X counts requests in blocks of 15 minutes.
      if (e.responseStatus === 429) pausedUntil = Date.now() + QUARTER
      if (e.responseStatus >= 400) failed ||= Date.now()
      else { failed = 0; tries(0) }
    }
  }).observe({ type: 'resource', buffered: true })
  addEventListener('DOMContentLoaded', () => new IntersectionObserver(l => { visible = l.at(-1).isIntersecting }).observe(document.documentElement))

  // Only what runs newest first gets new posts: a timeline, an account, a search sorted by "Latest".
  // Other searches and opened posts stay as they are.
  const live = () => (location.pathname === '/search' ? new URLSearchParams(location.search).get('f') === 'live' : /^\/\w+\/?$/.test(location.pathname))
  const place = () => location.pathname + new URLSearchParams(location.search).get('q'), start = place()
  const busy = () => document.hidden || !visible || scrollY > 60 || document.querySelector('[role="dialog"]') || document.activeElement?.closest('input, textarea, [contenteditable="true"]')
  function press() {
    for (const [type, code] of [['keydown', 190], ['keypress', 46], ['keyup', 190]]) {
      document.body.dispatchEvent(new KeyboardEvent(type, { key: '.', code: 'Period', keyCode: code, which: code, charCode: type === 'keypress' ? 46 : 0, bubbles: true, cancelable: true }))
    }
  }
  /** Only a page without a single post is loaded again, so nothing anyone reads goes away. */
  function broken(now) {
    if (now < pausedUntil || !live() || place() !== start || busy() || document.querySelector('article')) return false
    // Silence can also mean there's nothing to load, such as an account that's gone. That isn't tried forever.
    const since = failed || (!heard && tries() < RETRY.length && now - opened > SILENT ? opened + SILENT : 0)
    return since > 0 && now - since > RETRY[Math.min(tries(), RETRY.length - 1)]
  }
  setInterval(() => {
    const now = Date.now()
    if (broken(now)) { tries(tries() + 1); failed = 0; return location.reload() }
    if (now < pausedUntil || now - last < EVERY || !live() || busy()) return
    last = now
    press()
    // If X didn't react, the page is loaded again, at most every 10 minutes. Never where someone went by themselves.
    setTimeout(() => {
      if (heard >= now || Date.now() < pausedUntil || busy() || !live() || place() !== start || Date.now() - reloaded < 10 * 60_000) return
      reloaded = Date.now()
      location.reload()
    }, 10_000)
  }, 5000)
})()
