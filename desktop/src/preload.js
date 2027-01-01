/**
 * Runs before the page in every frame of the windows that show VoidSync. In VoidSync itself it does what the companion's
 * scripts do in a browser, in X's page inside a block too, and everywhere else nothing. scripts/prepare.js puts the parts in.
 * The program checks for every message where it really comes from.
 */
const { contextBridge, ipcRenderer, webFrame } = require('electron')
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
    // In Rift, all of VoidSync's pages share a process, and so what it was started with. There the address says it.
    mini: arg('voidsync-program').startsWith('rift/') ? new URLSearchParams(location.search).has('widget') : arg('voidsync-mini') === 'yes',
    program: (([name, version]) => ({ name, version }))(arg('voidsync-program').split('/')),
    front: () => ipcRenderer.send('front'),
    /** Whether the page is about to take a picture of the screen or only sound. */
    sharing: what => ipcRenderer.invoke('sharing', what),
    badge: (n, picture) => ipcRenderer.send('badge', n, picture),
    toast: t => ipcRenderer.send('toast', t),
    /** Whether anything can be heard, and for how long nobody touched the computer. */
    state: () => ipcRenderer.invoke('state'),
    picture: rect => ipcRenderer.invoke('picture', rect),
    /** The server has a new version of the program. */
    update: () => ipcRenderer.send('update'),
    /** Which keys open the dark screen for a note, and its colour. */
    know: what => ipcRenderer.send('know', what),
    onWrite: f => ipcRenderer.on('write', () => f()),
    onAsk: f => ipcRenderer.on('busy', () => ipcRenderer.send('busy', f())),
    onGo: f => ipcRenderer.on('go', (_e, to) => f(to)),
  }
  contextBridge.executeInMainWorld({ func: function (api) {
/* TOLD */
/* PAGE */
/* SLEEP */
  }, args: [api] })
  ;(chrome => {
/* BRIDGE */
  })(companion)
}
// The program was minimised: pictures that aren't shown right now can go, they're still on the disk.
ipcRenderer.on('slim', () => webFrame.clearCache())

/* Another site inside a block is asked whether it may sleep, see src/sleep.js. It says nothing about itself but this. */
if (!top && home) {
  const ask = (w, ms) => new Promise(done => {
    const c = new MessageChannel(), t = setTimeout(done, ms, null)
    c.port1.onmessage = e => { clearTimeout(t); c.port1.close(); done(e.data) }
    w.postMessage({ voidsync: 'resting?' }, '*', [c.port2])
  })
  let heard = 0
  const sounds = m => !m.paused && !m.ended && !m.muted && m.volume > 0
  // Between two songs or during an advert, it's silent for a moment.
  for (const type of ['timeupdate', 'playing']) addEventListener(type, e => { if (e.target instanceof HTMLMediaElement && sounds(e.target)) heard = Date.now() }, true)
  addEventListener('message', async e => {
    if (e.data?.voidsync !== 'resting?' || !e.ports[0] || e.source !== window.parent) return
    e.stopImmediatePropagation()
    const media = [...document.querySelectorAll('video, audio')], main = media.find(m => m.duration > 0)
    const text = [...document.querySelectorAll('textarea, input:not([type]), input[type=text], input[type=search]')].some(i => i.value !== i.defaultValue && i.value.trim()) || [...document.querySelectorAll('[contenteditable=true]')].some(i => i.textContent.trim())
    const inner = await Promise.all(Array.from({ length: window.length }, (_, i) => ask(window[i], 1000)))
    const any = k => inner.some(r => r?.[k])
    e.ports[0].postMessage({
      sound: media.some(sounds) || Date.now() - heard < 60_000 || any('sound'), playing: media.some(m => !m.paused && !m.ended) || any('playing'),
      floating: !!document.pictureInPictureElement || !!document.fullscreenElement || any('floating'), writing: text || any('writing'),
      unsure: inner.some(r => !r || r.unsure), live: main?.duration === Infinity, pos: main && main.duration < Infinity && !main.ended ? main.currentTime : 0,
    })
  }, true)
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
