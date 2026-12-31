/**
 * Genesis, the transition that takes every screen (its drawing is in `pages/genesis.js`), and what comes out of it: VoidSync in one window over all screens.
 * While it plays, a see-through window lies over each screen and draws its part of one scene, all by the same clock. They're made for it and gone right after, with everything they had in the graphics card.
 */
import { join } from 'node:path'
import { BaseWindow, BrowserWindow, desktopCapturer, screen, WebContentsView } from 'electron'

const safe = { sandbox: true, contextIsolation: true, nodeIntegration: false }, wait = ms => new Promise(r => setTimeout(r, ms)), soon = (p, ms, or) => Promise.race([p, wait(ms).then(() => or)])
/** Around all of them. */
export const around = all => { const x = Math.min(...all.map(r => r.x)), y = Math.min(...all.map(r => r.y)); return { x, y, width: Math.max(...all.map(r => r.x + r.width)) - x, height: Math.max(...all.map(r => r.y + r.height)) - y } }
/** Where one lies in the other, from 0 to 1. */
export const within = (r, a) => [(r.x - a.x) / a.width, (r.y - a.y) / a.height, r.width / a.width, r.height / a.height]
/**
 * Screens of different heights leave corners where there's none, and VoidSync's bars sit in the corners. This says how far each has to move up or down to be on a screen again, and which stretch the middle one takes.
 */
export function corners(screens, main) {
  const a = around(screens), at = (x, down) => { const here = screens.filter(r => x >= r.x && x <= r.x + r.width); return here.length ? Math.max(0, Math.round(down ? a.y + a.height - Math.max(...here.map(r => r.y + r.height)) : Math.min(...here.map(r => r.y)) - a.y)) : 0 }
  return { topLeft: at(a.x + 40), topRight: at(a.x + a.width - 40), bottomLeft: at(a.x + 40, true), bottomRight: at(a.x + a.width - 40, true), middle: Math.round(main.x + main.width / 2 - a.x), left: Math.round(main.x - a.x), right: Math.round(a.x + a.width - main.x - main.width), top: Math.round(main.y - a.y), bottom: Math.round(a.y + a.height - main.y - main.height) }
}
/** The styles that move them. Nothing where all of it is on screens and there's a middle to be in. */
export function moved(c, width, height) {
  const css = [], move = (what, side, n) => { if (n) css.push(`${what} { margin-${side}: ${n}px !important }`) }
  move('.brand', 'top', c.topLeft); move('.bar.top', 'top', c.topRight); move('.bottom-left', 'bottom', c.bottomLeft); move('.bar.zoom, .tuner, .live-pip', 'bottom', c.bottomRight)
  if (Math.abs(c.middle - width / 2) > 8 || c.top || c.bottom) css.push(`.dock, .toasts, .strips { left: ${c.middle}px !important }`)
  move('.toasts, .strips', 'top', c.top); move('.dock', 'bottom', c.bottom)
  if (c.topRight || c.bottomRight) css.push(`.side { margin-top: ${c.topRight}px !important; margin-bottom: ${c.bottomRight}px !important }`)
  if (c.left || c.right || c.top || c.bottom) {
    // What asks for something stands on the main screen, not across two. While something's pinned, these only float.
    css.push(`dialog:is(:modal, :popover-open):not(.quick) { inset: ${c.top}px ${c.right}px ${c.bottom}px ${c.left}px !important }`)
    css.push(`.quick { padding-left: ${c.left + 16}px !important; padding-right: ${c.right + 16}px !important; padding-top: calc(${c.top}px + 12vh) !important }`)
    // These fill the page and have their middle in the middle of it.
    css.push(`dialog.capture:modal, .app-settings, .choose-look .closer { inset: 0 !important; box-sizing: border-box; padding: ${c.top + 22}px ${c.right + 22}px ${c.bottom + 22}px ${c.left + 22}px !important }`)
    // What's opened large is as large as the main screen, buttons and all. The others only get dark.
    const w = width - c.left - c.right, h = height - c.top - c.bottom, far = width + height
    css.push(`dialog:is(.lightbox, .viewer):is(:modal, :popover-open) { inset: ${c.top}px auto auto ${c.left}px !important; width: ${w}px !important; height: ${h}px !important; max-width: none !important; max-height: none !important }`)
    css.push(`.lightbox { box-shadow: 0 0 0 ${far}px color-mix(in srgb, var(--void) 93%, transparent) !important }\n.viewer { box-shadow: 0 0 0 ${far}px color-mix(in srgb, var(--void) 88%, transparent) !important }`)
    const most = (n, k, of) => `min(${n}px, ${Math.round(of * k)}px) !important`
    css.push(`.viewer .whole { max-width: ${Math.round(w * .94)}px !important; max-height: ${Math.round(h * .92)}px !important }\n.viewer .video-frame { width: ${most(1200, .94, w)}; max-height: ${Math.round(h * .88)}px !important }`)
    css.push(`.viewer .tweet-frame { width: ${most(560, .94, w)}; height: ${most(820, .9, h)} }\n.viewer .reader { width: ${most(760, 1, w)}; height: ${h}px !important }`)
  }
  return css.join('\n')
}

/** The screens, the one the window is on first. `fake` is for tests: several side by side on one. */
export function screens(w, fake) {
  if (fake) return fake.map((r, i) => ({ id: i, bounds: r, scaleFactor: 1 }))
  const main = screen.getDisplayMatching(w.getBounds())
  return [main, ...screen.getAllDisplays().filter(d => d.id !== main.id)].slice(0, 8)
}
/** What's on them right now, as small files that never leave the memory. */
async function pictures(all, fake) {
  const large = Math.max(...all.map(d => Math.max(d.bounds.width, d.bounds.height) * d.scaleFactor)), most = Math.min(large, all.length > 1 ? 2048 : 2880), got = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: Math.round(most), height: Math.round(most) } })
  if (fake) { const it = got[0].thumbnail, { width } = it.getSize(), k = width / screen.getPrimaryDisplay().bounds.width; return all.map(d => it.crop({ x: Math.round(d.bounds.x * k), y: Math.round(d.bounds.y * k), width: Math.round(d.bounds.width * k), height: Math.round(d.bounds.height * k) }).toJPEG(90)) }
  return all.map((d, i) => (got.find(s => s.display_id === String(d.id)) ?? (got.length === all.length ? got[i] : null))?.thumbnail).map(p => (p && !p.isEmpty() ? p.toJPEG(90) : null))
}

/** Whether what the system says of a screen matters here. The taskbar coming and going doesn't. */
export const changed = (_e, _d, what) => !what || what.some(m => m !== 'workArea')
/** Plays it. `swap` changes what's under it once nothing of that can be seen, and `picture` says what it looks like then: parts of `{ at, picture }`. */
export async function play({ w, fake, here, back, swap, picture, trace, pace }) {
  const all = screens(w, fake), a = around(all.map(d => d.bounds)), shots = await soon(pictures(all, fake).catch(() => null), 2500, null)
  // Without pictures there's nothing to break, so it only gets dark for a moment.
  const now = all.flatMap((d, i) => (shots?.[i] ? [{ at: within(d.bounds, a), picture: shots[i] }] : [])), window = w.getBounds()
  const over = all.map(d => {
    const o = new BrowserWindow({ ...d.bounds, title: 'VoidSync Rift', show: false, frame: false, transparent: true, backgroundColor: '#00000000', hasShadow: false, resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, focusable: true, enableLargerThanScreen: true, webPreferences: { ...safe, partition: 'persist:genesis', preload: join(here, 'src', 'everywhere.cjs'), backgroundThrottling: false } })
    o.setAlwaysOnTop(true, 'screen-saver'); o.setBounds(d.bounds); o.webContents.on('will-navigate', e => e.preventDefault()); return o
  })
  const there = () => over.filter(o => !o.isDestroyed()), send = (...m) => { for (const o of there()) o.webContents.send(...m) }
  let end, finished = false, simple = false, skip = false, swapped = null; const ended = new Promise(r => { end = r }), said = { ready: new Set(), dark: new Set(), done: new Set() }, waits = []
  const all1 = (what, ms) => new Promise(r => { const look = () => { if (there().every(o => said[what].has(o.webContents.id))) r(true) }; waits.push(look); look(); setTimeout(r, ms, false) })
  const stop = why => { if (!skip && !finished) { skip = true; trace('genesis stops', why); end(why) } }
  /** Whatever happens, what's under it ends up as it should be, once. */
  const change = () => (swapped ??= (async () => { try { await swap() } catch (e) { console.error('Genesis:', e.message) } })())
  /** Each says when it's there, however long that takes, and then gets what it needs. It's already getting dark while the drawings are prepared. */
  const begin = o => {
    const i = over.indexOf(o); if (o.isDestroyed() || finished) return
    o.webContents.send('everywhere', { view: all[i].bounds, window, screens: all.map(d => d.bounds), back, parts: now, plain: !now.length, main: i === 0, pace, forced: !!fake }); if (i) o.showInactive(); else { o.show(); o.focus() }
  }
  for (const o of over) {
    o.webContents.ipc.on('everywhere', (_e, what, more) => { if (what === 'here') begin(o); else if (what === 'skip') stop('skipped'); else if (what === 'failed') { console.error('Genesis:', more); stop('failed') } else { trace('genesis', what, more ?? ''); if (more === 'plain') simple = true; said[what]?.add(o.webContents.id); for (const look of waits) look() } })
    o.webContents.on('render-process-gone', () => stop('gone')); o.on('closed', () => stop('closed'))
  }
  const other = (...a) => { if (changed(...a)) stop('screens') }; for (const what of ['display-added', 'display-removed', 'display-metrics-changed']) if (!fake) screen.on(what, other)
  // Nothing may ever lie over all screens for good.
  const guard = setTimeout(stop, fake ? 400_000 : 60_000, 'too long')
  try {
    for (const o of over) o.loadFile(join(here, 'pages', 'everywhere.html')).catch(e => { console.error('Genesis:', e.message); stop('not there') })
    // Rather without it than waiting for it.
    if (!await Promise.race([all1('ready', fake ? 60_000 : 20_000), ended.then(() => true)])) stop('late')
    if (!skip) {
      send('go', Date.now() + 60)
      await Promise.race([all1('dark', fake ? 200_000 : 15_000), ended])
      if (!skip) { await Promise.race([change(), ended]); const parts = skip || simple ? null : await Promise.race([picture().catch(() => null), ended]); if (!skip) send('next', parts ?? []) }
      await Promise.race([all1('done', fake ? 380_000 : 36_000), ended])
    }
  } catch (e) { console.error('Genesis:', e.message) } finally {
    clearTimeout(guard); for (const what of ['display-added', 'display-removed', 'display-metrics-changed']) screen.off(what, other)
    await change()
    if (skip) { send('leave'); await wait(320) }
    finished = true; for (const o of there()) { o.hide(); o.destroy() }
    trace('genesis over')
  }
  return now
}

/** One window over all screens, for VoidSync. `leave` is called when someone wants it small again. */
export function vast({ all, here, icon, leave }) {
  const a = around(all.map(d => d.bounds)), v = new BaseWindow({ ...a, title: 'VoidSync', icon, show: false, frame: false, resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false, hasShadow: false, enableLargerThanScreen: true, backgroundColor: '#0c0716' })
  const fit = () => {
    if (v.isDestroyed()) return
    v.setBounds(a)
    // Screens can be scaled differently. What counts then are their real pixels.
    if (process.platform === 'win32' && all.length > 1) { const real = around(all.map(d => screen.dipToScreenRect(null, d.bounds))); for (let i = 0; i < 2; i++) v.setBounds(screen.screenToDipRect(v, real)) }
  }
  // It shares a process with the pages in the window. With the see-through windows, these would turn white.
  const back = new WebContentsView({ webPreferences: { ...safe, preload: join(here, 'src', 'everywhere.cjs') } }), main = all[0].bounds
  // It covers what's behind it: on some computers, a see-through page here is white. Its corners are cut off by the program, and it hangs from the edge, unless there's another screen above it.
  const hangs = main.y === a.y ? 14 : 0; back.setBackgroundColor('#120b22'); back.setBorderRadius(14); void back.webContents.loadFile(join(here, 'pages', 'back.html'), { hash: hangs ? 'hangs' : '' }); back.webContents.on('will-navigate', e => e.preventDefault())
  back.webContents.ipc.on('everywhere', (_e, what) => { if (what === 'back') leave() })
  /** Where the screens are in the window, the main one first. With different scaling, only their real pixels fit together. */
  const inside = () => {
    const real = all.map(d => (process.platform === 'win32' ? screen.dipToScreenRect(null, d.bounds) : d.bounds)), r = around(real), { width, height } = v.getContentBounds(), kx = width / r.width, ky = height / r.height
    return { width, height, at: real.map(b => ({ x: (b.x - r.x) * kx, y: (b.y - r.y) * ky, width: b.width * kx, height: b.height * ky })) }
  }
  const place = page => { const { width, height, at: [m] } = inside(); page?.setBounds({ x: 0, y: 0, width, height }); back.setBounds({ x: Math.round(m.x + m.width / 2 - 88), y: Math.round(m.y) - hangs, width: 176, height: 30 + hangs }) }
  // Over the taskbar while someone's in it, and out of the way of what they open from it.
  v.on('focus', () => { if (!v.isDestroyed()) v.setAlwaysOnTop(true, 'pop-up-menu') }); v.on('blur', () => { if (!v.isDestroyed()) v.setAlwaysOnTop(false) })
  v.on('close', e => { e.preventDefault(); leave() })
  return {
    window: v, bounds: a, main: () => { const [m] = inside().at; return { x: Math.round(m.x), y: Math.round(m.y), width: Math.round(m.width), height: Math.round(m.height) } },
    async hold(page) {
      fit(); v.contentView.addChildView(page); v.contentView.addChildView(back); v.showInactive(); fit(); place(page); page.setVisible(true)
      // A page that loads again forgets them.
      this.put = async () => { const { width, height, at } = inside(), k = 1 / page.webContents.getZoomFactor(), its = at.map(b => ({ x: b.x * k, y: b.y * k, width: b.width * k, height: b.height * k })), css = moved(corners(its, its[0]), width * k, height * k); this.css = css ? await page.webContents.insertCSS(css).catch(() => '') : '' }
      page.webContents.on('dom-ready', this.put); await this.put()
    },
    async free(page) { page.webContents.off('dom-ready', this.put); if (this.css) await page.webContents.removeInsertedCSS(this.css).catch(() => {}); if (!v.isDestroyed()) v.contentView.removeChildView(page) },
    /** Without the button, for a picture of it. */
    bare() { back.setVisible(false) },
    gone() { if (!back.webContents.isDestroyed()) back.webContents.close(); if (!v.isDestroyed()) v.destroy() },
  }
}
