/** Where everything goes in the window. VoidSync lies on the upper part, and Discord stays around it like an L: the servers and the column with friends or channels on the left, the end of the chat below. */
export const LIST = 72, SIDE = 268, SPLIT = .58
/** Narrower than this, VoidSync takes the column's room too. */
const LEAST = 420
const between = (n, least, most) => Math.min(most, Math.max(least, n))
/** `strip` is for when the button has no room in Discord: then it stands beside it. `list` is how wide the server list is, `side` where Discord's column with friends or channels ends, 0 without one. */
export function layout(width, height, { split = SPLIT, strip = false, list = LIST, side = 0 }) {
  const least = Math.min(strip ? LIST : list, width), after = side + (strip ? LIST : 0), left = side && width - after >= LEAST ? Math.max(after, least) : least, top = between(Math.round(height * between(split, .2, .92)), Math.min(200, height), Math.max(height - 60, 0) || height)
  return {
    discord: { x: strip ? LIST : 0, y: 0, width: Math.max(width - (strip ? LIST : 0), 1), height },
    voidsync: { x: left, y: 0, width: Math.max(width - left, 1), height: top },
    edge: { x: left, y: top - 3, width: Math.max(width - left, 1), height: 9 },
    drop: { x: left, y: top, width: Math.max(width - left, 1), height: Math.max(height - top, 1) },
  }
}
