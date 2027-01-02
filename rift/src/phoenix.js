/**
 * Rift in Discord Phoenix, which is a program of its own and not a web page. Rift's window lies over Phoenix's and goes wherever it goes, and is cut to the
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
 * `found` is called with a Phoenix that needs a window, `window` returns the one there is, `glance` when the edge beside the channels may have moved, `scrolled` when the
 * button may have, and it says whether that's so,
 * `turned` when Discord or Rift comes to the front or neither is there anymore. `rail` is how wide the server list is, and `below` where the button's part of it ends.
 */
export async function follow({ found, window, glance, scrolled, turned, rail, below, busy }) {
  const os = await import('./outside.js')
  let phoenix = 0, last = '', front = false, was = false, over = 0, strip = null, checking = false, quiet = 0, wait = 350
  const handle = w => Number(w.getNativeWindowHandle().readBigInt64LE()), dip = r => screen.screenToDipRect(null, r)
  /**
   * Whether the list was scrolled. That's seen on the screen, in a narrow piece of the list right below the button, so Discord has nothing to do for it.
   * Only a piece that changed is a reason for a picture of Discord itself. If it's just a server whose picture moves, the next one is a longer time off.
   */
  async function check(at, scale) {
    if (checking) return
    checking = true
    try {
      const y = Math.round(below() * scale), height = Math.min(Math.round(90 * scale), at.height - y)
      if (height < 8) return
      const now = await os.glimpse({ x: at.x + Math.round(rail() / 2 * scale) - 4, y: at.y + y, width: 8, height }), key = `${y} ${height}`
      if (!now) return
      if (strip?.key !== key || strip.now.equals(now)) { strip = { key, now }; return }
      if (Date.now() < quiet) return
      strip = { key, now }
      const moved = await scrolled()
      wait = moved ? 350 : Math.min(wait * 2, 5000); quiet = Date.now() + wait
    } finally { checking = false }
  }
  function step() {
    let moving = false
    try {
      if (!phoenix || !os.exists(phoenix)) { phoenix = choose(os.list())?.h ?? 0; last = '' }
      const w = window()
      if (!phoenix) { if (w?.isVisible()) w.hide() }
      else if (!os.shown(phoenix)) { if (w?.isVisible() && !busy()) w.hide() }
      else if (!w) { found(dip(os.inner(phoenix))) }
      else {
        const h = handle(w), at = os.inner(phoenix), now = JSON.stringify(at), opens = !w.isVisible() && !busy()
        if (at && now !== last) { moving = !!last; last = now; w.setBounds(dip(at)) }
        if (opens) w.showInactive()
        const f = os.inFront(), isFront = f === phoenix || f === h, turns = isFront !== front
        front = isFront
        /*
         * Rift's window isn't made one of Phoenix's: Windows would then tie the mouse and the keyboard of both programs together, and Discord would wait for Rift with
         * everything. So it's above all others while one of the two is in front, and else right above Phoenix.
         */
        if (w.isVisible()) {
          if (front !== os.onTop(h)) { os.setOnTop(h, front); if (!front) os.putAbove(h, phoenix) }
          else if (!front && !os.above(h, phoenix)) os.putAbove(h, phoenix)
        }
        if (turns) turned()
        if (front && at) {
          const down = os.down(), p = screen.getCursorScreenPoint(), b = w.getBounds(), x = p.x - b.x, inside = p.y > b.y && p.y < b.y + b.height
          // The list is only watched while the mouse is on it. Somewhere else nothing moves the button.
          if (x >= 0 && x < rail() && inside) { if (Date.now() - over > 200) { over = Date.now(); void check(at, screen.getDisplayMatching(b).scaleFactor).catch(() => {}) } }
          // Let go of the edge beside the channels, which people can drag.
          if (was && !down && x > rail() && x < 500 && inside) glance(x)
          was = down
        }
      }
    } catch (e) { console.error('Phoenix:', e.message) }
    // Looking for it means going through all windows, so that's done less often.
    setTimeout(step, moving ? 8 : !phoenix ? 1000 : front ? 50 : 100)
  }
  step()
  return {
    get front() { return front },
    /** Discord comes to the front with the keyboard. False if it isn't running. */
    bring: () => { if (!phoenix || !os.exists(phoenix)) return false; os.bring(phoenix); return true },
    /** Starts it with Sunbird, if that's there. */
    launch: () => { const exe = join(process.env.LOCALAPPDATA ?? '', 'Sunbird', 'sunbird.exe'); if (!existsSync(exe)) return false; spawn(exe, [], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref(); return true },
    /** Parts of it as they look, in units of the window: for each `[pixels, width, height, scale]` or null. However many, it's one picture, and Discord stops for each. */
    look: async (...parts) => {
      if (!phoenix) return parts.map(() => null)
      const scale = screen.getDisplayMatching(dip(os.inner(phoenix))).scaleFactor, all = await os.pictures(phoenix, parts.map(p => ({ x: p.x * scale, y: p.y * scale, width: p.width * scale, height: p.height * scale })))
      return all?.map(p => p && [...p, scale]) ?? parts.map(() => null)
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
