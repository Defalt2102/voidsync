/** Passes requests between a connected VoidSync page and the companion. */
if (!globalThis.voidsyncBridge?.()) {
  // After an update, the page still holds the old copy of this script, which has lost its connection.
  const alive = () => { try { return !!chrome.runtime?.id } catch { return false } }
  globalThis.voidsyncBridge = alive
  const tell = data => window.postMessage({ ...data, v: 2 }, location.origin)
  const ask = m => { try { return chrome.runtime.sendMessage(m) } catch (e) { return Promise.reject(e) } }
  const hello = () => ask({ hello: true }).then(r => { if (r?.version) tell({ voidsync: 'ready', version: r.version }) }, () => {})
  let left = false
  window.addEventListener('message', e => {
    if (e.source !== window || e.origin !== location.origin || left) return
    if (e.data?.voidsync === 'hello') void hello()
    if (e.data?.voidsync !== 'request2') return
    const { id, url, headers, article, x, reminders, take, courier } = e.data
    if (!alive()) { left = true; return tell({ voidsync: 'gone', id }) }
    ask({ url, headers, article, x, reminders, take, courier }).then(r => tell({ voidsync: 'answer', id, ...r }), () => tell({ voidsync: 'gone', id }))
  })
  chrome.runtime.onMessage.addListener(m => { if ('x' in m) tell({ voidsync: 'x', signedIn: m.x }); if ('open' in m) tell({ voidsync: 'open', url: m.open }); if ('sent' in m) tell({ voidsync: 'sent' }); if ('go' in m) tell({ voidsync: 'go', to: m.go }); if ('keyless' in m) tell({ voidsync: 'keyless' }) })
  void hello()
}
