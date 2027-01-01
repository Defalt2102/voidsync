/**
 * Where in Discord's page a picture is let go of, for a place in the zone for it. Down where the box for messages is, Discord doesn't take it, and that box grows with what's in it.
 * So it's never lower than the upper part of the zone, even if VoidSync lies over that: Discord's page goes on behind it.
 */
export function landing({ drop, discord }, x, y) {
  const lowest = Math.min(drop.y + drop.height * .3, discord.y + discord.height - 240)
  return { x: Math.round(drop.x + x - discord.x), y: Math.max(1, Math.round(Math.min(drop.y + y, lowest) - discord.y)) }
}
/** Where everything goes in the window. VoidSync lies on the upper part, and Discord stays around it like an L: the servers and the column with friends or channels on the left, the end of the chat below. */
export const LIST = 72, SIDE = 300, SPLIT = .58, BAR = 32, SHARE = .4
const between = (n, least, most) => Math.min(most, Math.max(least, n))
/** One block beside Discord: how much of the width it gets, and the least it and Discord need. */
export const PANE = .27, PANE_LEAST = 300
/** How wide the block beside Discord is. 0 when VoidSync is open and would get too narrow: `taken` is the width that isn't VoidSync's then, or null. */
export function paneWide(width, share = PANE, taken = null) {
  const wide = between(Math.round(width * share), PANE_LEAST, Math.max(PANE_LEAST, width - 420))
  return taken !== null && width - wide - taken < 800 ? 0 : wide
}
/** Narrower than this, VoidSync takes the column's room too. */
const LEAST = 420
/**
 * `strip` is for when the button has no room in Discord: then it stands beside it. `list` is how wide the server list is, `side` where Discord's column with friends or channels ends, 0 without one.
 * `bar` is the height of the bar on top, which stays free for moving and closing the window. `above`: it isn't Discord's, so Discord begins below it.
 * `pane` is how wide the block beside Discord is. It stands at the very right, and everything else shares what's left.
 * `turned`: VoidSync is a column on the right with `share` of the width, and Discord gets the rest while it's `open`.
 */
export function layout(width, height, { split = SPLIT, strip = false, list = LIST, side = 0, bar = 0, above = false, turned = false, share = SHARE, open = false, pane = 0 }) {
  if (pane) {
    const rest = width - pane, p = layout(rest, height, { split, strip, list, side, bar, above, turned, share, open })
    // With only the block there, a picture out of it can be let go of anywhere in Discord's chat.
    if (!open) p.drop = { x: p.drop.x, y: bar, width: Math.max(rest - p.drop.x, 1), height: Math.max(height - bar, 1) }
    return { ...p, pane: { x: rest, y: bar, width: pane, height: Math.max(height - bar, 1) } }
  }
  if (turned) {
    const from = strip ? LIST : 0, top = above ? bar : 0, room = Math.max(320, width - from - 380), wide = Math.min(width, between(Math.round(width * share), Math.min(320, room), room)), left = width - wide, chat = Math.min(left, side ? side + from : from + (strip ? 0 : list))
    return {
      discord: { x: from, y: top, width: Math.max((open ? left : width) - from, 1), height: Math.max(height - top, 1) },
      voidsync: { x: left, y: bar, width: wide, height: Math.max(height - bar, 1) },
      edge: { x: left - 20, y: bar, width: 26, height: Math.max(height - bar, 1) },
      drop: { x: chat, y: bar, width: Math.max(left - chat, 1), height: Math.max(height - bar, 1) },
    }
  }
  const least = Math.min(strip ? LIST : list, width), after = side + (strip ? LIST : 0), left = side && width - after >= LEAST ? Math.max(after, least) : least
  const end = between(Math.round(height * between(split, .2, .92)), Math.min(200 + bar, height), Math.max(height - 60, 0) || height), top = above ? bar : 0, wide = Math.max(width - left, 1)
  return {
    discord: { x: strip ? LIST : 0, y: top, width: Math.max(width - (strip ? LIST : 0), 1), height: Math.max(height - top, 1) },
    voidsync: { x: left, y: bar, width: wide, height: Math.max(end - bar, 1) },
    // The torn edge reaches a little into both.
    edge: { x: left, y: end - 6, width: wide, height: 26 },
    drop: { x: left, y: end, width: wide, height: Math.max(height - end, 1) },
  }
}
/** The small bar with the sound of a stream, in the bar on top: beside the window's buttons and what Discord has there (`icons`), or on VoidSync's own part of it (`column`). `n` is how many sounds it holds. Without room for the sliders it's `small`. */
export function pill(width, { n, height, buttons, icons = 110, column }) {
  const full = 50 + n * 108, small = 50 + n * 28, room = column ? column.width - buttons - 16 : width / 2 - 100 - buttons - icons, wide = room >= full ? full : small
  return { small: wide === small, bounds: { x: Math.round(column ? column.x + 8 : Math.max(0, width - buttons - icons - wide)), y: 0, width: wide, height } }
}
