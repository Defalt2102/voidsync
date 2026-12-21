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
  // A picture dragged into a VoidSync chat brings the post it belongs to.
  addEventListener('dragstart', e => {
    const post = e.target.closest?.('article')?.querySelector('a[href*="/status/"] time')?.closest('a')
    if (post) { e.dataTransfer.setData('text/uri-list', post.href); e.dataTransfer.setData('text/plain', post.href) }
  })
  addEventListener('click', e => {
    if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
    const a = e.target.closest?.('a[href]')
    if (!a || !/^https?:$/.test(a.protocol) || /(^|\.)(x|twitter)\.com$/.test(a.hostname)) return
    e.preventDefault(); e.stopPropagation()
    chrome.runtime.sendMessage({ leave: a.href }).then(r => { if (r?.url) parent.postMessage({ voidsync: 'open', url: r.url }, r.to) }, () => {})
  }, true)
}
