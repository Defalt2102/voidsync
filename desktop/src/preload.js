/**
 * Runs before the page in every frame of the windows that show VoidSync. In VoidSync itself it does what the companion's
 * scripts do in a browser, in X's page inside a block too, and everywhere else nothing. scripts/prepare.js puts the parts in.
 * The program checks for every message where it really comes from.
 */
const { contextBridge, ipcRenderer } = require('electron')
const arg = name => process.argv.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? ''
const home = arg('voidsync-home'), top = window === window.top

/** What the companion's scripts know of a browser. */
const companion = {
  runtime: {
    id: 'voidsync',
    sendMessage: m => ipcRenderer.invoke('companion', JSON.parse(JSON.stringify(m))),
    onMessage: { addListener: f => ipcRenderer.on('companion', (_e, m) => f(m)) },
  },
}

if (top && home && location.origin === home) {
  const api = {
    mini: arg('voidsync-mini') === 'yes',
    front: () => ipcRenderer.send('front'),
    badge: (n, picture) => ipcRenderer.send('badge', n, picture),
    toast: t => ipcRenderer.send('toast', t),
    onGo: f => ipcRenderer.on('go', (_e, to) => f(to)),
  }
  contextBridge.executeInMainWorld({ func: function (api) {
/* PAGE */
  }, args: [api] })
  ;(chrome => {
/* BRIDGE */
  })(companion)
}
if (!top && location.origin === 'https://x.com' && window.name === 'voidsync-x') {
  contextBridge.executeInMainWorld({ func: function () {
/* X_PAGE */
  } })
  const start = () => (chrome => {
/* X_FRAME */
  })(companion)
  // It needs somewhere to put its styles.
  if (document.documentElement) start()
  else new MutationObserver((_, o) => { if (document.documentElement) { o.disconnect(); start() } }).observe(document, { childList: true })
}
