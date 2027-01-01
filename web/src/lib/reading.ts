/**
 * On a phone, the names of the blocks make way while someone scrolls down in one, and come back on the way up, at the top and with the next block.
 * It's only an attribute on the page (`data-reading`), the rest is in styles/phone.css. Returns what ends it.
 */
export function hideWhileReading(view: HTMLElement) {
  const root = document.documentElement, tops = new WeakMap<Element, number>()
  let hand = 0, still = 0, way = 0, left = view.scrollLeft, inside: HTMLElement | null = null
  const set = (on: boolean) => { way = 0; if (root.hasAttribute('data-reading') === on) return; root.toggleAttribute('data-reading', on); still = performance.now() + 400 }
  // What moves by itself, such as a chat that gets a message, doesn't count: only a finger, and what it set going.
  const touch = () => { hand = performance.now() }
  const press = () => { touch(); if (inside && (!inside.isConnected || inside.scrollHeight <= inside.clientHeight)) set(false) }
  const scroll = (e: Event) => {
    const at = e.target as HTMLElement, now = performance.now()
    if (at === view) { if (Math.abs(view.scrollLeft - left) > view.clientWidth / 3) { left = view.scrollLeft; set(false) } return }
    const top = at.scrollTop, by = top - (tops.get(at) ?? 0); tops.set(at, top)
    // Small lists inside of a block, and ones so short that they'd no longer scroll without the names.
    if (!by || at.clientHeight < view.clientHeight * .4 || at.scrollHeight - at.clientHeight < 130) return
    if (now - hand > 1200) return
    hand = Math.max(hand, now - 1000)
    if (top < 8) return set(false)
    // The block has just changed its height, which moves what's at its end.
    if (now < still) return
    way = Math.sign(by) === Math.sign(way) ? way + by : by
    if (way > 24) { inside = at; set(true) } else if (way < -24) set(false)
  }
  view.addEventListener('scroll', scroll, { capture: true, passive: true })
  view.addEventListener('touchmove', touch, { capture: true, passive: true }); view.addEventListener('wheel', touch, { capture: true, passive: true }); view.addEventListener('pointerdown', press, true)
  return () => { view.removeEventListener('scroll', scroll, true); view.removeEventListener('touchmove', touch, true); view.removeEventListener('wheel', touch, true); view.removeEventListener('pointerdown', press, true); root.removeAttribute('data-reading') }
}
