/** Fits X into a VoidSync block, and opens links to other sites in VoidSync's viewer. */
if (window !== window.top && window.name === 'voidsync-x' && !globalThis.voidsyncX) {
  globalThis.voidsyncX = true
  const style = document.createElement('style')
  // The block has its own tabs, so X's menus, side column and footer bar go.
  style.textContent = `
    header[role="banner"], [data-testid="sidebarColumn"], [data-testid="BottomBar"], [data-testid="FloatingActionButtons_Tweet_Button"], [data-testid="DMDrawer"], [data-testid="GrokDrawer"] { display: none !important }
    main, main > div, main > div > div, main > div > div > div, [data-testid="primaryColumn"] { width: 100% !important; max-width: 100% !important; min-width: 0 !important; margin: 0 !important; border: 0 !important }
    html { scrollbar-width: thin }`
  document.documentElement.append(style)
  // Browsers don't let anything be dragged from a frame of another site into the page around it.
  // So VoidSync is told where the pointer goes, and does the dropping. It learns the post's address, nothing else.
  let held = null
  const tell = (step, e) => { const { url, to } = held, { clientX: x = 0, clientY: y = 0 } = e; to.then(origin => { if (origin) parent.postMessage({ voidsync: 'drag', step, url, x, y }, origin) }) }
  const letGo = (step, e) => { if (held?.on) { tell(step, e); document.documentElement.style.cursor = '' } held = null }
  addEventListener('pointerdown', e => {
    held = null
    if (e.button || e.pointerType !== 'mouse' || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.target.closest?.('button, input, textarea, [contenteditable="true"], [role="slider"]')) return
    const url = e.target.closest?.('article')?.querySelector('a[href*="/status/"] time')?.closest('a').href
    if (url) held = { url, x: e.clientX, y: e.clientY, text: !!e.target.closest('[data-testid="tweetText"]'), on: false }
  }, true)
  addEventListener('pointermove', e => {
    if (!held) return
    if (!(e.buttons & 1)) return letGo('cancel', e)
    if (!held.on) {
      // Text can still be selected. It becomes a drag on leaving the block.
      const inside = e.clientX >= 0 && e.clientY >= 0 && e.clientX < innerWidth && e.clientY < innerHeight
      if (Math.hypot(e.clientX - held.x, e.clientY - held.y) < 7 || held.text && inside) return
      held.on = true
      held.to = chrome.runtime.sendMessage({ leave: held.url }).then(r => r?.to, () => null)
      document.documentElement.style.cursor = 'grabbing'
    }
    getSelection().removeAllRanges()
    tell('move', e)
  }, true)
  addEventListener('dragstart', e => { if (held) e.preventDefault() }, true)
  addEventListener('pointerup', e => {
    if (!held?.on) return void (held = null)
    letGo('drop', e)
    // Letting go isn't a click on the post.
    const quiet = c => { c.preventDefault(); c.stopImmediatePropagation() }
    addEventListener('click', quiet, { capture: true, once: true })
    setTimeout(() => removeEventListener('click', quiet, true), 80)
  }, true)
  addEventListener('pointercancel', e => letGo('cancel', e), true)
  addEventListener('keydown', e => { if (e.key === 'Escape' && held?.on) { e.stopImmediatePropagation(); letGo('cancel', e) } }, true)
  addEventListener('click', e => {
    if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
    const a = e.target.closest?.('a[href]')
    if (!a || !/^https?:$/.test(a.protocol) || /(^|\.)(x|twitter)\.com$/.test(a.hostname)) return
    e.preventDefault(); e.stopPropagation()
    chrome.runtime.sendMessage({ leave: a.href }).then(r => { if (r?.url) parent.postMessage({ voidsync: 'open', url: r.url }, r.to) }, () => {})
  }, true)
}
