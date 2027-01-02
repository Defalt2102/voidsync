/**
 * Rift in Discord Phoenix, which is a program of its own and not a web page. Rift's window lies over Phoenix's, belongs to it and goes wherever it goes, and is cut to the
 * parts that are Rift's: the button, the dock, VoidSync. Everywhere else the mouse reaches Discord itself. The plugin for Sunbird in sunbird/voidsync.js makes room for the
 * button, which is found in a picture of the window, see src/pill.js. Nothing is loaded into Discord by this program, and nothing but those pictures is read.
 */
import { screen } from 'electron'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { choose } from './pill.js'

/** How high Phoenix's own bar on top is. VoidSync begins below it. */
export const TOP = 32

/**
 * `found` is called with a Phoenix that needs a window, `window` returns the one there is, `glance` after something that may have moved the list,
 * `turned` when Discord or Rift comes to the front or neither is there anymore. `rail` is how wide the server list is.
 */
export async function follow({ found, window, glance, turned, rail, busy }) {
  const os = await import('./outside.js')
  let phoenix = 0, last = '', front = false, was = false, over = 0
  const handle = w => Number(w.getNativeWindowHandle().readBigInt64LE()), dip = r => screen.screenToDipRect(null, r)
  function step() {
    let moving = false
    try {
      if (!phoenix || !os.exists(phoenix)) { phoenix = choose(os.list())?.h ?? 0; last = '' }
      const w = window()
      if (!phoenix) { if (w?.isVisible()) w.hide() }
      else if (!os.shown(phoenix)) { if (w?.isVisible() && !busy()) w.hide() }
      else if (!w) { found(dip(os.inner(phoenix))) }
      else {
        const h = handle(w), at = os.inner(phoenix), now = JSON.stringify(at)
        if (os.ownerOf(h) !== phoenix) os.setOwner(h, phoenix)
        if (at && now !== last) { moving = !!last; last = now; w.setBounds(dip(at)) }
        if (!w.isVisible() && !busy()) w.showInactive()
        if (w.isVisible() && !os.above(h, phoenix)) os.putAbove(h, phoenix)
        const f = os.inFront(), isFront = f === phoenix || f === h
        if (isFront !== front) { front = isFront; turned() }
        if (front) {
          const down = os.down(), p = screen.getCursorScreenPoint(), b = w.getBounds()
          if (was && !down) glance()
          was = down
          // The list may be scrolled under the mouse.
          if (p.x >= b.x && p.x < b.x + rail() && p.y > b.y && p.y < b.y + b.height && Date.now() - over > 250) { over = Date.now(); glance(true) }
        }
      }
    } catch (e) { console.error('Phoenix:', e.message) }
    setTimeout(step, moving ? 8 : 100)
  }
  step()
  return {
    get front() { return front },
    /** Discord comes to the front with the keyboard. False if it isn't running. */
    bring: () => { if (!phoenix || !os.exists(phoenix)) return false; os.bring(phoenix); return true },
    /** Starts it with Sunbird, if that's there. */
    launch: () => { const exe = join(process.env.LOCALAPPDATA ?? '', 'Sunbird', 'sunbird.exe'); if (!existsSync(exe)) return false; spawn(exe, [], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref(); return true },
    /** Part of it as it looks, in units of the window: `[pixels, width, height, scale]`. */
    look: async (x, y, width, height) => {
      if (!phoenix) return null
      const scale = screen.getDisplayMatching(dip(os.inner(phoenix))).scaleFactor, p = await os.picture(phoenix, { x: x * scale, y: y * scale, width: width * scale, height: height * scale })
      return p && [...p, scale]
    },
  }
}

/** Takes the place of the view with Discord's page, for everything in src/main.js that asks it something. */
export function asView({ bring, picture }) {
  let bounds = { x: 0, y: 0, width: 1, height: 1 }
  const nothing = async () => {}, webContents = { isDestroyed: () => false, isFocused: () => false, getURL: () => 'https://discord.com/app', getOSProcessId: () => 0, isCurrentlyAudible: () => true, focus: bring, reload() {}, close() {}, insertCSS: async () => '', removeInsertedCSS: nothing, capturePage: () => picture(bounds) }
  return { webContents, getBounds: () => bounds, setBounds: b => { bounds = b }, getVisible: () => true, setVisible() {}, setBackgroundColor() {} }
}

/** Cuts the window to what's shown in it, whenever that changes. Without anything there's still a single dot, as no shape at all would be the whole window. */
export function cut(w) {
  const view = w.contentView, add = view.addChildView.bind(view), remove = view.removeChildView.bind(view), known = new WeakSet()
  let due = false
  const now = () => { due = false; if (w.isDestroyed()) return; const all = view.children.filter(v => v.getVisible()).map(v => v.getBounds()).filter(b => b.width > 0 && b.height > 0); w.setShape(all.length ? all : [{ x: 0, y: 0, width: 1, height: 1 }]) }
  const soon = () => { if (!due) { due = true; queueMicrotask(now) } }
  view.addChildView = (v, ...a) => {
    add(v, ...a)
    if (!known.has(v)) { known.add(v); for (const k of ['setBounds', 'setVisible']) { const f = v[k].bind(v); v[k] = (...x) => { f(...x); soon() } } }
    soon()
  }
  view.removeChildView = v => { remove(v); soon() }
  w.on('resize', soon); soon()
}
