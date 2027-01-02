/* Added to VoidSync's page after what the Windows program has there, see scripts/prepare.js. Discord's page gets none of this, or anything else. */
if (top && home && location.origin === home) {
  // The radio that was heard before it moved to another window. The program says so once.
  const tuned = ipcRenderer.sendSync('tuned')
  try { if (tuned) sessionStorage.setItem('voidsync-radio-tuned', String(tuned)) } catch { /* a page without storage */ }
  const MINE = ['application/x-voidsync-art', 'application/x-voidsync-picture'], FROM = /^https:\/\/(cdn|media)\.discordapp\.(com|net)\/\S+$/
  let carrying = false
  const carry = on => { if (carrying !== on) ipcRenderer.send('carry', carrying = on) }
  // An artwork was picked up. What it carries is only known once the page has had its turn, and only there and then.
  addEventListener('dragstart', () => document.getElementById('root')?.addEventListener('dragstart', e => { if (MINE.some(t => e.dataTransfer?.types.includes(t))) carry(true) }, { once: true }), true)
  addEventListener('dragend', () => carry(false), true)
  addEventListener('pointermove', () => carry(false), true)

  // A picture out of Discord arrives as an address that soon runs out. The page gets the picture itself, as if it was a file.
  addEventListener('drop', async e => {
    if (!e.isTrusted || !e.dataTransfer || MINE.some(t => e.dataTransfer.types.includes(t))) return
    const html = new DOMParser().parseFromString(e.dataTransfer.getData('text/html'), 'text/html').images[0]?.getAttribute('src'), links = e.dataTransfer.getData('text/uri-list').split('\n').map(l => l.trim())
    const urls = [...new Set([...links, html])].filter(u => FROM.test(u ?? '')), { target, clientX, clientY } = e
    if (!urls.length) return
    e.preventDefault(); e.stopImmediatePropagation()
    const got = await ipcRenderer.invoke('from-discord', urls), data = new DataTransfer()
    if (got) data.items.add(new File([got.bytes], got.name, { type: got.type })); else data.setData('text/uri-list', urls[0])
    target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, composed: true, clientX, clientY, dataTransfer: data }))
  }, true)

  // Calm mode is on when the page says so.
  const calm = () => ipcRenderer.send('calm', 'calm' in document.documentElement.dataset)
  addEventListener('DOMContentLoaded', () => { calm(); new MutationObserver(calm).observe(document.documentElement, { attributes: true, attributeFilter: ['data-calm'] }) })

  // While something is streamed, decoration holds still: web/src/lib/rest.ts.
  const quiet = on => document.documentElement?.toggleAttribute('data-quiet', on === true)
  ipcRenderer.on('quiet', (_e, on) => quiet(on))
  addEventListener('DOMContentLoaded', () => void ipcRenderer.invoke('quiet').then(quiet, () => {}))

  const beside = new URLSearchParams(location.search).has('beside')
  // Beside Discord it has no edge. What it asks the whole page for, such as a chat, opens there.
  if (beside) new BroadcastChannel('voidsync-widgets').onmessage = ({ data }) => { if (typeof data?.go === 'string') ipcRenderer.send('pane-go', data.go) }

  // A small window of its own gets its torn edge. Drawn again only when its size changes.
  if (!beside && new URLSearchParams(location.search).get('widget')) addEventListener('DOMContentLoaded', () => {
    const edge = document.createElement('canvas'); edge.id = 'rift-edge'; edge.ariaHidden = 'true'
    let next = 0
    const draw = () => { next = 0; if (innerWidth > 60 && innerHeight > 60) tear(edge, innerWidth, innerHeight, devicePixelRatio) }
    document.documentElement.append(edge); draw()
    addEventListener('resize', () => { next ||= requestAnimationFrame(draw) })
  })
}
