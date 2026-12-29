/** What's different on Linux. */
import { chmodSync, copyFileSync, renameSync, rmSync } from 'node:fs'

/** On Wayland a program can't know where the mouse is or put its windows anywhere, which the edge, notes and small windows need. X11 does, also inside Wayland, but only if it's chosen before the program starts. */
export const needsX11 = ({ linux, packaged, env, has }) => linux && packaged && !!env.DISPLAY && !!env.WAYLAND_DISPLAY && !has('ozone-platform')
/** An AppImage starts without the sandbox where the system forbids it one, as Ubuntu does. */
export const exposed = ({ linux, packaged, has }) => linux && packaged && has('no-sandbox')
/** Puts a new version in place of the AppImage that's running, all at once. The running one keeps the old file until it ends. */
export function replace(file, image) {
  const next = `${image}.new`
  try { copyFileSync(file, next); chmodSync(next, 0o755); renameSync(next, image) } catch (e) { rmSync(next, { force: true }); throw e }
}
