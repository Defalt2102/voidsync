/**
 * Lets videos from Danbooru and Gelbooru play here. Both only answer if the request looks right, which the companion
 * sees to, but not for a player's own requests. So this makes them in its place. Nothing is stored.
 */
addEventListener('install', () => skipWaiting())
addEventListener('activate', e => e.waitUntil(clients.claim()))
// A page that was loaded past the cache isn't looked after until it asks.
addEventListener('message', e => { if (e.data === 'claim') e.waitUntil(clients.claim()) })
addEventListener('fetch', e => {
  if (e.request.destination === 'video' && /^https:\/\/(cdn\.donmai\.us|[\w-]+\.gelbooru\.com)\//.test(e.request.url)) e.respondWith(fetch(e.request))
})
