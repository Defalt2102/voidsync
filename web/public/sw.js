/**
 * Works for VoidSync in the background of a browser: notifications while it's closed, things shared from other apps, a page
 * for when there's no connection, and videos. Registered by src/lib/worker.ts. The app itself is never kept here, so it's always the newest.
 */
const OFFLINE = 'voidsync-offline', SHARED = 'voidsync-shared', PAGE = '/offline.html'
const firefox = /Firefox\//.test(navigator.userAgent), phone = /Android|iPhone|iPad|Mobile/.test(navigator.userAgent)

addEventListener('install', e => {
  // Past this worker, straight to the server. Chrome drops what a closing page still sends if it has to come through here first: the last words of a note.
  if (e.addRoutes) e.waitUntil(e.addRoutes({ condition: { urlPattern: '/api/*' }, source: 'network' }).catch(() => {}))
  skipWaiting(); e.waitUntil(caches.open(OFFLINE).then(c => c.addAll([PAGE, '/logo.svg'])).catch(() => {}))
})
addEventListener('activate', e => e.waitUntil(clients.claim()))
// A page that was loaded past the cache isn't looked after until it asks.
addEventListener('message', e => { if (e.data === 'claim') e.waitUntil(clients.claim()) })

addEventListener('fetch', e => {
  const { request } = e, url = new URL(request.url)
  // Videos from Danbooru and Gelbooru. Both only answer if the request looks right, which the companion sees to, but not for a
  // player's own requests. So this makes them in its place. Nothing is stored. Firefox plays nothing that comes this way.
  if (request.destination === 'video') { if (!firefox && /^https:\/\/(cdn\.donmai\.us|[\w-]+\.gelbooru\.com)\//.test(request.url)) e.respondWith(fetch(request)); return }
  if (url.origin !== location.origin || request.mode !== 'navigate') return
  if (request.method === 'POST' && url.pathname === '/share') return e.respondWith(shared(request))
  if (request.method === 'GET') e.respondWith(fetch(request).catch(async err => { const page = await caches.match(PAGE); if (page) return page; throw err }))
})

/** Android's "Share" with VoidSync chosen. Kept until the page takes it: web/src/state/parcel.ts. */
async function shared(request) {
  try {
    const form = await request.formData(), files = form.getAll('files').filter(f => typeof f !== 'string').slice(0, 20), text = k => String(form.get(k) ?? '').slice(0, 2000)
    await caches.delete(SHARED)
    const box = await caches.open(SHARED)
    await Promise.all(files.map((f, i) => box.put(`/shared/${i}`, new Response(f, { headers: { 'Content-Type': f.type || 'application/octet-stream', 'X-Name': encodeURIComponent(f.name) } }))))
    await box.put('/shared/about', Response.json({ files: files.length, title: text('title'), text: text('text'), url: text('url') }))
  } catch { /* the page finds nothing and says so */ }
  return Response.redirect('/?share', 303)
}

addEventListener('push', e => e.waitUntil((async () => {
  const m = e.data?.json() ?? {}, open = await clients.matchAll({ type: 'window' })
  if (!open.length) self.navigator.setAppBadge?.().catch(() => {})
  // On a computer, an open page plays the sound people chose. On a phone, a page in the background is asleep.
  await registration.showNotification(m.title ?? 'VoidSync', { body: m.body, tag: m.tag, renotify: !!m.tag, icon: m.icon ?? '/icons/192.png', badge: '/icons/badge.png', silent: !phone && open.length > 0, data: { go: m.go } })
})()))
addEventListener('notificationclick', e => {
  e.notification.close()
  const { go } = e.notification.data ?? {}
  e.waitUntil((async () => {
    const all = await clients.matchAll({ type: 'window' }), page = all.find(c => c.focused) ?? all.find(c => c.visibilityState === 'visible') ?? all[0]
    if (!page) return clients.openWindow(go ? `/?go=${encodeURIComponent(go)}` : '/')
    await page.focus().catch(() => {})
    if (go) page.postMessage({ go })
  })())
})
