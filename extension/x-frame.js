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
  const POST = /\/status\/\d{5,}/
  /** The address of the post at `el`. X changes how its page is built now and then, so nothing but links to posts is relied on. */
  const postAt = el => {
    const links = box => [...box.querySelectorAll('a[href*="/status/"]')].filter(a => POST.test(a.href))
    const pick = all => (all.find(a => a.querySelector('time')) ?? all[0])?.href
    const box = el.closest('article, [data-testid="tweet"], [data-testid="cellInnerDiv"]'), found = box && pick(links(box))
    if (found) return found
    for (let up = el; up && up !== document.body; up = up.parentElement) {
      const all = links(up)
      // Several posts at once is the list around them.
      if (all.length) return new Set(all.map(a => a.href.match(POST)[0])).size < 3 ? pick(all) : null
    }
    return POST.test(location.pathname) ? location.href : null
  }
  const tell = (step, e) => { const { url, to } = held, { clientX: x = 0, clientY: y = 0 } = e; to.then(origin => { if (origin) parent.postMessage({ voidsync: 'drag', step, url: url ?? '', x, y }, origin) }) }
  const letGo = (step, e) => { if (held?.on) { tell(step, e); document.documentElement.style.cursor = '' } held = null }
  // With Alt, text can be selected as usual.
  addEventListener('pointerdown', e => {
    held = null
    if (e.button || e.pointerType !== 'mouse' || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || !e.target.closest || e.target.closest('button, input, textarea, select, [contenteditable="true"], [role="slider"], [role="textbox"]')) return
    held = { url: postAt(e.target), x: e.clientX, y: e.clientY, on: false }
  }, true)
  addEventListener('pointermove', e => {
    if (!held) return
    if (!(e.buttons & 1)) return letGo('cancel', e)
    if (!held.on) {
      if (Math.hypot(e.clientX - held.x, e.clientY - held.y) < 7) return
      const inside = e.clientX >= 0 && e.clientY >= 0 && e.clientX < innerWidth && e.clientY < innerHeight
      if (!held.url && inside) return
      let to
      // Fails in a page that was open while the companion was updated.
      try { to = chrome.runtime.sendMessage({ leave: held.url ?? location.href }) } catch { return void (held = null) }
      held.to = to.then(r => r?.to, () => null)
      // Something was pulled out that isn't recognised as a post. Better said than silent.
      if (!held.url) { tell('lost', e); return void (held = null) }
      held.on = true
      document.documentElement.style.cursor = 'grabbing'
    }
    getSelection().removeAllRanges()
    tell('move', e)
  }, true)
  for (const type of ['dragstart', 'selectstart']) addEventListener(type, e => { if (held?.url) e.preventDefault() }, true)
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
