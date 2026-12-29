/** What's different on Linux. */
import { spawn } from 'node:child_process'
import { chmodSync, copyFileSync, renameSync, rmSync } from 'node:fs'

/** On Wayland a program can't know where the mouse is or put its windows anywhere, which the edge, notes and small windows need. X11 does, also inside Wayland, but only if it's chosen before the program starts. `argv` counts: Chromium adds its own choice to the switches. */
export const needsX11 = ({ linux, packaged, env, argv }) => linux && packaged && !!env.DISPLAY && !!env.WAYLAND_DISPLAY && !argv.some(a => a.startsWith('--ozone-platform'))
/** An AppImage starts without the sandbox where the system forbids it one, as Ubuntu does. */
export const exposed = ({ linux, packaged, has }) => linux && packaged && has('no-sandbox')
/** Puts a new version in place of the AppImage that's running, all at once. The running one keeps the old file until it ends. */
export function replace(file, image) {
  const next = `${image}.new`
  try { copyFileSync(file, next); chmodSync(next, 0o755); renameSync(next, image) } catch (e) { rmSync(next, { force: true }); throw e }
}
/** Starts an AppImage once this program has ended. Electron's own way runs from inside the old one, which is gone by then. */
export function startAfter(image, args) {
  const { APPDIR, APPIMAGE, ARGV0, OWD, ...env } = process.env
  spawn('/bin/sh', ['-c', 'while kill -0 "$1" 2>/dev/null; do sleep .2; done; shift; exec "$@"', 'sh', String(process.pid), image, ...args], { detached: true, stdio: 'ignore', cwd: '/', env }).unref()
}
