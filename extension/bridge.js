/** Passes requests between a connected VoidSync page and the companion. */
if (!globalThis.voidsyncBridge) {
  globalThis.voidsyncBridge = true
  const tell = data => window.postMessage(data, location.origin)
  const ask = m => { try { return chrome.runtime.sendMessage(m) } catch (e) { return Promise.reject(e) } }
  const hello = () => ask({ hello: true }).then(r => { if (r?.version) tell({ voidsync: 'ready', version: r.version }) }, () => {})
  window.addEventListener('message', e => {
    if (e.source !== window || e.origin !== location.origin) return
    if (e.data?.voidsync === 'hello') void hello()
    if (e.data?.voidsync !== 'request') return
    const { id, url, headers, article, x } = e.data
    ask({ url, headers, article, x }).then(r => tell({ voidsync: 'answer', id, ...r }), () => tell({ voidsync: 'gone', id }))
  })
  chrome.runtime.onMessage.addListener(m => { if ('x' in m) tell({ voidsync: 'x', signedIn: m.x }) })
  void hello()
}
