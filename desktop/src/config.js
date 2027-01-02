/** What people set in the program, and where its windows were. Kept in one small file next to its other data. */
import { app } from 'electron'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const DEFAULTS = {
  /** The address of the VoidSync server, such as https://dash.example.com. Empty until someone entered it. */
  home: '',
  /** Closing the window keeps VoidSync running next to the clock. */
  tray: true,
  toasts: true,
  /** Websites in blocks sleep when nobody sees them, and the page is let go next to the clock. */
  slim: true,
  /** What the page has for sound and notifications of pings, for when it isn't loaded. */
  pings: {},
  keys: { show: 'Ctrl+Alt+V', mini: 'Ctrl+Alt+C', mute: 'Ctrl+Alt+S', shelf: 'Ctrl+Alt+B' },
  /** From the Note Delivery block: its keys, and what the dark screen looks like. */
  notes: { keys: [], hue: '', calm: false },
  /** "Send to VoidSync" for pictures in the Explorer, see src/explorer.js, and the latest chats for it. */
  explorer: true, couriers: {},
  /** The clipboard shelf watches what's copied. Nobody gets that without asking for it. */
  shelf: false,
  /** Blocks in windows of their own, by id. They come back with the program. */
  widgets: [],
  /** Where VoidSync was put beside Discord, see src/spot.js. Until then it finds a place by itself. */
  beside: null,
  /** Loads and installs new versions by itself. */
  update: true,
  /** How often a version was tried, and how the program was used before the last update. */
  tried: null, after: null,
  windows: {}, told: false, reminders: {},
}
const file = () => join(app.getPath('userData'), 'voidsync.json')
let now = null
export function config() {
  if (now) return now
  let saved = {}
  try { saved = JSON.parse(readFileSync(file(), 'utf8')) } catch { /* the first start, or a broken file */ }
  return (now = { ...DEFAULTS, ...saved, keys: { ...DEFAULTS.keys, ...saved.keys } })
}
export function change(what) {
  now = { ...config(), ...what }
  mkdirSync(dirname(file()), { recursive: true })
  // Written beside the old one first, so that switching the computer off halfway loses nothing.
  writeFileSync(`${file()}.new`, JSON.stringify(now, null, 1))
  renameSync(`${file()}.new`, file())
  return now
}
