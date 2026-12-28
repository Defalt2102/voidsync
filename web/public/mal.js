// The end of signing in to MyAnimeList, in the small window. Tells VoidSync how it went, then closes. See web/src/state/mal.ts.
const how = location.search.slice(1)
new BroadcastChannel('voidsync-mal').postMessage(how)
document.getElementById('says').textContent = how === 'ready' ? 'Your list is on its way to VoidSync. You can close this window now.' : 'That didn’t work. VoidSync says why. You can close this window now.'
setTimeout(() => window.close(), 300)
