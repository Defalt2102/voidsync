/**
 * What this does to Discord's page: a few lines of CSS that make room for one more icon in the server list, and nothing else.
 * Nothing runs in the page. Whether the CSS still fits is seen from outside: the icon has a colour of its own, and either it's
 * on the screen or not. If not, the button stands beside Discord, which then works as if none of this was here.
 */
export const COLOUR = [101, 58, 226]
const PLANET = encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" fill="none" stroke="#fff"><g transform="rotate(-14 20 20)"><path d="M6.5 20.4A13.5 3.6 0 0 1 11.6 17.6M28.4 17.6A13.5 3.6 0 0 1 33.500 20.4" stroke-width="2"/><circle cx="20" cy="20" r="7.600" stroke-width="2.200"/><path d="M6.500 20.400A13.500 3.600 0 0 0 33.500 20.400" stroke-width="2.600" stroke-linecap="round"/></g></svg>')
export const ICON = `rgb(${COLOUR}) url("data:image/svg+xml,${PLANET}") center / 100% 100% no-repeat`
const SIZE = 'var(--guildbar-avatar-size, 40px)'
export const CSS = `
[data-list-id="guildsnav"] { box-sizing: border-box !important; padding-top: calc(${SIZE} + 12px) !important; position: relative }
[data-list-id="guildsnav"]::before { content: ''; position: absolute; top: 4px; left: calc(50% - ${SIZE} / 2); width: ${SIZE}; height: ${SIZE}; border-radius: 12px; background: ${ICON}; pointer-events: none }
`
/** Room for the window's three buttons at the end of Discord's bar on top. */
export const BUTTONS = 132
export const BAR_CSS = `[class*="bar_"]:has(> [class*="leading_"]) > [class*="trailing_"] { box-sizing: content-box !important; padding-inline-end: ${BUTTONS - 8}px !important }`
/** A mark as high as that bar, just until it was seen: then the room is there. */
const MARK = [102, 59, 227]
export const MARK_CSS = `[class*="bar_"]:has(> [class*="leading_"]) > [class*="trailing_"]::after { content: ''; position: absolute; top: 50%; translate: 0 -50%; inset-inline-end: 0; width: 6px; height: var(--custom-app-top-bar-height, 32px); background: rgb(${MARK}) }`
/** How high the bar is and whether it's a light one, from a picture of the page's upper right corner. */
export function findMark(pixels, width, height, scale) {
  let top = height, bottom = -1, left = width
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4
    if (Math.abs(pixels[i + 2] - MARK[0]) > 3 || Math.abs(pixels[i + 1] - MARK[1]) > 3 || Math.abs(pixels[i] - MARK[2]) > 3) continue
    top = Math.min(top, y); bottom = Math.max(bottom, y); left = Math.min(left, x)
  }
  const tall = Math.round((bottom + 1) / scale), i = (Math.round((top + bottom) / 2) * width + Math.max(0, left - Math.round(6 * scale))) * 4
  return bottom < 0 || top > 4 * scale || tall < 18 || tall > 60 ? null : { tall, light: pixels[i] + pixels[i + 1] + pixels[i + 2] > 380 }
}
/** Where the icon is in a picture of the corner with the server list, in units of the page, or nothing. `shot` is an Electron picture. */
export function findIcon(pixels, width, height, scale) {
  let left = width, right = -1, top = height, bottom = -1, n = 0
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4
    if (Math.abs(pixels[i + 2] - COLOUR[0]) > 4 || Math.abs(pixels[i + 1] - COLOUR[1]) > 4 || Math.abs(pixels[i] - COLOUR[2]) > 4) continue
    n++; if (x < left) left = x; if (x > right) right = x; if (y < top) top = y; if (y > bottom) bottom = y
  }
  const w = (right - left + 1) / scale, h = (bottom - top + 1) / scale
  // A square of a sensible size that's mostly filled. Behind a window of Discord's it's darker, and doesn't count.
  if (w < 20 || w > 90 || Math.abs(w - h) > 2 || n < (right - left) * (bottom - top) * .5) return null
  const around = (Math.round((top + bottom) / 2) * width + Math.max(0, left - Math.round(4 * scale))) * 4
  return { x: left / scale, y: top / scale, size: w, list: `rgb(${[pixels[around + 2], pixels[around + 1], pixels[around]]})` }
}
/** Where the column with friends or channels ends: the first line right of `from` that goes all the way down a picture of the page. 0 if there's none. */
export function findSide(pixels, width, height, scale, from) {
  for (let x = Math.round(from * scale); x < width; x++) {
    let n = 0
    for (let y = 0; y < height; y++) { const i = (y * width + x) * 4; if (Math.abs(pixels[i] - pixels[i - 4]) + Math.abs(pixels[i + 1] - pixels[i - 3]) + Math.abs(pixels[i + 2] - pixels[i - 2]) > 6) n++ }
    if (n > height * .92) return Math.round(x / scale)
  }
  return 0
}
