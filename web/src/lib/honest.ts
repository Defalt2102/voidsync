/** Some browsers, such as Firefox with its protection against tracking, hand back noise or plain white instead of what was drawn. A picture must not go through that. */
let honest = false
export function canDraw() {
  // Asked again after a no, as people can allow it for this page.
  if (honest) return true
  const c = document.createElement('canvas'), g = c.getContext('2d')!
  c.width = c.height = 16; g.fillStyle = '#3c5a78'; g.fillRect(0, 0, 16, 16)
  try { const { data } = g.getImageData(0, 0, 16, 16); honest = data.every((v, i) => v === [60, 90, 120, 255][i % 4]) } catch { /* it isn't */ }
  return honest
}
/** For what doesn't work without. */
export function mustDraw() { if (!canDraw()) throw new Error('Your browser’s protection against tracking blanks out pictures here. Allow canvas data for this page, with the small picture icon in the address bar, then try again.') }
