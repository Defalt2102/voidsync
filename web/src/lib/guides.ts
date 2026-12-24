/** Lines that show when a dragged block lines up with others, and what it clicks into. Arithmetic first, drawing below. */
export interface Rect { x: number; y: number; w: number; h: number }
export interface Line { /** Upright, or lying. */ up: boolean; at: number; from: number; to: number }
export interface Aligned { /** Where it clicks to. Missing where nothing is near. */ x?: number; y?: number; w?: number; h?: number; lines: Line[] }

const AXES = [['x', 'w', 'y', 'h'], ['y', 'h', 'x', 'w']] as const
/** `gap` is the usual space between two blocks, `reach` how close it has to be. With `edges`, only the right and lower side move. */
export function align(r: Rect, others: Rect[], reach: number, gap: number, edges?: { x: number; y: number }): Aligned {
  const out: Aligned = { lines: [] }
  for (const [at, size, across, deep] of AXES) {
    if (edges && !edges[at]) continue
    /** What of it can line up: its sides and its middle. */
    const mine = edges ? [r[at] + r[size]] : [r[at], r[at] + r[size] / 2, r[at] + r[size]]
    let best = Infinity
    const near = (d: number) => { if (Math.abs(d) <= reach && Math.abs(d) < Math.abs(best) - .01) best = d }
    for (const o of others) {
      const sides = [o[at], o[at] + o[size]], far = Math.max(o[across] - r[across] - r[deep], r[across] - o[across] - o[deep])
      if (edges) for (const s of sides) near(s - mine[0])
      else { near(sides[0] - mine[0]); near(sides[1] - mine[0]); near(sides[0] - mine[2]); near(sides[1] - mine[2]); near(o[at] + o[size] / 2 - mine[1]) }
      // Right beside it, with the usual space between them.
      if (far < 0) { near(sides[0] - gap - mine[mine.length - 1]); if (!edges) near(sides[1] + gap - mine[0]) }
    }
    if (best === Infinity) continue
    if (edges) out[size] = r[size] + best; else out[at] = r[at] + best
  }
  const now = { ...r, x: out.x ?? r.x, y: out.y ?? r.y, w: out.w ?? r.w, h: out.h ?? r.h }
  for (const [at, size, across, deep] of AXES) {
    if (out[at] === undefined && out[size] === undefined) continue
    const lines = new Map<number, Line>()
    const mine = edges ? [now[at] + now[size]] : [now[at], now[at] + now[size] / 2, now[at] + now[size]]
    for (const o of others) mine.forEach((m, i) => {
      const theirs = !edges && i === 1 ? [o[at] + o[size] / 2] : [o[at], o[at] + o[size]]
      if (!theirs.some(t => Math.abs(t - m) < .5)) return
      const k = Math.round(m * 2), l = lines.get(k), from = Math.min(now[across], o[across], l?.from ?? Infinity), to = Math.max(now[across] + now[deep], o[across] + o[deep], l?.to ?? -Infinity)
      lines.set(k, { up: at === 'x', at: m, from, to })
    })
    out.lines.push(...lines.values())
  }
  return out
}

const PLACE = 'voidsync-guides'
let on = (() => { try { return localStorage.getItem(PLACE) !== 'off' } catch { return true } })()
export const guiding = () => on
export function setGuiding(to: boolean) { on = to; try { localStorage.setItem(PLACE, to ? 'on' : 'off') } catch { /* private mode */ } }

export function drawLines(lines: Line[], scale: number) {
  const box = document.getElementById('guides')
  if (!box) return
  while (box.children.length > lines.length) box.lastChild!.remove()
  while (box.children.length < lines.length) box.append(document.createElement('i'))
  const thick = 1.5 / scale
  lines.forEach((l, i) => {
    const s = (box.children[i] as HTMLElement).style, a = `${l.at - thick / 2}px`, b = `${l.from - 10 / scale}px`, long = `${l.to - l.from + 20 / scale}px`, t = `${thick}px`
    Object.assign(s, l.up ? { left: a, top: b, width: t, height: long } : { left: b, top: a, width: long, height: t })
  })
}
