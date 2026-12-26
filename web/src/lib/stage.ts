/** Where the pictures of a stage go: all the same size in a grid, or one large with the others in a strip below. Arithmetic only. */
export interface Spot { x: number; y: number; w: number; h: number }
const WIDE = 16 / 9, GAP = 8, SMALL = 170

/** `first` is large, if there is one: the first of the `n`. `more` counts those the strip has no room for, `rest` is where that's said. */
export function onStage(n: number, first: boolean, W: number, H: number, alone = false): { spots: (Spot | null)[]; more: number; rest?: Spot; height: number } {
  if (!n || W <= 0 || H <= 0) return { spots: [], more: 0, height: 0 }
  if (first) {
    const others = n - 1, sh = !others || alone ? 0 : Math.round(Math.min(116, Math.max(52, H * 0.2))), sw = Math.round(sh * WIDE), big = { x: 0, y: 0, w: W, h: Math.max(0, H - (sh ? sh + GAP : 0)) }
    if (!sh) return { spots: [big, ...Array<null>(others).fill(null)], more: 0, height: H }
    const room = Math.max(1, Math.floor((W + GAP) / (sw + GAP))), cells = Math.min(others, room), shown = others > room ? room - 1 : others
    const left = (W - cells * (sw + GAP) + GAP) / 2, at = (i: number) => ({ x: left + i * (sw + GAP), y: H - sh, w: sw, h: sh })
    return { spots: [big, ...Array.from({ length: others }, (_, i) => (i < shown ? at(i) : null))], more: others - shown, ...(others > shown && { rest: at(shown) }), height: H }
  }
  let cols = 1, w = 0
  for (let c = 1; c <= n; c++) {
    const rows = Math.ceil(n / c), fits = Math.min((W - GAP * (c - 1)) / c, ((H - GAP * (rows - 1)) / rows) * WIDE)
    if (fits > w) { w = fits; cols = c }
  }
  // Too many to be seen: larger ones, and scrolling.
  if (w < Math.min(SMALL, W) && n > 1) { cols = Math.max(1, Math.min(n, Math.floor((W + GAP) / (SMALL + GAP)))); w = (W - GAP * (cols - 1)) / cols }
  const h = w / WIDE, rows = Math.ceil(n / cols), all = rows * (h + GAP) - GAP, top = Math.max(0, (H - all) / 2)
  return {
    spots: Array.from({ length: n }, (_, i) => { const r = Math.floor(i / cols), inRow = r === rows - 1 ? n - r * cols : cols; return { x: (W - inRow * (w + GAP) + GAP) / 2 + (i % cols) * (w + GAP), y: top + r * (h + GAP), w, h } }),
    more: 0, height: Math.max(H, all),
  }
}
