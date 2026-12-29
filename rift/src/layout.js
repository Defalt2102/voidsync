/** Where everything goes in the window. VoidSync lies on the upper part, and Discord stays around it like an L: the servers and the column with friends or channels on the left, the end of the chat below. */
export const LIST = 72, SIDE = 268, SPLIT = .58, BAR = 32
/** Narrower than this, VoidSync takes the column's room too. */
const LEAST = 420
const between = (n, least, most) => Math.min(most, Math.max(least, n))
/**
 * `strip` is for when the button has no room in Discord: then it stands beside it. `list` is how wide the server list is, `side` where Discord's column with friends or channels ends, 0 without one.
 * `bar` is the height of the bar on top, which stays free for moving and closing the window. `above`: it isn't Discord's, so Discord begins below it.
 */
export function layout(width, height, { split = SPLIT, strip = false, list = LIST, side = 0, bar = 0, above = false }) {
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
