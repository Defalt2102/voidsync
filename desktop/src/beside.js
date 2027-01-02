/**
 * VoidSync beside Discord. The plugin for Sunbird in sunbird/voidsync.js puts a button into Discord Phoenix that opens the link
 * `voidsync://beside`. Windows hands it to this program, which puts its main window next to Discord's, or on its right part if
 * there's no room. From then on it follows Discord, and hides with it. The button again, or closing it, ends that.
 */
import { screen } from 'electron'
import { change, config } from './config.js'
import { anchors, choose, spot } from './spot.js'
import * as win from './windows.js'

let os = null, discord = 0, timer = 0, last = '', dragging = false, ours = false
const known = new WeakSet(), handle = w => Number(w.getNativeWindowHandle().readBigInt64LE())
export const held = () => !!discord

export async function toggle() {
  if (process.platform === 'win32') os ??= await import('./discord.js')
  const w = win.mainWindow()
  if (discord && w?.isVisible()) return tuck(w)
  const found = os && choose(os.list())
  if (!found) return win.toggleMain()
  discord = found.h
  follow()
  win.mainWindow()?.focus()
}
/** Away to the clock, as if its window was closed. */
function tuck(w) { w.hide(); w.emit('tucked', true) }
/** An ordinary window again. */
export function loose() {
  if (!discord) return
  discord = 0; last = ''; dragging = false
  clearTimeout(timer)
  const w = win.mainWindow()
  if (w && !w.isDestroyed()) { os.setOwner(handle(w), 0); win.settle() }
}

function grab(w) {
  if (!known.has(w)) {
    known.add(w)
    for (const e of ['will-move', 'will-resize']) w.on(e, () => { if (discord) dragging = true })
    w.on('maximize', () => { dragging = false })
    for (const e of ['moved', 'resized']) w.on(e, () => {
      const f = discord && dragging && os.frame(discord)
      dragging = false
      if (f && !w.isMaximized()) change({ beside: anchors(screen.screenToDipRect(null, f), w.getBounds()) })
    })
    w.on('tucked', () => { if (!ours) loose() })
    // A window that belongs to another has no place in the taskbar to go to.
    w.on('minimize', () => { if (discord) tuck(w) })
  }
  if (w.isMinimized()) w.restore()
  if (w.isMaximized()) w.unmaximize()
  os.setOwner(handle(w), discord)
  last = ''
}
function follow() {
  clearTimeout(timer)
  if (!discord) return
  // Windows closes VoidSync's window together with Discord's. The program itself goes on.
  if (!os.exists(discord)) return loose()
  let w = win.mainWindow(), moving = false
  if (!os.shown(discord)) { if (w?.isVisible()) { ours = true; w.hide(); w.emit('tucked', false); ours = false } }
  else {
    // Hidden for a while, its page was let go.
    w ??= win.openMain({ hidden: true })
    const h = handle(w)
    if (os.ownerOf(h) !== discord) grab(w)
    const f = os.frame(discord)
    if (f && !dragging && !w.isMaximized() && !w.isFullScreen()) {
      const d = screen.screenToDipRect(null, f), at = spot(d, screen.getDisplayMatching(d).workArea, config().beside), now = JSON.stringify(at)
      if (now !== last) { moving = !!last; last = now; w.setBounds(at) }
    }
    if (!w.isVisible()) w.showInactive()
    if (!os.above(h, discord)) os.putAbove(h, discord)
  }
  timer = setTimeout(follow, moving ? 16 : 150)
}
